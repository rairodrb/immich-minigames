"""Image bytes via Immich's REST API - never Postgres, see the package docstring's "Dos formas de
hablar con Immich"."""

from functools import lru_cache
from uuid import UUID

import httpx

from config import Settings


# Reused across requests (pooled connections, one client) instead of opening a new connection per
# thumbnail. A bounded timeout means a slow/hung Immich never blocks a worker thread indefinitely.
@lru_cache(maxsize=1)
def _get_http_client() -> httpx.Client:
    return httpx.Client(timeout=10.0)


class ImageClient:
    """Thumbnail bytes from Immich's REST API, mixed into ImmichService."""

    _settings: Settings

    def _open_stream(self, path: str, params: dict[str, str], if_none_match: str | None) -> httpx.Response:
        """Sends the GET and returns as soon as the headers are in - the body is left unread on the
        open response, for the caller to stream and then close (`.close()`, owned by the caller once
        this returns). `if_none_match` is forwarded as-is: Immich answers its own ETag validators with a
        bodyless 304, so a browser revalidating a thumbnail it already has costs no image transfer.

        Raises httpx.HTTPStatusError for any 4xx/5xx (e.g. 404 - no thumbnail, 401 - bad
        IMMICH_API_KEY), with the response already closed, or httpx.RequestError (Immich
        unreachable/timed out) - see api/media_api.py for how each maps to a response. A 304 is returned, not
        raised."""
        headers = {"x-api-key": self._settings.immich_api_key}
        if if_none_match is not None:
            headers["If-None-Match"] = if_none_match
        client = _get_http_client()
        request = client.build_request(
            "GET", f"{self._settings.immich_server_url}{path}", params=params, headers=headers
        )
        response = client.send(request, stream=True)
        if response.is_error:
            response.close()
            response.raise_for_status()
        return response

    def get_asset_thumbnail(
        self, asset_id: UUID, size: str = "preview", *, if_none_match: str | None = None
    ) -> httpx.Response:
        """An asset's image, as an open streaming response (see _open_stream). `size` is one of Immich's
        JPEG/WebP derivatives - "preview" (~1440px, the default, for anything large or fullscreen) or
        "thumbnail" (~250px, for small UI) - never `original` (may be HEIC/RAW/video, not safely
        renderable in a browser <img>)."""
        return self._open_stream(f"/api/assets/{asset_id}/thumbnail", {"size": size}, if_none_match)

    def get_person_thumbnail(self, person_id: UUID, *, if_none_match: str | None = None) -> httpx.Response:
        """A person's face crop, as an open streaming response (see _open_stream)."""
        return self._open_stream(f"/api/people/{person_id}/thumbnail", {}, if_none_match)
