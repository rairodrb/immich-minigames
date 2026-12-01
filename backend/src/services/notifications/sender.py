"""
Wraps pywebpush. Three things beyond a straight passthrough:

1. `_NoRedirectSession` - pywebpush sends over `requests`, whose default (`allow_redirects=True`)
   would silently follow a 3xx response into wherever it points. That's the same SSRF surface
   `POST /notifications/subscriptions`'s allowlist (endpoint_safety.py) already closed at
   subscribe time, reopened one HTTP hop later - a malicious or compromised push service could
   redirect the actual send anywhere. Disabling redirects means such a response surfaces as an
   ordinary WebPushException instead of being followed.
2. Mapping 404/410 (Gone - the subscription is dead) apart from every other status: those two mean
   "delete this subscription", nothing else does.
3. `_NoRedirectSession` also forces a timeout: `pywebpush.webpush()` passes `timeout=None`
   explicitly all the way down to `requests.post()`, which leaves the actual HTTP call to wait
   indefinitely on a hung push service.
4. Never raising for a failed send. Besides WebPushException, pywebpush lets through `requests`'
   own network errors (connection refused, timeout) and a ValueError (binascii.Error) for
   subscription keys that aren't valid base64. Any of those escaping would abort the caller's
   per-device loop before it commits, so they all become an ordinary failed PushResult.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass

import requests
from pywebpush import WebPushException, webpush

from app_errors import UpstreamError
from config import Settings

logger = logging.getLogger(__name__)


class PushNotConfiguredError(UpstreamError):
    """Raised by send_push when VAPID keys aren't set."""

    code = "push_not_configured"
    status = 503


@dataclass(frozen=True)
class PushResult:
    ok: bool
    # True only for 404/410 - the caller should delete the subscription row. False for every other
    # failure (429/5xx/anything else), which is transient or unexpected but not proof the
    # subscription itself is dead.
    should_delete_subscription: bool
    status_code: int | None


class _NoRedirectSession(requests.Session):
    def request(self, method: str, url: str, **kwargs: object) -> requests.Response:
        kwargs.setdefault("allow_redirects", False)
        # pywebpush's webpush() always passes timeout=None explicitly through to
        # requests.Session.post() when no timeout is requested, so `setdefault` alone would be a
        # no-op here (the key is already present, just with a None value) - the None has to be
        # replaced, not defaulted.
        if kwargs.get("timeout") is None:
            kwargs["timeout"] = 10
        return super().request(method, url, **kwargs)  # type: ignore[arg-type]


_session = _NoRedirectSession()

# A manual test ping shouldn't outlive the settings page that requested it - unlike the four
# scheduled notifications, which use a much longer TTL computed from time-of-day (see
# runner.py's _seconds_until_midnight).
TEST_TTL_SECONDS = 60


def send_push(
    settings: Settings,
    *,
    endpoint: str,
    p256dh: str,
    auth: str,
    title: str,
    body: str,
    url: str,
    tag: str,
    ttl: int = TEST_TTL_SECONDS,
) -> PushResult:
    if not settings.push_enabled:
        raise PushNotConfiguredError("VAPID keys are not configured")

    subscription_info = {"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}}
    payload = json.dumps({"title": title, "body": body, "url": url, "tag": tag})

    try:
        webpush(
            subscription_info=subscription_info,
            data=payload,
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": f"mailto:{settings.vapid_contact_email}"},
            ttl=ttl,
            headers={"Urgency": "normal"},
            requests_session=_session,
        )
    except WebPushException as exc:
        status_code = exc.response.status_code if exc.response is not None else None
        return PushResult(
            ok=False,
            should_delete_subscription=status_code in (404, 410),
            status_code=status_code,
        )
    except (requests.RequestException, ValueError) as exc:
        # Not deleted: a network error is transient, and a ValueError could just as well come from
        # a misconfigured VAPID key as from this subscription's own keys - deleting on it could
        # wipe every subscription of the instance.
        logger.warning("push send failed: %s: %s", type(exc).__name__, exc)
        return PushResult(ok=False, should_delete_subscription=False, status_code=None)

    return PushResult(ok=True, should_delete_subscription=False, status_code=None)
