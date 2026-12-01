"""This app's domain exceptions, grouped by what they mean for a client. Each base fixes the HTTP
status; each concrete exception names its own `code`, which the frontend translates (its
`apiErrors.<code>` i18n keys) - codes are part of the API contract, so rename one only together
with the frontend's locale files. api/error_handlers.py turns any AppError into
`{"detail": str(exc), "code": exc.code}` with its status.

No imports on purpose: games/, services/ and api/ all raise these."""

from typing import ClassVar


class AppError(Exception):
    status: ClassVar[int] = 500
    code: ClassVar[str] = "internal_error"


class InvalidInputError(AppError):
    status = 400


class AuthenticationError(AppError):
    status = 401


class ForbiddenError(AppError):
    status = 403


class NotFoundError(AppError):
    status = 404


class ConflictError(AppError):
    status = 409


class UnprocessableError(AppError):
    status = 422


class UpstreamError(AppError):
    """Something this app depends on (push services, ...) failed or isn't set up."""

    status = 502
