"""ExcludingContentQueries: what each query actually receives once the daily's no-repeat window
(hard) and open reports (soft) are applied, exactly as the daily builds it -
reports' filter_for over a source that already carries the window."""

import uuid
from typing import Any

import pytest

from services.excluding_content_queries import ExcludingContentQueries, Exclusions, with_exclusions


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

    def get_assets(self, *, ids=None, exclude_ids=frozenset(), limit=None, **_ignored):
        return self._record("get_assets", ids=ids, exclude_ids=exclude_ids, limit=limit)

    def get_persons(self, *, ids=None, exclude_ids=frozenset(), limit=None, **_ignored):
        return self._record("get_persons", ids=ids, exclude_ids=exclude_ids, limit=limit)

    def get_albums(self, *, ids=None, exclude_ids=frozenset(), limit=None, **_ignored):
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

    def get_top_co_occurring_persons(self, person_id, *, limit=3, exclude_ids=frozenset()):
        return self._record("get_top_co_occurring_persons", exclude_ids=exclude_ids)


WINDOW = frozenset({uuid.uuid4()})
REPORTED = Exclusions(
    asset_ids=frozenset({uuid.uuid4()}), person_ids=frozenset({uuid.uuid4()}), album_ids=frozenset({uuid.uuid4()})
)
CALLER = frozenset({uuid.uuid4()})


def _daily(inner: _RecordingInner) -> ExcludingContentQueries:
    windowed = with_exclusions(inner, hard=Exclusions.everywhere(WINDOW))  # type: ignore[arg-type]
    result = with_exclusions(windowed, soft=REPORTED)
    assert isinstance(result, ExcludingContentQueries)
    return result


@pytest.mark.parametrize(
    ("method", "reported"),
    [("get_assets", REPORTED.asset_ids), ("get_persons", REPORTED.person_ids), ("get_albums", REPORTED.album_ids)],
)
class TestSampling:
    def test_unions_caller_window_and_reports(self, method, reported):
        inner = _RecordingInner()
        getattr(_daily(inner), method)(exclude_ids=CALLER, limit=3)

        assert inner.calls == [(method, {"ids": None, "exclude_ids": CALLER | WINDOW | reported, "limit": 3})]

    def test_an_empty_sample_retries_without_reports_but_keeps_the_window(self, method, reported):
        inner = _RecordingInner(result=[])
        getattr(_daily(inner), method)(exclude_ids=CALLER, limit=3)

        assert [kwargs["exclude_ids"] for _, kwargs in inner.calls] == [CALLER | WINDOW | reported, CALLER | WINDOW]

    def test_a_lookup_by_id_is_never_filtered(self, method, reported):
        inner = _RecordingInner()
        ids = frozenset({uuid.uuid4()})
        getattr(_daily(inner), method)(ids=ids, limit=1)

        assert inner.calls == [(method, {"ids": ids, "exclude_ids": frozenset(), "limit": 1})]


@pytest.mark.parametrize("method", ["get_random_asset_with_named_faces", "has_named_faces_asset"])
class TestNamedFaces:
    def test_window_hides_assets_only_reports_hide_assets_and_faces(self, method):
        inner = _RecordingInner()
        getattr(_daily(inner), method)(exclude_asset_ids=CALLER, exclude_person_ids=CALLER)

        assert inner.calls == [
            (
                method,
                {
                    "exclude_asset_ids": CALLER | WINDOW | REPORTED.asset_ids,
                    "exclude_person_ids": CALLER | REPORTED.person_ids,
                },
            )
        ]

    def test_an_empty_sample_retries_without_reports_but_keeps_the_window(self, method):
        inner = _RecordingInner(result=[])
        getattr(_daily(inner), method)(exclude_asset_ids=CALLER, exclude_person_ids=CALLER)

        assert [kwargs for _, kwargs in inner.calls][1] == {
            "exclude_asset_ids": CALLER | WINDOW,
            "exclude_person_ids": CALLER,
        }


class TestCoOccurringPersons:
    def test_reported_people_are_kept_out_but_the_window_is_not_applied(self):
        inner = _RecordingInner()
        _daily(inner).get_top_co_occurring_persons(uuid.uuid4(), limit=5, exclude_ids=CALLER)

        assert inner.calls == [("get_top_co_occurring_persons", {"exclude_ids": CALLER | REPORTED.person_ids})]


class TestComposition:
    def test_wrapping_a_wrapper_merges_into_one_layer(self):
        inner = _RecordingInner()
        merged = _daily(inner)

        merged.get_persons(limit=1)

        # One call straight to the real service - no wrapper calling a wrapper.
        assert len(inner.calls) == 1

    def test_no_exclusions_returns_the_source_unchanged(self):
        inner = _RecordingInner()
        assert with_exclusions(inner) is inner  # type: ignore[arg-type]
