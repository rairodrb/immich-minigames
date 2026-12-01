"""Lifetime and invalidation of admin-issued password-reset tokens (services/invite_service.py,
kind="password_reset"): short TTL, and only the newest pending link of an account ever works -
issuing another one or changing the password by any route discards the rest."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from conftest import mint_invite_code

from persistence.invites import InviteModel
from services.invite_service import PASSWORD_RESET_TTL, InvalidInviteError, InviteService, _hash_token


def _register(auth_service):
    unique = uuid.uuid4().hex[:8]
    return auth_service.register(
        email=f"reset-{unique}@example.com",
        username=f"reset-{unique}",
        full_name="Reset Test User",
        password="correct-horse-battery-staple",
        invite_code=mint_invite_code(),
    )


def _issue_reset(db_session, user) -> tuple:
    invite, token = InviteService(db_session).create_invite(kind="password_reset", user_id=user.id)
    db_session.commit()
    return invite, token


class TestPasswordResetTokens:
    def test_a_reset_link_expires_after_24_hours_not_a_week(self, auth_service, db_session):
        user = _register(auth_service)
        invite, _ = _issue_reset(db_session, user)

        assert PASSWORD_RESET_TTL == timedelta(hours=24)
        assert invite.expires_at - datetime.now(UTC) <= PASSWORD_RESET_TTL

    def test_registration_invites_keep_their_week_long_ttl(self, db_session):
        invite, _ = InviteService(db_session).create_invite(kind="invite")
        assert invite.expires_at - datetime.now(UTC) > timedelta(days=6)

    def test_issuing_a_new_link_invalidates_the_previous_one(self, auth_service, db_session):
        user = _register(auth_service)
        _, old_token = _issue_reset(db_session, user)
        _, new_token = _issue_reset(db_session, user)

        with pytest.raises(InvalidInviteError):
            auth_service.reset_password(old_token, "new-password-123")
        db_session.rollback()
        auth_service.reset_password(new_token, "new-password-123")

    def test_another_accounts_link_is_untouched(self, auth_service, db_session):
        alice = _register(auth_service)
        bob = _register(auth_service)
        _, alice_token = _issue_reset(db_session, alice)
        _issue_reset(db_session, bob)

        auth_service.reset_password(alice_token, "new-password-123")

    def test_changing_the_password_invalidates_a_pending_link(self, auth_service, db_session):
        user = _register(auth_service)
        _, token = _issue_reset(db_session, user)

        auth_service.change_password(user, "correct-horse-battery-staple", "changed-password-123")

        with pytest.raises(InvalidInviteError):
            auth_service.reset_password(token, "new-password-123")

    def test_using_a_link_invalidates_any_other_pending_one(self, auth_service, db_session):
        # Two pending links at once can't come from create_invite anymore (it discards the older
        # one), but rows issued before this behavior existed can still be lying around.
        user = _register(auth_service)
        used_token, leftover_token = "used-" + uuid.uuid4().hex, "leftover-" + uuid.uuid4().hex
        for token in (used_token, leftover_token):
            db_session.add(
                InviteModel(
                    token_hash=_hash_token(token),
                    kind="password_reset",
                    user_id=user.id,
                    expires_at=datetime.now(UTC) + timedelta(hours=1),
                )
            )
        db_session.commit()

        auth_service.reset_password(used_token, "new-password-123")

        with pytest.raises(InvalidInviteError):
            auth_service.reset_password(leftover_token, "another-password-123")
