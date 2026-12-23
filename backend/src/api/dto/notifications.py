"""Web Push DTOs - see services/notifications/."""

import base64
import binascii
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, TypeAdapter

from persistence.notifications import NotificationModel

Language = Literal["en", "es", "fr", "de"]


def _base64url_of_length(expected: int):
    def validate(value: str) -> str:
        try:
            decoded = base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("must be base64url") from exc
        if len(decoded) != expected:
            raise ValueError(f"must decode to {expected} bytes")
        return value

    return validate


class NotificationPreferencesOut(BaseModel):
    daily_reminders: bool
    birthdays: bool
    album_anniversary: bool
    language: str


class NotificationPreferencesIn(BaseModel):
    daily_reminders: bool
    birthdays: bool
    album_anniversary: bool
    # Same Literal as SetLanguageIn: anything else would be stored and then silently fall back to
    # the default language when composing messages.
    language: Language


class SetLanguageIn(BaseModel):
    # A literal (not services/notifications/messages.py's own language keys, kept in sync by hand
    # - same "duplicated on purpose" convention that module's own docstring already documents) so
    # FastAPI turns anything else into a 422 on its own, no manual validation needed.
    language: Language


class PushSubscriptionKeysIn(BaseModel):
    # Web Push (RFC 8291) sizes: an uncompressed P-256 public key and a 16-byte auth secret, both
    # base64url. Validated here so a malformed pair never gets stored - every later send to it
    # would fail.
    p256dh: Annotated[str, AfterValidator(_base64url_of_length(65))]
    auth: Annotated[str, AfterValidator(_base64url_of_length(16))]


class SubscribeIn(BaseModel):
    """Matches the browser's own `PushSubscription.toJSON()` shape (minus `expirationTime`, which
    this app never reads) so the frontend can send it close to as-is."""

    endpoint: str
    keys: PushSubscriptionKeysIn


class UnsubscribeIn(BaseModel):
    endpoint: str


class _NotificationBase(BaseModel):
    id: UUID
    created_at: datetime
    read: bool


class DailyAvailableNotificationOut(_NotificationBase):
    kind: Literal["daily_available"]


class StreakAtRiskOut(BaseModel):
    game_type: str
    mode: str
    streak: int


class DailyReminderNotificationOut(_NotificationBase):
    kind: Literal["daily_reminder"]
    # Longest first. Empty when no streak was at risk, just dailies left to play.
    streaks: list[StreakAtRiskOut]


class BirthdayOut(BaseModel):
    person_id: UUID
    name: str
    age: int


class BirthdaysNotificationOut(_NotificationBase):
    kind: Literal["birthdays"]
    people: list[BirthdayOut]


class AlbumAnniversaryOut(BaseModel):
    album_id: UUID
    name: str
    years_ago: int


class AlbumAnniversaryNotificationOut(_NotificationBase):
    kind: Literal["album_anniversary"]
    albums: list[AlbumAnniversaryOut]


NotificationOut = Annotated[
    DailyAvailableNotificationOut
    | DailyReminderNotificationOut
    | BirthdaysNotificationOut
    | AlbumAnniversaryNotificationOut,
    Field(discriminator="kind"),
]

_notification_adapter: TypeAdapter[NotificationOut] = TypeAdapter(NotificationOut)


def notification_out(row: NotificationModel) -> NotificationOut:
    return _notification_adapter.validate_python(
        {
            **row.details,
            "id": row.id,
            "kind": row.kind,
            "created_at": row.created_at,
            "read": row.read_at is not None,
        }
    )


class UnreadNotificationsOut(BaseModel):
    count: int
