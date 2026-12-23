import base64
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from conftest import mint_invite_code

from config import Settings, get_settings
from main import app
from persistence.notifications import NotificationModel, PushSubscriptionModel


def _b64url(n: int) -> str:
    return base64.urlsafe_b64encode(bytes(range(n))).rstrip(b"=").decode()


# Shaped like a real browser subscription: unpadded base64url, 65-byte p256dh and 16-byte auth.
_VALID_KEYS = {"p256dh": _b64url(65), "auth": _b64url(16)}


def _settings_with_push_disabled() -> Settings:
    # Same pattern as test_api_config.py's _settings_with_vapid(None, None, None) - explicit, not
    # a bare Settings() relying on the ambient .env having no VAPID_* set (it does, on any machine
    # that's actually configured push for manual testing).
    base = get_settings()
    return Settings(
        db_app_username=base.db_app_username,
        db_app_password=base.db_app_password,
        db_database_name=base.db_database_name,
        db_host=base.db_host,
        db_port=base.db_port,
        immich_api_key=base.immich_api_key,
        immich_server_url=base.immich_server_url,
        jwt_secret=base.jwt_secret,
        jwt_expire_days=base.jwt_expire_days,
        vapid_public_key=None,
        vapid_private_key=None,
        vapid_contact_email=None,
    )


class TestPreferences:
    def test_get_returns_defaults_before_any_put(self, logged_client):
        response = logged_client.get("/api/v1/notifications/preferences")

        assert response.status_code == 200
        assert response.json() == {
            "daily_reminders": False,
            "birthdays": False,
            "album_anniversary": False,
            "language": "en",
        }

    def test_put_then_get_round_trips(self, logged_client):
        body = {"daily_reminders": True, "birthdays": True, "album_anniversary": False, "language": "es"}

        put_response = logged_client.put("/api/v1/notifications/preferences", json=body)
        assert put_response.status_code == 200
        assert put_response.json() == body

        get_response = logged_client.get("/api/v1/notifications/preferences")
        assert get_response.json() == body

    def test_put_rejects_an_unsupported_language(self, logged_client):
        body = {"daily_reminders": True, "birthdays": False, "album_anniversary": False, "language": "it"}

        response = logged_client.put("/api/v1/notifications/preferences", json=body)

        assert response.status_code == 422


class TestSetLanguage:
    def test_creates_the_row_with_every_toggle_off_when_none_existed(self, logged_client):
        response = logged_client.patch("/api/v1/notifications/preferences/language", json={"language": "fr"})

        assert response.status_code == 200
        assert response.json() == {
            "daily_reminders": False,
            "birthdays": False,
            "album_anniversary": False,
            "language": "fr",
        }

    def test_preserves_existing_toggles_only_changing_language(self, logged_client):
        put_body = {"daily_reminders": True, "birthdays": True, "album_anniversary": False, "language": "en"}
        logged_client.put("/api/v1/notifications/preferences", json=put_body)

        response = logged_client.patch("/api/v1/notifications/preferences/language", json={"language": "de"})

        assert response.status_code == 200
        assert response.json() == {**put_body, "language": "de"}

    def test_rejects_an_unsupported_language(self, logged_client):
        response = logged_client.patch("/api/v1/notifications/preferences/language", json={"language": "it"})

        assert response.status_code == 422


class TestSubscribe:
    def test_rejects_a_non_https_endpoint(self, logged_client):
        response = logged_client.post(
            "/api/v1/notifications/subscriptions",
            json={"endpoint": "http://fcm.googleapis.com/send/abc", "keys": _VALID_KEYS},
        )

        assert response.status_code == 400

    def test_rejects_an_endpoint_host_outside_the_allowlist(self, logged_client):
        response = logged_client.post(
            "/api/v1/notifications/subscriptions",
            json={"endpoint": "https://evil.example.com/send/abc", "keys": _VALID_KEYS},
        )

        assert response.status_code == 400

    def test_rejects_keys_that_are_not_base64url(self, logged_client):
        response = logged_client.post(
            "/api/v1/notifications/subscriptions",
            json={"endpoint": "https://fcm.googleapis.com/send/abc", "keys": {**_VALID_KEYS, "p256dh": "not base64!"}},
        )

        assert response.status_code == 422

    def test_rejects_keys_of_the_wrong_length(self, logged_client):
        response = logged_client.post(
            "/api/v1/notifications/subscriptions",
            json={"endpoint": "https://fcm.googleapis.com/send/abc", "keys": {**_VALID_KEYS, "auth": _b64url(15)}},
        )

        assert response.status_code == 422

    def test_unsubscribe_of_a_never_subscribed_endpoint_is_a_no_op_204(self, logged_client):
        response = logged_client.request(
            "DELETE", "/api/v1/notifications/subscriptions", json={"endpoint": "https://fcm.googleapis.com/x"}
        )

        assert response.status_code == 204


class TestSendTest:
    def test_returns_404_with_no_subscriptions(self, logged_client):
        response = logged_client.post("/api/v1/notifications/test")

        assert response.status_code == 404

    def test_returns_503_when_push_is_not_configured_even_with_a_subscription(self, logged_client, db_session):
        me = logged_client.get("/api/v1/auth/me").json()
        db_session.add(
            PushSubscriptionModel(
                id=uuid4(),
                user_id=UUID(me["id"]),
                endpoint="https://fcm.googleapis.com/send/already-subscribed",
                p256dh="p",
                auth="a",
            )
        )
        db_session.commit()

        app.dependency_overrides[get_settings] = _settings_with_push_disabled
        try:
            response = logged_client.post("/api/v1/notifications/test")
        finally:
            del app.dependency_overrides[get_settings]

        assert response.status_code == 503


class TestHistory:
    def _seed(self, db_session, user_id, kind, details, *, days_ago):
        created_at = datetime.now(UTC) - timedelta(days=days_ago)
        db_session.add(NotificationModel(user_id=user_id, kind=kind, details=details, created_at=created_at))
        db_session.commit()

    def test_lists_own_notifications_newest_first_with_their_detail(self, logged_client, db_session, auth_service):
        me = UUID(logged_client.get("/api/v1/auth/me").json()["id"])
        person = {"person_id": str(uuid4()), "name": "Ana", "age": 30}
        album = {"album_id": str(uuid4()), "name": "Trip", "years_ago": 2}
        streak = {"game_type": "trivium", "mode": "mixed", "streak": 9}
        self._seed(db_session, me, "daily_available", {}, days_ago=4)
        self._seed(db_session, me, "daily_reminder", {"streaks": [streak]}, days_ago=3)
        self._seed(db_session, me, "birthdays", {"people": [person]}, days_ago=2)
        self._seed(db_session, me, "album_anniversary", {"albums": [album]}, days_ago=1)
        other = auth_service.register(
            email=f"{uuid4().hex}@example.com",
            username=uuid4().hex[:12],
            full_name="Other",
            password="correct-horse-battery-staple",
            invite_code=mint_invite_code(),
        )
        self._seed(db_session, other.id, "daily_available", {}, days_ago=0)

        body = logged_client.get("/api/v1/notifications").json()

        assert [n["kind"] for n in body] == ["album_anniversary", "birthdays", "daily_reminder", "daily_available"]
        assert body[0]["albums"] == [album]
        assert body[1]["people"] == [person]
        assert body[2]["streaks"] == [streak]

        assert logged_client.get("/api/v1/notifications/unread").json() == {"count": 4}
        assert logged_client.post("/api/v1/notifications/read").status_code == 204
        assert logged_client.get("/api/v1/notifications/unread").json() == {"count": 0}
        assert all(n["read"] for n in logged_client.get("/api/v1/notifications").json())
        db_session.expire_all()
        assert db_session.query(NotificationModel).filter_by(user_id=other.id, read_at=None).count() == 1
