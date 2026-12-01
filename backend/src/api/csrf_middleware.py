"""CSRF guard: every state-changing request (anything but GET/HEAD/OPTIONS) must carry an
`X-Requested-With` header, or it's rejected with 403 before reaching auth or any route.

Why a header and not SameSite or an Origin check: the session cookie's SameSite=Lax only stops
*cross-site* requests, and a sibling subdomain of the same homelab domain (another self-hosted app
on photos.example.com vs games.example.com) is the same *site* - it can still POST here with the
cookie attached, and SameSite=Strict wouldn't change that. Comparing Origin against Host depends on
how each reverse proxy rewrites those headers. A browser, though, can't add a custom header to a
request for another origin without a CORS preflight, and this backend never answers one (no CORS
middleware) - so the header proves the request came from this app's own pages, whatever domain,
proxy or auth proxy sits in front. Its value isn't checked, only its presence.

The frontend's axios client (frontend/src/api/client.ts) sends it on every request; anything that
calls the API without it (the service worker's own fetch, tests) must add it by hand."""

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

CSRF_HEADER = "X-Requested-With"
_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
_HEADER_KEY = CSRF_HEADER.lower().encode("latin-1")


class CsrfHeaderMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in _SAFE_METHODS:
            if not any(name == _HEADER_KEY and value for name, value in scope["headers"]):
                response = JSONResponse(status_code=403, content={"detail": f"missing {CSRF_HEADER} header"})
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
