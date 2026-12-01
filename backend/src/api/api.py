"""REST API entrypoint - routes are mounted here.

Routes don't catch this app's own domain exceptions (GameNotFoundError etc.) - those propagate to
the app-level handlers registered in main.py, which is the single place mapping them to HTTP
status codes."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from api.admin_api import router as admin_router
from api.admin_daily_api import router as admin_daily_router
from api.admin_games_api import router as admin_games_router
from api.admin_invites_api import router as admin_invites_router
from api.admin_notifications_api import router as admin_notifications_router
from api.admin_reports_api import router as admin_reports_router
from api.admin_workers_api import router as admin_workers_router
from api.auth_api import router as auth_router
from api.daily_api import router as daily_router
from api.deps import get_db_session
from api.dto.config import ConfigOut
from api.dto.health import HealthOut
from api.games_api import router as games_router
from api.media_api import router as media_router
from api.notifications_api import router as notifications_router
from api.reports_api import router as reports_router
from config import Settings, get_settings

router = APIRouter(prefix="/api/v1")
router.include_router(auth_router)
router.include_router(admin_router)
router.include_router(admin_games_router)
router.include_router(admin_daily_router)
router.include_router(admin_invites_router)
router.include_router(admin_reports_router)
router.include_router(admin_notifications_router)
router.include_router(admin_workers_router)
router.include_router(daily_router)
router.include_router(reports_router)
router.include_router(notifications_router)
router.include_router(games_router)
router.include_router(media_router)


@router.get("/health", response_model=HealthOut)
def health_check(session: Annotated[Session, Depends(get_db_session)]) -> HealthOut:
    # Allow-listed in auth_middleware.py (Docker's healthcheck request carries no session cookie).
    # Checks only this app's own DB, not Immich's - mixing the two would make this container
    # report unhealthy for a problem that isn't its own.
    try:
        session.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=503, detail="database unavailable") from exc
    return HealthOut(status="ok")


@router.get("/config", response_model=ConfigOut)
def get_config(settings: Annotated[Settings, Depends(get_settings)]) -> ConfigOut:
    # No rate limit of its own (static config, no DB/Immich call) - used by the frontend's "Ver en
    # Immich" buttons. Requires a session like everything else now (the default-deny middleware),
    # even though this route declares no auth dependency itself. Depends() rather than calling
    # get_settings() inline (see auth_api.py) so
    # tests can override this one dependency without touching the lru_cache singleton every other
    # module shares.
    return ConfigOut(
        immich_external_url=settings.immich_public_url,
        # Gated on push_enabled (all three VAPID settings), not vapid_public_key alone - exposing
        # just the public key with the private key or contact email missing would let the frontend
        # show the notifications section for a feature that can subscribe but can never send.
        push_public_key=settings.vapid_public_key if settings.push_enabled else None,
    )
