"""
Auth service - registers/authenticates this app's own user accounts and issues/verifies their
login JWT. Entirely separate from Immich's own users (never touches Immich's Postgres schema).
Every game is tied to the account that created it via GameModel.user_id (see games_service.py) -
login is mandatory.

Session model: stateless JWT in an httpOnly cookie, no server-side session table - "logout" just
clears the cookie client-side, a token copied before logout stays valid until it expires
(JWT_EXPIRE_DAYS). Revocation is per account, not per token: "log out everywhere"
(revoke_sessions) and every password change move users.sessions_valid_after forward, and any token
issued before it is rejected.

Emails are compared lowercased (callers pass them already normalized by api/dto/auth.py;
normalize_email is applied again here for any other caller), usernames case-insensitively while
keeping the owner's casing for display.
"""

import secrets
from collections.abc import Iterable
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app_errors import AuthenticationError, ConflictError
from config import Settings, get_settings
from observability.audit import audit
from persistence.users import UserModel
from services.invite_service import InvalidInviteError, InviteService

JWT_ALGORITHM = "HS256"

_hasher = PasswordHasher()


def normalize_email(email: str) -> str:
    return email.strip().lower()


def _username_taken(username: str):
    """WHERE clause for "this username is already someone's", case-insensitively - matching the
    unique index on lower(username)."""
    return func.lower(UserModel.username) == username.lower()


# Verified once, at import time, against an unknown-email login attempt below - so that branch
# pays the same argon2 cost a real-user wrong-password attempt does instead of returning in ~1ms.
# Without this, the *response time* leaks whether an email is registered even though the error
# message never does (the same thing the "same error either way" comment right below guards
# against, just via a side channel instead of the payload).
_DUMMY_HASH = _hasher.hash(secrets.token_hex(32))


class EmailAlreadyExistsError(ConflictError):
    code = "email_taken"


class UsernameAlreadyExistsError(ConflictError):
    code = "username_taken"


class InvalidCredentialsError(AuthenticationError):
    code = "invalid_credentials"


class UnauthorizedError(AuthenticationError):
    code = "unauthorized"


@dataclass(frozen=True)
class SessionClaims:
    user_id: UUID
    # Epoch seconds; None for tokens issued before the claim existed (see get_user_from_token).
    issued_at: int | None


def decode_session_token(token: str, secret: str) -> SessionClaims | None:
    """A session token's claims, or None if it doesn't verify (bad signature, expired, malformed).
    Signature and expiry only - whether the account still exists or the token was revoked needs
    the database (AuthService.get_user_from_token)."""
    try:
        payload = jwt.decode(token, secret, algorithms=[JWT_ALGORITHM])
        return SessionClaims(user_id=UUID(payload["sub"]), issued_at=payload.get("iat"))
    except (jwt.InvalidTokenError, KeyError, ValueError):
        return None


class AuthService:
    def __init__(
        self, session: Session, settings: Settings | None = None, invite_service: InviteService | None = None
    ) -> None:
        self._session = session
        self._settings = settings or get_settings()
        self._invite_service = invite_service or InviteService(session)

    def list_users(self, *, offset: int = 0, limit: int = 5) -> list[UserModel]:
        """Newest-registered first, paginated (infinite-scroll UI, see api/admin_api.py) -
        offset/limit, same convention as ImmichService.search_persons."""
        stmt = (
            select(UserModel)
            .where(UserModel.deleted_at.is_(None))
            .order_by(UserModel.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(self._session.scalars(stmt))

    def get_user_by_id(self, user_id: UUID) -> UserModel | None:
        """Looks up any account by id, not just the caller's own (unlike get_user_from_token,
        which is JWT-subject-bound). None for a deleted one."""
        user = self._session.get(UserModel, user_id)
        return None if user is None or user.deleted_at is not None else user

    def usernames_for(self, user_ids: Iterable[UUID]) -> dict[UUID, str]:
        """Batch username lookup - one query per page for a list that needs to show who did
        something (e.g. the admin reports panel), instead of a per-row round-trip.
        A deleted account has no entry."""
        stmt = select(UserModel.id, UserModel.username).where(
            UserModel.id.in_(user_ids), UserModel.deleted_at.is_(None)
        )
        return dict(self._session.execute(stmt).all())

    def _is_first_user(self) -> bool:
        return self._session.scalar(select(UserModel.id).limit(1)) is None

    def _authorize_registration(self, email: str, invite_code: str | None) -> str:
        """Registration is invite-only, except for the very first account (which can't have an
        invite yet). Raises InvalidInviteError, never returns a reason to the caller - same
        anti-enumeration shape as InviteService.consume_invite (the real reason still goes to the
        audit log via register_rejected - only the HTTP response stays generic). Returns `via`
        ("first_user"/"bootstrap_token"/"invite") for register()'s register_ok event on the
        success path."""
        if self._is_first_user():
            token = self._settings.initial_invite_token
            if not token:
                # Falsy, not `is None` - an unset INITIAL_INVITE_TOKEN reaches here as ""
                # (empty string), not None, whenever it's set via a blank
                # `INITIAL_INVITE_TOKEN=` line (.env.example's own documented default) or Docker
                # Compose's `${INITIAL_INVITE_TOKEN}` interpolation with no var defined (Compose
                # always injects the key with an empty-string value in that case, never omits it -
                # verified with `docker compose config`). An `is None` check here would silently
                # lock every fresh install's first registration behind an invite code that can
                # never be satisfied (nothing ever submits an empty string as one).
                return "first_user"  # unset (or blank) - dev convenience, first registration is free
            if invite_code is None or not secrets.compare_digest(invite_code, token):
                audit("register_rejected", email=email, reason="invalid initial invite token")
                raise InvalidInviteError("invalid initial invite token")
            return "bootstrap_token"
        if invite_code is None:
            audit("register_rejected", email=email, reason="an invite code is required to register")
            raise InvalidInviteError("an invite code is required to register")
        try:
            self._invite_service.consume_invite(invite_code, kind="invite")
        except InvalidInviteError as exc:
            audit("register_rejected", email=email, reason=str(exc))
            raise
        return "invite"

    def register(
        self, email: str, username: str, full_name: str, password: str, invite_code: str | None = None
    ) -> UserModel:
        email = normalize_email(email)
        via = self._authorize_registration(email, invite_code)
        # Roll back explicitly rather than relying on the caller's session lifecycle to undo the
        # invite consumption above (a flush, not a commit - see InviteService.consume_invite) -
        # true for a normal request (api/deps.py::get_db_session rolls back on close anyway), but
        # this keeps the "a failed registration doesn't burn the invite" guarantee true regardless
        # of what the caller does with the session afterward.
        if self._session.scalar(select(UserModel).where(UserModel.email == email)) is not None:
            self._session.rollback()
            raise EmailAlreadyExistsError(f"email {email} is already registered")
        if self._session.scalar(select(UserModel).where(_username_taken(username))) is not None:
            self._session.rollback()
            raise UsernameAlreadyExistsError(f"username {username} is already taken")

        user = UserModel(
            email=email,
            username=username,
            full_name=full_name,
            password_hash=_hasher.hash(password),
        )
        self._session.add(user)
        try:
            self._session.commit()
        except IntegrityError:
            # Lost the race against another registration between the checks above and this commit
            # - re-run the same checks to surface the right typed error instead of letting the
            # raw IntegrityError reach main.py unmapped (500). The
            # commit only fails on email or username, so one of these two is guaranteed to hit now.
            self._session.rollback()
            if self._session.scalar(select(UserModel).where(UserModel.email == email)) is not None:
                raise EmailAlreadyExistsError(f"email {email} is already registered") from None
            raise UsernameAlreadyExistsError(f"username {username} is already taken") from None
        audit("register_ok", user_id=str(user.id), email=email, via=via)
        return user

    def update_profile(self, user: UserModel, username: str | None = None, full_name: str | None = None) -> UserModel:
        """Profile edit page. Both args are None-means-"leave unchanged" (PATCH semantics),
        mirroring UpdateProfileIn."""
        changed = []
        if username is not None and username != user.username:
            # Excluding the user themselves, so changing only the casing of their own name works.
            existing = self._session.scalar(select(UserModel).where(_username_taken(username), UserModel.id != user.id))
            if existing is not None:
                raise UsernameAlreadyExistsError(f"username {username} is already taken")
            user.username = username
            changed.append("username")
        if full_name is not None:
            user.full_name = full_name
            changed.append("full_name")
        try:
            self._session.commit()
        except IntegrityError:
            # Same race as register(), but only username is writable here.
            self._session.rollback()
            raise UsernameAlreadyExistsError(f"username {username} is already taken") from None
        # The actor (self-service caller or an admin editing someone else) is implicit in the
        # request context - one event covers both cases, since AuthService has no
        # way to tell them apart itself (both routes call this same method).
        if changed:
            audit("profile_updated", target_user_id=str(user.id), fields=changed)
        return user

    def set_skin(self, user: UserModel, person_id: UUID | None) -> UserModel:
        """Cosmetic avatar. Doesn't check the person exists in Immich - callers go through
        services/skin_service.py's set_skin, which does (AuthService has no Immich dependency)."""
        user.skin_person_id = person_id
        self._session.commit()
        audit("skin_updated", target_user_id=str(user.id), fields=["skin_person_id"])
        return user

    def authenticate(self, email: str, password: str) -> UserModel:
        email = normalize_email(email)
        user = self._session.scalar(select(UserModel).where(UserModel.email == email))
        # Same error whether the email doesn't exist or the password is wrong - never reveal
        # which one it was. The dummy verify below pays the same argon2 cost a real user's wrong-
        # password attempt does, so the two cases aren't distinguishable by response time either.
        if user is None:
            with suppress(VerifyMismatchError):
                _hasher.verify(_DUMMY_HASH, password)
            audit("login_failed", email=email)
            raise InvalidCredentialsError("invalid email or password")
        try:
            _hasher.verify(user.password_hash, password)
        except VerifyMismatchError as exc:
            audit("login_failed", email=email, user_id=str(user.id))
            raise InvalidCredentialsError("invalid email or password") from exc
        audit("login_ok", email=email, user_id=str(user.id))
        return user

    def create_access_token(self, user: UserModel) -> str:
        now = datetime.now(UTC)
        expires_at = now + timedelta(days=self._settings.jwt_expire_days)
        payload = {"sub": str(user.id), "iat": now, "exp": expires_at}
        return jwt.encode(payload, self._settings.jwt_secret, algorithm=JWT_ALGORITHM)

    def get_user_from_token(self, token: str) -> UserModel:
        claims = decode_session_token(token, self._settings.jwt_secret)
        if claims is None:
            raise UnauthorizedError("invalid or expired session")

        user = self.get_user_by_id(claims.user_id)
        if user is None:
            raise UnauthorizedError("invalid or expired session")

        # Session revocation: a token minted before sessions_valid_after (a password change or a
        # "log out everywhere") is stale even if it hasn't expired yet. `iat` is read with .get,
        # not [], because tokens issued before this revocation check existed have no `iat` claim at
        # all - treating that as "nothing to compare, don't reject" avoids a mass forced-logout the
        # moment this deploys; those old tokens just don't get revocation coverage until they
        # naturally expire. Strict `<` with `sessions_valid_after` truncated to whole seconds:
        # PATCH /auth/me/password re-issues the caller's cookie in the same request that moves the
        # cutoff, so an iat equal to it (truncated) must still pass.
        issued_at = claims.issued_at
        if user.sessions_valid_after is not None and issued_at is not None:
            # A timestamptz column, so always aware - .timestamp() is the exact epoch second, the
            # same encoding PyJWT uses for iat (int() truncates, matching iat's whole seconds).
            valid_after = int(user.sessions_valid_after.timestamp())
            if issued_at < valid_after:
                raise UnauthorizedError("invalid or expired session")
        return user

    def change_password(self, user: UserModel, current_password: str, new_password: str) -> UserModel:
        try:
            _hasher.verify(user.password_hash, current_password)
        except VerifyMismatchError as exc:
            audit("password_change_failed", user_id=str(user.id))
            raise InvalidCredentialsError("current password is incorrect") from exc
        user.password_hash = _hasher.hash(new_password)
        user.password_changed_at = user.sessions_valid_after = datetime.now(UTC)
        self._invite_service.discard_pending_password_resets(user.id)
        self._session.commit()
        audit("password_change_ok", user_id=str(user.id))
        return user

    def reset_password(self, token: str, new_password: str) -> UserModel:
        """The public counterpart of change_password: proof of identity is the admin-issued token
        (services/invite_service.py, kind="password_reset") instead of the current password, for a
        caller who's locked out and by definition has no session to re-issue a cookie for (unlike
        change_password, this never touches the response cookie - the frontend sends them to
        /login afterward)."""
        try:
            invite = self._invite_service.consume_invite(token, kind="password_reset")
        except InvalidInviteError as exc:
            audit("password_reset_failed", reason=str(exc))
            raise
        user = self._session.get(UserModel, invite.user_id)
        if user is None:
            # The account was deleted after the admin issued this reset link. Rolled back so the
            # consumed token isn't burned for nothing - though it can't succeed later either.
            self._session.rollback()
            audit("password_reset_failed", reason="user no longer exists")
            raise InvalidInviteError("invalid or expired reset link")
        user.password_hash = _hasher.hash(new_password)
        user.password_changed_at = user.sessions_valid_after = datetime.now(UTC)
        # The token just used is already marked used_at by consume_invite, so this only drops
        # other links still pending for the account.
        self._invite_service.discard_pending_password_resets(user.id)
        self._session.commit()
        audit("password_reset_ok", user_id=str(user.id))
        return user

    def revoke_sessions(self, user: UserModel) -> None:
        """Log out everywhere: every token issued up to now stops working, on every device,
        the caller's own included (api/auth_api.py's logout-all also clears its cookie). Since
        the check is a strict `<` on whole seconds, a token minted in this same second would
        survive it - only possible if something logs in during this very call."""
        user.sessions_valid_after = datetime.now(UTC)
        self._session.commit()
        audit("sessions_revoked", user_id=str(user.id))
