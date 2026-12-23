"""Deleting an account, as an admin action. It anonymizes rather than deletes: the row and its games
stay, so past leaderboards and dailies keep their results and everyone else's position, but nothing
in it identifies the person anymore and nobody can log into it. Reports it filed stay too - they
describe a problem with a photo or person, not the account."""

import secrets
from datetime import UTC, datetime

import sqlalchemy as sa
from sqlalchemy.orm import Session

from observability.audit import audit
from persistence.invites import InviteModel
from persistence.notifications import (
    NotificationDeliveryModel,
    NotificationModel,
    NotificationPreferencesModel,
    PushSubscriptionModel,
)
from persistence.users import UserModel


def delete_account(session: Session, user: UserModel) -> None:
    for model in (
        PushSubscriptionModel,
        NotificationPreferencesModel,
        NotificationDeliveryModel,
        NotificationModel,
        InviteModel,
    ):
        session.execute(sa.delete(model).where(model.user_id == user.id))

    # Unique, and impossible to register or log in with: both forms reject a ":" (api/dto/auth.py).
    # It also frees the original email and username for a new account.
    placeholder = f"deleted:{user.id}"
    user.email = placeholder
    user.username = placeholder
    user.full_name = ""
    # Not a hash of anything, so no password can ever match it.
    user.password_hash = secrets.token_hex(32)
    user.skin_person_id = None
    user.is_admin = False
    user.deleted_at = user.sessions_valid_after = datetime.now(UTC)
    session.commit()
    audit("account_deleted", target_user_id=str(user.id))
