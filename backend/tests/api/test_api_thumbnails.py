from uuid import uuid4

import httpx

from api.deps import get_immich_service
from api.rate_limit import THUMBNAIL_LIMIT
from main import app

_IMMICH_ETAG = 'W/"74add-19f4f7b7688"'


class _FakeImmichService:
    """Stands in for ImmichService in `_proxy_thumbnail` tests - only the two methods the thumbnail
    routes actually call, answering like Immich does: its own ETag on every response, and a bodyless
    304 when the forwarded If-None-Match matches it. Keeps every response it handed out, so tests
    can check the route closed them."""

    def __init__(self, content: bytes = b"fake-jpeg-bytes", *, status: int = 200) -> None:
        self._content = content
        self._status = status
        self.received_if_none_match: list[str | None] = []
        self.received_sizes: list[str] = []
        self.responses: list[httpx.Response] = []

    def _respond(self, if_none_match: str | None) -> httpx.Response:
        self.received_if_none_match.append(if_none_match)
        request = httpx.Request("GET", "http://immich.test/thumbnail")
        if self._status >= 400:
            error = httpx.Response(self._status, request=request)
            raise httpx.HTTPStatusError("error", request=request, response=error)
        headers = {"ETag": _IMMICH_ETAG, "Content-Type": "image/jpeg"}
        if if_none_match == _IMMICH_ETAG:
            response = httpx.Response(304, headers=headers, request=request)
        else:
            response = httpx.Response(200, headers=headers, content=self._content, request=request)
        self.responses.append(response)
        return response

    def get_person_thumbnail(self, person_id, *, if_none_match=None):
        return self._respond(if_none_match)

    def get_asset_thumbnail(self, asset_id, size="preview", *, if_none_match=None):
        self.received_sizes.append(size)
        return self._respond(if_none_match)

    def get_album_cover_asset_id(self, album_id):
        return uuid4()


def _get(logged_client, fake: _FakeImmichService, headers: dict[str, str] | None = None) -> httpx.Response:
    app.dependency_overrides[get_immich_service] = lambda: fake
    try:
        return logged_client.get(f"/api/v1/people/{uuid4()}/thumbnail", headers=headers or {})
    finally:
        del app.dependency_overrides[get_immich_service]


class TestProxyThumbnailCaching:
    def test_streams_body_with_own_cache_control_and_immichs_etag(self, logged_client):
        fake = _FakeImmichService()

        response = _get(logged_client, fake)

        assert response.status_code == 200
        assert response.content == b"fake-jpeg-bytes"
        assert response.headers["content-type"] == "image/jpeg"
        assert "max-age=1800" in response.headers["cache-control"]
        assert "stale-while-revalidate=86400" in response.headers["cache-control"]
        assert response.headers["etag"] == _IMMICH_ETAG
        assert fake.received_if_none_match == [None]
        assert fake.responses[0].is_closed

    def test_forwards_if_none_match_and_relays_immichs_304(self, logged_client):
        fake = _FakeImmichService()

        response = _get(logged_client, fake, {"If-None-Match": _IMMICH_ETAG})

        assert response.status_code == 304
        assert response.content == b""
        assert response.headers["etag"] == _IMMICH_ETAG
        assert fake.received_if_none_match == [_IMMICH_ETAG]
        assert fake.responses[0].is_closed

    def test_mismatched_if_none_match_returns_full_body(self, logged_client):
        fake = _FakeImmichService()

        response = _get(logged_client, fake, {"If-None-Match": 'W/"stale"'})

        assert response.status_code == 200
        assert response.content == b"fake-jpeg-bytes"

    def test_immich_404_maps_to_404(self, logged_client):
        assert _get(logged_client, _FakeImmichService(status=404)).status_code == 404

    def test_immich_auth_rejection_maps_to_502(self, logged_client):
        assert _get(logged_client, _FakeImmichService(status=401)).status_code == 502


class TestThumbnailSize:
    def _sizes_requested(self, logged_client, path: str) -> tuple[int, list[str]]:
        fake = _FakeImmichService()
        app.dependency_overrides[get_immich_service] = lambda: fake
        try:
            status = logged_client.get(path).status_code
        finally:
            del app.dependency_overrides[get_immich_service]
        return status, fake.received_sizes

    def test_asset_defaults_to_preview(self, logged_client):
        assert self._sizes_requested(logged_client, f"/api/v1/assets/{uuid4()}/thumbnail") == (200, ["preview"])

    def test_asset_can_ask_for_the_small_thumbnail(self, logged_client):
        path = f"/api/v1/assets/{uuid4()}/thumbnail?size=thumbnail"
        assert self._sizes_requested(logged_client, path) == (200, ["thumbnail"])

    def test_album_cover_passes_the_size_through(self, logged_client):
        path = f"/api/v1/albums/{uuid4()}/thumbnail?size=thumbnail"
        assert self._sizes_requested(logged_client, path) == (200, ["thumbnail"])

    def test_an_unknown_size_is_rejected(self, logged_client):
        # "original" in particular must never get through - it can be HEIC/RAW/video.
        status, sizes = self._sizes_requested(logged_client, f"/api/v1/assets/{uuid4()}/thumbnail?size=original")
        assert status == 422
        assert sizes == []


# "300/minute" -> 300. Read from the real setting rather than hardcoded, so the test tracks it.
_PER_MINUTE = int(THUMBNAIL_LIMIT.split("/")[0])


class TestRateLimit:
    def test_person_thumbnail_returns_429_after_the_limit(self, logged_client):
        person_id = uuid4()

        responses = [logged_client.get(f"/api/v1/people/{person_id}/thumbnail") for _ in range(_PER_MINUTE + 1)]

        assert all(r.status_code == 404 for r in responses[:-1])
        assert responses[-1].status_code == 429

    def test_asset_thumbnail_returns_429_after_the_limit(self, logged_client):
        asset_id = uuid4()

        responses = [logged_client.get(f"/api/v1/assets/{asset_id}/thumbnail") for _ in range(_PER_MINUTE + 1)]

        assert all(r.status_code == 404 for r in responses[:-1])
        assert responses[-1].status_code == 429
