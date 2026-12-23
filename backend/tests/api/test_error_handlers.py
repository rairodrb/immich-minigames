import re

import main  # noqa: F401 - imports every module that defines an AppError subclass
import services.skin_service  # noqa: F401
from app_errors import AppError

# The API contract: status and code per exception, as the frontend expects them. A change here is
# a change the frontend's apiErrors.<code> i18n keys have to follow.
EXPECTED = {
    "UnsupportedGameError": (400, "unsupported_game"),
    "NotEnoughContentError": (422, "not_enough_content"),
    "DuplicateGuessError": (400, "duplicate_guess"),
    "InvalidGuessError": (400, "invalid_guess"),
    "IncompleteGuessError": (422, "incomplete_guess"),
    "GameOwnershipError": (403, "game_not_owned"),
    "GameNotFoundError": (404, "game_not_found"),
    "RoundNotPendingError": (409, "round_not_pending"),
    "InvalidCredentialsError": (401, "invalid_credentials"),
    "UnauthorizedError": (401, "unauthorized"),
    "EmailAlreadyExistsError": (409, "email_taken"),
    "UsernameAlreadyExistsError": (409, "username_taken"),
    "UnknownGameSettingError": (400, "unknown_game_setting"),
    "InvalidGameSettingValueError": (400, "invalid_game_setting_value"),
    "DailyNotEnabledError": (404, "daily_not_enabled"),
    "DailyAlreadyPlayedError": (409, "daily_already_played"),
    "InvalidInviteError": (400, "invalid_invite"),
    "InviteNotFoundError": (404, "invite_not_found"),
    "JobAlreadyRunningError": (409, "job_already_running"),
    "ReportNotFoundError": (404, "report_not_found"),
    "InvalidReportReasonError": (400, "invalid_report_reason"),
    "PushEndpointRejectedError": (400, "push_endpoint_rejected"),
    "PushNotConfiguredError": (503, "push_not_configured"),
    "NoPushSubscriptionsError": (404, "no_push_subscriptions"),
    "PushSendFailedError": (502, "push_send_failed"),
    "PushSubscriptionOwnedByAnotherUserError": (409, "push_subscription_taken"),
    "SkinPersonNotFoundError": (404, "person_not_found"),
    "CannotDeleteSelfError": (409, "cannot_delete_self"),
}


def _concrete_errors() -> dict[str, type[AppError]]:
    found: dict[str, type[AppError]] = {}
    pending = list(AppError.__subclasses__())
    while pending:
        cls = pending.pop()
        pending.extend(cls.__subclasses__())
        if cls.code != AppError.code:
            found[cls.__name__] = cls
    return found


def test_every_error_keeps_its_status_and_code():
    actual = {name: (cls.status, cls.code) for name, cls in _concrete_errors().items()}
    assert actual == EXPECTED


def test_error_codes_are_unique_snake_case():
    # The frontend translates errors by these codes, so two exceptions sharing one would show the
    # same message for different failures.
    codes = [cls.code for cls in _concrete_errors().values()]
    assert len(codes) == len(set(codes))
    assert all(re.fullmatch(r"[a-z]+(_[a-z]+)*", code) for code in codes)


def test_domain_error_response_carries_its_code(client):
    client.cookies.clear()
    response = client.post("/api/v1/auth/login", json={"email": "nobody@example.com", "password": "whatever123"})
    assert response.status_code == 401
    assert response.json() == {"detail": "invalid email or password", "code": "invalid_credentials"}
