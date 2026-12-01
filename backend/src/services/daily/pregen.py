"""Pre-generates each day's daily challenges in the background, so the first player of the day
doesn't wait inside their own request for a 100-question/100-card chain to be built.

Its own thread, independent of push (services/notifications/runner.py only starts when push is
configured): checks right at startup and then every few minutes whether every enabled daily mode
already has today's challenge, generating the missing ones - so a new day's challenges are ready a
few minutes after midnight (APP_TIMEZONE, see src/clock.py), and a mode enabled mid-day gets its
challenge shortly after.

Generation goes through DailyChallengeService.get_or_create_challenge, the exact path a player's
request takes - same advisory lock, same ON CONFLICT backstop - so a player arriving while this is
mid-build simply waits for it and reads the result, and a second backend process doing the same
just finds the row already there. Nothing here needs its own locking."""

import logging
import threading
from datetime import date

import clock
from games.errors import NotEnoughContentError
from services.daily.challenge_service import DailyChallengeService
from services.daily.settings import DailySettingsService
from services.immich import ImmichService

logger = logging.getLogger(__name__)

CHECK_INTERVAL_SECONDS = 300


class DailyPregenRunner:
    def __init__(self, session_factory, immich_service: ImmichService, *, enabled: bool = True) -> None:
        self._session_factory = session_factory
        self._immich_service = immich_service
        self._enabled = enabled
        self._thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        # Modes whose generation failed for lack of content on a given day - not retried every
        # check (each attempt is a full, expensive build that will keep failing the same way, plus
        # a warning in the log). A player opening that mode still gets the real error as before.
        self._failed: set[tuple[date, str, str]] = set()

    def start(self) -> None:
        """No-op if disabled (DAILY_PREGEN_ENABLED=false) or already running."""
        if self._thread is not None or not self._enabled:
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True, name="daily-pregen")
        self._thread.start()

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.run_once()
            except Exception:
                logger.exception("daily pre-generation crashed")
            self._stop_event.wait(CHECK_INTERVAL_SECONDS)

    def run_once(self, today: date | None = None) -> list[tuple[str, str]]:
        """One pass over every enabled mode; returns the (game_type, mode) pairs it checked
        successfully (already existing or just generated). Each mode gets its own transaction, so
        one failing doesn't stop the rest."""
        today = today or clock.today()
        self._failed = {key for key in self._failed if key[0] == today}  # forget past days
        ready: list[tuple[str, str]] = []
        session = self._session_factory()
        try:
            for game_type, mode in DailySettingsService(session).list_enabled():
                if self._stop_event.is_set():
                    break
                if (today, game_type, mode) in self._failed:
                    continue
                try:
                    DailyChallengeService(session, self._immich_service).get_or_create_challenge(today, game_type, mode)
                    ready.append((game_type, mode))
                except NotEnoughContentError as exc:
                    session.rollback()
                    self._failed.add((today, game_type, mode))
                    logger.warning("daily %s/%s for %s not pre-generated: %s", game_type, mode, today, exc)
                except Exception:
                    session.rollback()
                    logger.exception("daily %s/%s for %s pre-generation failed", game_type, mode, today)
        finally:
            session.close()
        return ready

    def shutdown(self, timeout: float = 5.0) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=timeout)
