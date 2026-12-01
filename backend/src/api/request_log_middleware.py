"""Access log - replaces uvicorn's own access log (disabled
in observability/logging_setup.py) with one that knows the request's user. Registered as the outermost
middleware (last `add_middleware` call in main.py - Starlette wraps in reverse registration order)
so it also measures/logs the 401s
AuthMiddleware cuts before they reach a route, and can catch an unhandled exception on its way
out to ServerErrorMiddleware (which sits outside every `add_middleware`-registered middleware and
would otherwise send the 500 with nothing of ours ever logging it).

Pure ASGI, so the whole stack below runs in this same task - which is what lets it own every
per-request contextvar's lifecycle, `user` included (see request_context.py).
"""

import logging
import time
import uuid

from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from request_context import forwarded_for_var, ip_var, request_id_var, user_var

_access_logger = logging.getLogger("access")


def _path_with_query(request: Request) -> str:
    # Query included: no endpoint today puts a secret in a query string - reset
    # tokens/invitation codes travel in the request body, not the URL.
    if request.url.query:
        return f"{request.url.path}?{request.url.query}"
    return request.url.path


def _identity_fields(request: Request) -> dict[str, object]:
    # Passed as `extra` even though the formatters also merge the `user` contextvar on their own -
    # it's what puts them on the LogRecord itself, which is what a handler (or a test) inspects.
    fields: dict[str, object] = {}
    user = user_var.get()
    if user is not None:
        fields["user_id"] = user["id"]
        fields["username"] = user["username"]
    auth_fail = getattr(request.state, "auth_fail", None)
    if auth_fail is not None:
        fields["auth_fail"] = auth_fail
    return fields


class RequestLogMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        request_id = str(uuid.uuid4())
        request_id_token = request_id_var.set(request_id)
        ip_token = ip_var.set(request.client.host if request.client else None)
        forwarded_for_token = forwarded_for_var.set(request.headers.get("x-forwarded-for"))
        # Bound here (not only in AuthMiddleware) so whatever AuthMiddleware sets further in is
        # still readable below once the app returns, and is reset with everything else at the end.
        user_token = user_var.set(None)

        status = 500

        async def send_with_request_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message)["X-Request-Id"] = request_id
            await send(message)

        start = time.monotonic()
        try:
            try:
                await self.app(scope, receive, send_with_request_id)
            except Exception:
                # request_id/ip/forwarded_for come from the contextvars themselves (still bound
                # here, reset only in `finally` below) - JsonFormatter/ConsoleFormatter merge those
                # into every record (observability/logging_setup.py), so only what they can't see goes in extra.
                duration_ms = round((time.monotonic() - start) * 1000, 2)
                _access_logger.exception(
                    "unhandled exception",
                    extra={
                        "method": request.method,
                        "path": _path_with_query(request),
                        "status": 500,
                        "duration_ms": duration_ms,
                        **_identity_fields(request),
                    },
                )
                raise

            duration_ms = round((time.monotonic() - start) * 1000, 2)
            _access_logger.info(
                "request",
                extra={
                    "method": request.method,
                    "path": _path_with_query(request),
                    "status": status,
                    "duration_ms": duration_ms,
                    **_identity_fields(request),
                },
            )
        finally:
            user_var.reset(user_token)
            request_id_var.reset(request_id_token)
            ip_var.reset(ip_token)
            forwarded_for_var.reset(forwarded_for_token)
