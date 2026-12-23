"""Turns this app's domain exceptions (app_errors.py's AppError and its subclasses) into HTTP
responses - main.py registers this on the FastAPI app via register_error_handlers(). Every one
shares the same shape, `{"detail": str(exc), "code": exc.code}` with the exception's own status;
RateLimitExceeded doesn't (it audits and injects rate-limit headers), so it stays a handler of its
own in main.py.

`code` is what the frontend translates (its `apiErrors.<code>` i18n keys) - `detail` is English,
written for logs and API consumers, and may carry ids or values."""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app_errors import AppError


async def _app_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    return JSONResponse(status_code=exc.status, content={"detail": str(exc), "code": exc.code})


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error_handler)
