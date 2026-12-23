"""
Web Push facade - one class over a package split by concern:
subscription/preference CRUD, a manual test send, and send_to_user - the per-device send-and-record
loop both the manual test and runner.py's scheduled deliveries share. content.py/schedule.py decide
*what*/*when*; runner.py orchestrates; this module is the only thing that actually touches
push_subscriptions rows.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID, uuid4

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app_errors import ConflictError, NotFoundError, UpstreamError
from config import Settings
from observability.audit import audit
from persistence.notifications import NotificationModel, NotificationPreferencesModel, PushSubscriptionModel
from services.notifications.endpoint_safety import validate_push_endpoint
from services.notifications.sender import TEST_TTL_SECONDS, send_push

__all__ = ["NotificationPreferences", "NotificationService", "NoPushSubscriptionsError", "PushSendFailedError"]


class NoPushSubscriptionsError(NotFoundError):
    """Raised by send_test when the account has no subscribed devices."""

    code = "no_push_subscriptions"


class PushSubscriptionOwnedByAnotherUserError(ConflictError):
    """The endpoint being subscribed is already registered to a different account."""

    code = "push_subscription_taken"


class PushSendFailedError(UpstreamError):
    """Raised by send_test when every one of the account's subscriptions failed to receive the
    push. Distinct from NoPushSubscriptionsError (no devices at all) and
    PushNotConfiguredError (no VAPID keys) - this means the send was attempted and the push
    service rejected it (or was unreachable) for all of them."""

    code = "push_send_failed"


@dataclass(frozen=True)
class NotificationPreferences:
    daily_reminders: bool
    birthdays: bool
    album_anniversary: bool
    language: str


_DEFAULT_PREFERENCES = NotificationPreferences(
    daily_reminders=False, birthdays=False, album_anniversary=False, language="en"
)


class NotificationService:
    def __init__(self, session: Session, settings: Settings) -> None:
        self._session = session
        self._settings = settings

    @property
    def push_enabled(self) -> bool:
        return self._settings.push_enabled

    def get_preferences(self, user_id: UUID) -> NotificationPreferences:
        """No row yet just means "every default" - the row itself is created lazily, on the first
        PUT (update_preferences), not here."""
        row = self._session.get(NotificationPreferencesModel, user_id)
        if row is None:
            return _DEFAULT_PREFERENCES
        return NotificationPreferences(
            daily_reminders=row.daily_reminders,
            birthdays=row.birthdays,
            album_anniversary=row.album_anniversary,
            language=row.language,
        )

    def update_preferences(self, user_id: UUID, preferences: NotificationPreferences) -> NotificationPreferences:
        stmt = (
            pg_insert(NotificationPreferencesModel)
            .values(
                user_id=user_id,
                daily_reminders=preferences.daily_reminders,
                birthdays=preferences.birthdays,
                album_anniversary=preferences.album_anniversary,
                language=preferences.language,
                updated_at=sa.func.now(),
            )
            .on_conflict_do_update(
                index_elements=["user_id"],
                set_={
                    "daily_reminders": preferences.daily_reminders,
                    "birthdays": preferences.birthdays,
                    "album_anniversary": preferences.album_anniversary,
                    "language": preferences.language,
                    "updated_at": sa.func.now(),
                },
            )
        )
        self._session.execute(stmt)
        self._session.commit()
        return preferences

    def set_language(self, user_id: UUID, language: str) -> NotificationPreferences:
        """Partial update - unlike update_preferences above (a full replace of all 4 columns),
        this touches only `language`. Exists so the app's one language selector
        (frontend/src/settings/SettingsPage.tsx) can sync it on every language change without a
        GET-then-PUT that risks clobbering the toggles if the GET fails or hasn't resolved yet -
        the exact trap frontend/src/pwa/useNotificationSettings.ts's own `activate` already
        documents and avoids. No row yet means nothing was ever configured, so the toggles the
        INSERT branch omits here correctly fall back to the columns' own `false` server_default."""
        stmt = (
            pg_insert(NotificationPreferencesModel)
            .values(user_id=user_id, language=language, updated_at=sa.func.now())
            .on_conflict_do_update(
                index_elements=["user_id"],
                set_={"language": language, "updated_at": sa.func.now()},
            )
        )
        self._session.execute(stmt)
        self._session.commit()
        return self.get_preferences(user_id)

    def add_subscription(self, user_id: UUID, endpoint: str, p256dh: str, auth: str) -> None:
        """Idempotent by endpoint - resubscribing (e.g. every app load calling subscribe() again)
        just refreshes the same row instead of accumulating duplicates. Raises
        PushEndpointRejectedError (services/notifications/endpoint_safety.py) before touching the
        DB if the endpoint fails the SSRF allowlist/private-IP check.

        Never moves an endpoint to another account: if it's already someone else's, raises
        PushSubscriptionOwnedByAnotherUserError and changes nothing - the same guarantee
        remove_subscription gives, for writes. Normal logout unsubscribes the device first
        (frontend AuthProvider), so a second account on the same browser gets a fresh endpoint."""
        validate_push_endpoint(endpoint, self._settings)

        stmt = (
            pg_insert(PushSubscriptionModel)
            .values(id=uuid4(), user_id=user_id, endpoint=endpoint, p256dh=p256dh, auth=auth)
            .on_conflict_do_update(
                index_elements=["endpoint"],
                set_={"p256dh": p256dh, "auth": auth, "failure_count": 0},
                where=PushSubscriptionModel.user_id == user_id,
            )
            # RETURNING, not rowcount - this driver reports -1 for INSERT ... ON CONFLICT whether
            # or not a row was written (see runner.py's _mark_delivered). A conflict the WHERE
            # refused returns no row.
            .returning(PushSubscriptionModel.id)
        )
        if self._session.execute(stmt).scalar() is None:
            self._session.rollback()
            audit("push_subscription_rejected", user_id=str(user_id), reason="endpoint owned by another user")
            raise PushSubscriptionOwnedByAnotherUserError("this device is subscribed by another account")
        self._session.commit()
        audit("push_subscription_added", user_id=str(user_id))

    def remove_subscription(self, user_id: UUID, endpoint: str) -> None:
        """Scoped to user_id as well as endpoint - a user can never unsubscribe a device that
        isn't theirs by guessing/replaying someone else's endpoint."""
        stmt = sa.delete(PushSubscriptionModel).where(
            PushSubscriptionModel.user_id == user_id, PushSubscriptionModel.endpoint == endpoint
        )
        self._session.execute(stmt)
        self._session.commit()
        audit("push_subscription_removed", user_id=str(user_id))

    def remove_all_subscriptions(self, user_id: UUID) -> None:
        """Every device of this account - "log out everywhere" (api/auth_api.py's logout-all).
        Flushed, not committed: the caller commits it together with the session revocation."""
        self._session.execute(sa.delete(PushSubscriptionModel).where(PushSubscriptionModel.user_id == user_id))
        self._session.flush()
        audit("push_subscriptions_removed_all", user_id=str(user_id))

    def list_history(self, user_id: UUID) -> list[NotificationModel]:
        """Everything kept, newest first - unpaginated, since runner.py prunes it to a short window."""
        stmt = (
            sa.select(NotificationModel)
            .where(NotificationModel.user_id == user_id)
            .order_by(NotificationModel.created_at.desc())
        )
        return list(self._session.scalars(stmt))

    def unread_count(self, user_id: UUID) -> int:
        stmt = (
            sa.select(sa.func.count())
            .select_from(NotificationModel)
            .where(NotificationModel.user_id == user_id, NotificationModel.read_at.is_(None))
        )
        return self._session.scalar(stmt) or 0

    def mark_all_read(self, user_id: UUID) -> None:
        stmt = (
            sa.update(NotificationModel)
            .where(NotificationModel.user_id == user_id, NotificationModel.read_at.is_(None))
            .values(read_at=sa.func.now())
        )
        self._session.execute(stmt)
        self._session.commit()

    def send_test(self, user_id: UUID) -> None:
        has_subscription = self._session.scalar(
            sa.select(PushSubscriptionModel.id).where(PushSubscriptionModel.user_id == user_id).limit(1)
        )
        if has_subscription is None:
            raise NoPushSubscriptionsError(f"user {user_id} has no push subscriptions")

        # Plain, non-localized copy - a manual debugging ping, not one of the four scheduled
        # notifications messages.py composes per-language content for.
        any_ok = self.send_to_user(
            user_id,
            title="Immich Minigames",
            body="Test notification - if you can see this, push is working.",
            url="/",
            tag="test",
        )
        if not any_ok:
            raise PushSendFailedError(f"push send failed for every subscription of user {user_id}")

    def send_to_user(
        self, user_id: UUID, *, title: str, body: str, url: str, tag: str, ttl: int = TEST_TTL_SECONDS
    ) -> bool:
        """Sends to every one of the user's subscribed devices, updating/deleting rows exactly
        like send_test always has - the only difference from calling send_test's old inline loop
        directly is this never raises, so runner.py's per-user scheduling loop can call this for
        many users in a row without one dead device aborting the rest of the tick. Returns whether
        at least one device received it; the caller decides what "none of them did" means for its
        own case (send_test turns it into PushSendFailedError, runner.py just logs and moves on)."""
        subscriptions = list(
            self._session.scalars(sa.select(PushSubscriptionModel).where(PushSubscriptionModel.user_id == user_id))
        )
        any_ok = False
        for subscription in subscriptions:
            result = send_push(
                self._settings,
                endpoint=subscription.endpoint,
                p256dh=subscription.p256dh,
                auth=subscription.auth,
                title=title,
                body=body,
                url=url,
                tag=tag,
                ttl=ttl,
            )
            if result.ok:
                any_ok = True
                subscription.last_success_at = datetime.now(UTC)
                subscription.failure_count = 0
            elif result.should_delete_subscription:
                self._session.delete(subscription)
                audit("push_subscription_expired", user_id=str(user_id), status_code=result.status_code)
            else:
                subscription.failure_count += 1
                audit("push_send_failed", user_id=str(user_id), status_code=result.status_code)
        self._session.commit()
        return any_ok
