"""Web Push DTOs - see services/notifications/."""

import base64
import binascii
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel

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
