"""api/csrf_middleware.py - a state-changing request without the custom header is refused before
auth or routing, whatever the path; reads stay open."""

from fastapi.testclient import TestClient

from main import app


def _client_without_csrf_header() -> TestClient:
    return TestClient(app)


class TestCsrfHeader:
    def test_a_post_without_the_header_is_refused(self, logged_client):
        bare = _client_without_csrf_header()
        bare.cookies = logged_client.cookies

        response = bare.post("/api/v1/notifications/test")

        assert response.status_code == 403
        assert "X-Requested-With" in response.json()["detail"]

    def test_public_auth_endpoints_are_covered_too(self):
        response = _client_without_csrf_header().post(
            "/api/v1/auth/login", json={"email": "nobody@example.com", "password": "irrelevant"}
        )

        assert response.status_code == 403

    def test_a_get_without_the_header_is_allowed(self):
        assert _client_without_csrf_header().get("/api/v1/health").status_code == 200

    def test_a_post_with_the_header_goes_through(self, logged_client):
        # Reaches the route (404: no subscribed devices) instead of being stopped at 403.
        assert logged_client.post("/api/v1/notifications/test").status_code == 404
