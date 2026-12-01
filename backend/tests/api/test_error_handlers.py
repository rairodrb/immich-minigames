import re

from api.error_handlers import EXCEPTION_STATUS


def test_error_codes_are_unique_snake_case():
    # The frontend translates errors by these codes (its apiErrors.<code> i18n keys), so two
    # exceptions sharing one would show the same message for different failures.
    codes = [mapping.code for mapping in EXCEPTION_STATUS.values()]
    assert len(codes) == len(set(codes))
    assert all(re.fullmatch(r"[a-z]+(_[a-z]+)*", code) for code in codes)


def test_domain_error_response_carries_its_code(client):
    client.cookies.clear()
    response = client.post("/api/v1/auth/login", json={"email": "nobody@example.com", "password": "whatever123"})
    assert response.status_code == 401
    assert response.json() == {"detail": "invalid email or password", "code": "invalid_credentials"}
