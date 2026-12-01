"""Nested composition of the two exclusion wrappers, exactly as the daily builds it:
_ReportsExcludingImmichService(_ExcludingImmichService(immich)). The outer wrapper passes every
exclusion kwarg explicitly, so the inner one must declare each of them rather than let it fall into
**kwargs and pass its own value too (that raised "got multiple values for keyword argument").
These tests check, for each of the five overridden methods, that the nested call doesn't raise and
that the innermost service receives the union of both wrappers' exclusions plus the caller's."""

import uuid
from typing import Any

import pytest

from services.daily_challenge_service import _ExcludingImmichService
from services.reports_service import ReportExclusions, _ReportsExcludingImmichService


class _RecordingInner:
    """Fake ContentQueries: records each call's kwargs and returns a configurable result.
    Signatures mirror ImmichService's real ones - no **kwargs - so an unexpected kwarg fails here
    the same way it would against the real service."""

    def __init__(self, result: Any = ("x",)) -> None:
        self.result = result
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def _record(self, name: str, **kwargs: Any) -> Any:
        self.calls.append((name, kwargs))
        return self.result

    def get_assets(self, *, ids=None, exclude_ids=frozenset(), limit=None):
        return self._record("get_assets", ids=ids, exclude_ids=exclude_ids, limit=limit)

    def get_persons(self, *, ids=None, exclude_ids=frozenset(), limit=None):
        return self._record("get_persons", ids=ids, exclude_ids=exclude_ids, limit=limit)

    def get_albums(self, *, ids=None, exclude_ids=frozenset(), limit=None):
        return self._record("get_albums", ids=ids, exclude_ids=exclude_ids, limit=limit)

    def get_random_asset_with_named_faces(self, *, exclude_asset_ids=frozenset(), exclude_person_ids=frozenset()):
        return self._record(
            "get_random_asset_with_named_faces",
            exclude_asset_ids=exclude_asset_ids,
            exclude_person_ids=exclude_person_ids,
        )

    def has_named_faces_asset(self, *, exclude_asset_ids=frozenset(), exclude_person_ids=frozenset()):
        return self._record(
            "has_named_faces_asset", exclude_asset_ids=exclude_asset_ids, exclude_person_ids=exclude_person_ids
        )


WINDOW = frozenset({uuid.uuid4()})
REPORTED_ASSET = frozenset({uuid.uuid4()})
REPORTED_PERSON = frozenset({uuid.uuid4()})
REPORTED_ALBUM = frozenset({uuid.uuid4()})
CALLER = frozenset({uuid.uuid4()})


def _nested(inner: _RecordingInner) -> _ReportsExcludingImmichService:
    return _ReportsExcludingImmichService(
        _ExcludingImmichService(inner, WINDOW),  # type: ignore[arg-type]
        ReportExclusions(asset_ids=REPORTED_ASSET, person_ids=REPORTED_PERSON, album_ids=REPORTED_ALBUM),
    )


@pytest.mark.parametrize(
    ("method", "reported"),
    [("get_assets", REPORTED_ASSET), ("get_persons", REPORTED_PERSON), ("get_albums", REPORTED_ALBUM)],
)
def test_nested_sampling_methods_union_all_exclusions(method: str, reported: frozenset[uuid.UUID]) -> None:
    inner = _RecordingInner()
    getattr(_nested(inner), method)(exclude_ids=CALLER, limit=3)

    assert inner.calls == [(method, {"ids": None, "exclude_ids": CALLER | reported | WINDOW, "limit": 3})]


@pytest.mark.parametrize("method", ["get_random_asset_with_named_faces", "has_named_faces_asset"])
def test_nested_named_faces_methods_union_all_exclusions(method: str) -> None:
    inner = _RecordingInner()
    getattr(_nested(inner), method)(exclude_asset_ids=CALLER)

    assert inner.calls == [
        (method, {"exclude_asset_ids": CALLER | REPORTED_ASSET | WINDOW, "exclude_person_ids": REPORTED_PERSON})
    ]


@pytest.mark.parametrize("method", ["get_random_asset_with_named_faces", "has_named_faces_asset"])
def test_named_faces_keeps_caller_person_exclusion(method: str) -> None:
    inner = _RecordingInner()
    getattr(_nested(inner), method)(exclude_person_ids=CALLER)

    assert inner.calls[0][1]["exclude_person_ids"] == CALLER | REPORTED_PERSON


@pytest.mark.parametrize("method", ["get_random_asset_with_named_faces", "has_named_faces_asset"])
def test_named_faces_retry_drops_report_exclusion_but_keeps_window_and_caller(method: str) -> None:
    inner = _RecordingInner(result=[])
    getattr(_nested(inner), method)(exclude_asset_ids=CALLER, exclude_person_ids=CALLER)

    # First attempt: everything excluded. Retry (reports wrapper only): the window, being the
    # inner wrapper, still applies; the caller's own exclusions are never dropped.
    assert [kwargs for _, kwargs in inner.calls] == [
        {"exclude_asset_ids": CALLER | REPORTED_ASSET | WINDOW, "exclude_person_ids": CALLER | REPORTED_PERSON},
        {"exclude_asset_ids": CALLER | WINDOW, "exclude_person_ids": CALLER},
    ]
