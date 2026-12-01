"""Immich-backed content routes: the person/album search boxes and the thumbnail proxy (image bytes
come from Immich's REST API, never its database - see docs/ARCHITECTURE/IMMICH.md). Mounted by
api/api.py."""

from collections.abc import Callable, Iterator
from typing import Annotated, Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask

from api.deps import get_immich_service
from api.dto.albums import AlbumSearchOut
from api.dto.persons import PersonSearchOut
from api.rate_limit import SEARCH_LIMIT, THUMBNAIL_LIMIT, limiter
from services.immich import ImmichService

router = APIRouter()


# Fixed, not env-configurable yet (single-user/household app. max-age is short on purpose - disk/bandwidth aren't a
# real concern at this app's scale, so there's no reason not to revalidate often; stale-while-
# revalidate is what actually keeps thumbnails feeling instant past that point, by letting the
# browser serve the cached copy immediately and refresh it in the background instead of blocking on a
# new response
_THUMBNAIL_MAX_AGE_SECONDS = 30 * 60
_THUMBNAIL_STALE_WHILE_REVALIDATE_SECONDS = 24 * 60 * 60


def _proxy_thumbnail(request: Request, fetch: Callable[[str | None], httpx.Response]) -> Response:
    """Runs an ImmichService thumbnail fetch and maps its httpx errors to HTTP responses - shared by
    the person, asset and album thumbnail endpoints, which only differ in which fetch they call.

    Revalidation is delegated to Immich: the browser's If-None-Match goes through to it, and its
    own ETag comes back unchanged (a weak validator over the file's size and mtime, so it changes
    exactly when the served file does) - a 304 then costs a bodyless round-trip instead of a full
    download. A 200 is streamed through rather than buffered, and the upstream response is closed
    once the body is sent. Cache-Control is this app's own, not Immich's (which differs per
    endpoint)."""
    try:
        upstream = fetch(request.headers.get("if-none-match"))
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (401, 403):
            # Immich rejected the request itself (bad/expired IMMICH_API_KEY) - a config problem, not
            # "this particular entity has no photo". Keep that distinct from a plain 404 so it doesn't
            # get misread as normal missing-thumbnail data.
            raise HTTPException(status_code=502, detail="Immich rejected the request - check IMMICH_API_KEY") from exc
        raise HTTPException(status_code=404, detail="thumbnail not found") from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail="could not reach Immich") from exc

    headers = {
        "Cache-Control": f"private, max-age={_THUMBNAIL_MAX_AGE_SECONDS}, "
        f"stale-while-revalidate={_THUMBNAIL_STALE_WHILE_REVALIDATE_SECONDS}",
    }
    if (etag := upstream.headers.get("etag")) is not None:
        headers["ETag"] = etag
    if upstream.status_code == 304:
        upstream.close()
        return Response(status_code=304, headers=headers)
    # iter_bytes() undoes any Content-Encoding, so the upstream length only holds without one.
    if "content-encoding" not in upstream.headers and (length := upstream.headers.get("content-length")):
        headers["Content-Length"] = length
    return StreamingResponse(
        _stream_then_close(upstream),
        media_type=upstream.headers.get("content-type", "image/jpeg"),
        headers=headers,
        background=BackgroundTask(upstream.close),
    )


def _stream_then_close(upstream: httpx.Response) -> Iterator[bytes]:
    # Closed both here and by the response's background task: Starlette skips the background task
    # when the client disconnects mid-body, and this `finally` is what still releases the upstream
    # connection then (once the abandoned generator is closed). Closing twice is a no-op.
    try:
        yield from upstream.iter_bytes()
    finally:
        upstream.close()


@router.get("/persons/search", response_model=PersonSearchOut)
@limiter.limit(SEARCH_LIMIT)
def search_persons(
    request: Request,
    query: Annotated[str, Query(min_length=1)],
    immich_service: Annotated[ImmichService, Depends(get_immich_service)],
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 3,
) -> PersonSearchOut:
    # Reusable across features (not just Immichdle's guess input, see games/immichdle/persondle.py) - a
    # single-letter query is enough, matching is word-prefix (not substring), and results page in
    # small batches (default 3) for infinite-scroll UIs. See ImmichService.search_persons.
    persons = immich_service.search_persons(query, offset=offset, limit=limit)
    return PersonSearchOut.from_persons(persons)


@router.get("/albums/search", response_model=AlbumSearchOut)
@limiter.limit(SEARCH_LIMIT)
def search_albums(
    request: Request,
    query: Annotated[str, Query(min_length=1)],
    immich_service: Annotated[ImmichService, Depends(get_immich_service)],
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 3,
) -> AlbumSearchOut:
    # Albumdle's guess-input autocomplete - mirrors search_persons above exactly.
    # See ImmichService.search_albums.
    albums = immich_service.search_albums(query, offset=offset, limit=limit)
    return AlbumSearchOut.from_albums(albums)


@router.get("/people/{person_id}/thumbnail")
@limiter.limit(THUMBNAIL_LIMIT)
def get_person_thumbnail(
    request: Request,
    person_id: UUID,
    immich_service: Annotated[ImmichService, Depends(get_immich_service)],
) -> Response:
    return _proxy_thumbnail(request, lambda inm: immich_service.get_person_thumbnail(person_id, if_none_match=inm))


# Immich's two browser-safe derivatives: "thumbnail" (~250px) for anything small - avatars, list
# rows, small cards - and "preview" (~1440px, the default) for anything large or fullscreen. Picked
# by the frontend per call site; the size is part of the URL, so each one is cached separately.
ThumbnailSize = Literal["thumbnail", "preview"]


@router.get("/assets/{asset_id}/thumbnail")
@limiter.limit(THUMBNAIL_LIMIT)
def get_asset_thumbnail(
    request: Request,
    asset_id: UUID,
    immich_service: Annotated[ImmichService, Depends(get_immich_service)],
    size: ThumbnailSize = "preview",
) -> Response:
    return _proxy_thumbnail(request, lambda inm: immich_service.get_asset_thumbnail(asset_id, size, if_none_match=inm))


@router.get("/albums/{album_id}/thumbnail")
@limiter.limit(THUMBNAIL_LIMIT)
def get_album_thumbnail(
    request: Request,
    album_id: UUID,
    immich_service: Annotated[ImmichService, Depends(get_immich_service)],
    size: ThumbnailSize = "preview",
) -> Response:
    # An album has no thumbnail of its own - its cover is one of its assets (Immich's chosen cover,
    # or the first asset as a fallback), whose bytes are then served like any other asset thumbnail.
    cover_asset_id = immich_service.get_album_cover_asset_id(album_id)
    if cover_asset_id is None:
        raise HTTPException(status_code=404, detail="album has no cover")
    return _proxy_thumbnail(
        request, lambda inm: immich_service.get_asset_thumbnail(cover_asset_id, size, if_none_match=inm)
    )
