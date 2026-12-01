"""Maps this app's domain exceptions to HTTP status codes and stable error codes, one row per
exception type - main.py registers these on the FastAPI app via register_error_handlers(). Every
entry here shares the same response shape (`_error_handler`'s `{"detail": str(exc), "code": ...}`);
RateLimitExceeded doesn't (it audits and injects rate-limit headers), so it stays a handler of its
own in main.py rather than a row in this table.

`code` is what the frontend translates (its `apiErrors.<code>` i18n keys) - `detail` is English,
written for logs and API consumers, and may carry ids or values. Codes are part of the API
contract: rename one only together with the frontend's locale files."""

from typing import NamedTuple

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from games.immichdle import DuplicateGuessError, InvalidGuessError
from games.whos_that_person import IncompleteGuessError
from services.auth_service import (
    EmailAlreadyExistsError,
    InvalidCredentialsError,
    UnauthorizedError,
    UsernameAlreadyExistsError,
)
from services.embedding_jobs import JobAlreadyRunningError
from services.errors import (
    DailyAlreadyPlayedError,
    DailyNotEnabledError,
    GameNotFoundError,
    GameOwnershipError,
    NotEnoughContentError,
    RoundNotPendingError,
    UnsupportedGameError,
)
from services.game_settings_service import InvalidGameSettingValueError, UnknownGameSettingError
from services.invite_service import InvalidInviteError, InviteNotFoundError
from services.notifications import (
    NoPushSubscriptionsError,
    PushSendFailedError,
    PushSubscriptionOwnedByAnotherUserError,
)
from services.notifications.endpoint_safety import PushEndpointRejectedError
from services.notifications.sender import PushNotConfiguredError
from services.reports_service import InvalidReportReasonError, ReportNotFoundError


class ErrorMapping(NamedTuple):
    status: int
    code: str


EXCEPTION_STATUS: dict[type[Exception], ErrorMapping] = {
    UnsupportedGameError: ErrorMapping(400, "unsupported_game"),
    NotEnoughContentError: ErrorMapping(422, "not_enough_content"),
    DuplicateGuessError: ErrorMapping(400, "duplicate_guess"),
    InvalidGuessError: ErrorMapping(400, "invalid_guess"),
    IncompleteGuessError: ErrorMapping(422, "incomplete_guess"),
    GameOwnershipError: ErrorMapping(403, "game_not_owned"),
    GameNotFoundError: ErrorMapping(404, "game_not_found"),
    RoundNotPendingError: ErrorMapping(409, "round_not_pending"),
    InvalidCredentialsError: ErrorMapping(401, "invalid_credentials"),
    UnauthorizedError: ErrorMapping(401, "unauthorized"),
    EmailAlreadyExistsError: ErrorMapping(409, "email_taken"),
    UsernameAlreadyExistsError: ErrorMapping(409, "username_taken"),
    UnknownGameSettingError: ErrorMapping(400, "unknown_game_setting"),
    InvalidGameSettingValueError: ErrorMapping(400, "invalid_game_setting_value"),
    DailyNotEnabledError: ErrorMapping(404, "daily_not_enabled"),
    DailyAlreadyPlayedError: ErrorMapping(409, "daily_already_played"),
    InvalidInviteError: ErrorMapping(400, "invalid_invite"),
    InviteNotFoundError: ErrorMapping(404, "invite_not_found"),
    JobAlreadyRunningError: ErrorMapping(409, "job_already_running"),
    ReportNotFoundError: ErrorMapping(404, "report_not_found"),
    InvalidReportReasonError: ErrorMapping(400, "invalid_report_reason"),
    PushEndpointRejectedError: ErrorMapping(400, "push_endpoint_rejected"),
    PushNotConfiguredError: ErrorMapping(503, "push_not_configured"),
    NoPushSubscriptionsError: ErrorMapping(404, "no_push_subscriptions"),
    PushSendFailedError: ErrorMapping(502, "push_send_failed"),
    PushSubscriptionOwnedByAnotherUserError: ErrorMapping(409, "push_subscription_taken"),
}


def _error_handler(mapping: ErrorMapping):
    async def handler(request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(status_code=mapping.status, content={"detail": str(exc), "code": mapping.code})

    return handler


def register_error_handlers(app: FastAPI) -> None:
    for exception_type, mapping in EXCEPTION_STATUS.items():
        app.add_exception_handler(exception_type, _error_handler(mapping))
