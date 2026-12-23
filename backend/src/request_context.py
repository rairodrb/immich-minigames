"""Per-request contextvars - what every log record should
carry without call sites threading it through manually. `RequestLogMiddleware` (the outermost
middleware) sets `request_id`/`ip`/`forwarded_for` before calling down into the app, and
`AuthMiddleware` sets `user` once it resolves the session cookie - `observability/logging_setup.py`'s formatters
merge `context_fields()` into every record they format.

Both middlewares are pure ASGI, so the whole stack runs in one task and a value `AuthMiddleware`
sets is still visible to `RequestLogMiddleware` (outside it) after the app returns - which is how
the access log record gets the user. `RequestLogMiddleware` owns every var's lifecycle: it binds
`user` to None on the way in and resets all four on the way out, so `AuthMiddleware` only ever
sets `user`, never resets it. Sync routes run in a threadpool with a copy of this context, so
values propagate down into them, never back up.
"""

from contextvars import ContextVar

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)
ip_var: ContextVar[str | None] = ContextVar("ip", default=None)
forwarded_for_var: ContextVar[str | None] = ContextVar("forwarded_for", default=None)
user_var: ContextVar[dict[str, str] | None] = ContextVar("user", default=None)


def context_fields() -> dict[str, object]:
    """Snapshot of whatever context vars are currently set, for a formatter to merge into a log
    record - only keys that are actually set, so logging done outside a request (startup, a
    background task) doesn't grow null fields."""
    fields: dict[str, object] = {}
    if (request_id := request_id_var.get()) is not None:
        fields["request_id"] = request_id
    if (ip := ip_var.get()) is not None:
        fields["ip"] = ip
    if (forwarded_for := forwarded_for_var.get()) is not None:
        fields["forwarded_for"] = forwarded_for
    if (user := user_var.get()) is not None:
        fields["user_id"] = user["id"]
        fields["username"] = user["username"]
    return fields
