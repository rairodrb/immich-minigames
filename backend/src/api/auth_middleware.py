"""Default-deny session middleware - every request needs a valid session cookie except an exact
allow-list of public auth endpoints. A middleware, not a
per-router dependency: a route someone adds tomorrow and forgets to protect is covered by
construction (it breaks closed), where a dependency-based approach would leave it wide open by
default. See tests/api/test_auth_middleware.py for the structural test that keeps this true.

Pure ASGI rather than `BaseHTTPMiddleware`: it runs in the same task as the rest of the stack, so
the `user` contextvar it sets is still visible to `RequestLogMiddleware` (outside it) once the
response is done - that middleware owns resetting it (see request_context.py)."""

from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from api.session_cookie import SESSION_COOKIE_NAME
from persistence.base import get_session_factory
from persistence.users import UserModel
from request_context import user_var
from services.auth_service import AuthService, UnauthorizedError

# Exact paths, not prefixes - logout is included so a session that's
# already invalid can still "log out" client-side instead of getting stuck.
_ALLOW_LIST = frozenset(
    {
        "/api/v1/auth/login",
        "/api/v1/auth/register",
        "/api/v1/auth/reset-password",
        "/api/v1/auth/logout",
        # Docker's healthcheck request carries no session cookie.
        "/api/v1/health",
    }
)


def _normalize(path: str) -> str:
    # Strips a single trailing slash so /login and /login/ are treated the same - the allow-list
    # check happens before Starlette's own routing (and its redirect_slashes) ever runs, so without
    # this a trailing-slash variant of an allow-listed path would be wrongly rejected.
    return path[:-1] if len(path) > 1 and path.endswith("/") else path


def _unauthorized(detail: str) -> JSONResponse:
    return JSONResponse(status_code=401, content={"detail": detail})


def _authenticate(token: str) -> tuple[Session, UserModel]:
    # Runs off the event loop (see the run_in_threadpool call below) - session creation and the
    # token lookup both do blocking I/O (a DB connection checkout can itself block on the pool),
    # and this middleware runs for every request on a single-worker event loop. Done inline in an
    # `async def`, a slow/exhausted pool would freeze the *entire* backend - every other request,
    # DB-bound or not - for up to the pool checkout timeout, not just this one.
    session = get_session_factory()()
    try:
        # Reused as-is, not reimplemented - already has the iat vs password_changed_at
        # revocation check, so that logic exists in exactly one place.
        user = AuthService(session).get_user_from_token(token)
        # Ends the lookup's transaction so its connection goes back to the pool right now, instead
        # of sitting "idle in transaction" for the rest of the request - which, for a thumbnail,
        # is a whole HTTP round-trip to Immich that never touches this database again. The session
        # itself stays open (a route that queries again just checks a connection out anew), and
        # expire_on_commit is off for this one commit only so `user` stays loaded and attached:
        # routes mutate it (e.g. change_password) and commit it through this same session.
        session.expire_on_commit = False
        try:
            session.commit()
        finally:
            session.expire_on_commit = True
    except UnauthorizedError:
        session.close()
        raise
    return session, user


class AuthMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        if _normalize(request.url.path) in _ALLOW_LIST:
            await self.app(scope, receive, send)
            return

        token = request.cookies.get(SESSION_COOKIE_NAME)
        if token is None:
            # Not an audit event on its own (an expired
            # cookie in a stale tab 401s in bursts, pure noise) - the access log's `auth_fail`
            # field is what lets an analysis tell "session expired" apart from "token tampered
            # with" after the fact.
            request.state.auth_fail = "missing_cookie"
            await _unauthorized("not authenticated")(scope, receive, send)
            return

        # One session for the whole request, not just this validation step - api/deps.py's
        # get_db_session reuses this exact session (via request.state.db_session) instead of
        # opening a second one, so request.state.user below stays attached to whatever session a
        # route's own dependencies (AuthService, GamesService, ...) go on to use. Without that, a
        # route mutating the user (e.g. change_password) would be mutating a detached object on an
        # already-closed session - the change is silently never flushed anywhere.
        try:
            session, user = await run_in_threadpool(_authenticate, token)
        except UnauthorizedError as exc:
            request.state.auth_fail = str(exc)
            await _unauthorized(str(exc))(scope, receive, send)
            return

        # request.state writes into scope["state"], which every other layer's Request shares.
        request.state.db_session = session
        request.state.user = user
        # Not reset here: RequestLogMiddleware (outermost) reads it for the access log after this
        # returns, and resets it itself. Plain strings captured now, not `user` itself - by the
        # time the access log reads them the session below is closed, and a commit in between
        # would have expired `user`'s attributes.
        user_var.set({"id": str(user.id), "username": user.username})
        try:
            await self.app(scope, receive, send)
        finally:
            # Off the event loop too, same reason as _authenticate: closing sends a blocking
            # ROLLBACK if a transaction is still open, which would freeze every request at once if
            # the database hangs.
            await run_in_threadpool(session.close)
