"""Player-facing metadata-reporting endpoints - lets any logged-in account flag a person/album/asset
as having bad metadata, and see what it's about to report before doing so. Mounted under /reports
by api/api.py."""

from dataclasses import asdict
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request

from api.auth_api import get_current_user
from api.deps import get_immich_service, get_reports_service
from api.dto.reports import CreateReportIn, ReportContextOut
from api.rate_limit import REPORT_LIMIT, SEARCH_LIMIT, limiter
from games.report_spec import ReportEntity
from persistence.users import UserModel
from services.immich import ImmichService
from services.reports_service import ReportsService, report_context

router = APIRouter(prefix="/reports", tags=["reports"])


@router.post("", status_code=201, response_model=None)
@limiter.limit(REPORT_LIMIT)
def create_report(
    request: Request,
    body: CreateReportIn,
    user: Annotated[UserModel, Depends(get_current_user)],
    reports_service: Annotated[ReportsService, Depends(get_reports_service)],
) -> None:
    reports_service.create(
        user_id=user.id,
        entity_type=body.entity_type.value,
        entity_id=body.entity_id,
        reasons=[reason.value for reason in body.reasons],
        note=body.note,
    )


@router.get("/context", response_model=ReportContextOut | None)
@limiter.limit(SEARCH_LIMIT)
def get_report_context(
    request: Request,
    entity_type: ReportEntity,
    entity_id: UUID,
    _user: Annotated[UserModel, Depends(get_current_user)],
    immich_service: Annotated[ImmichService, Depends(get_immich_service)],
) -> ReportContextOut | None:
    context = report_context(immich_service, entity_type, entity_id)
    return ReportContextOut(**asdict(context)) if context is not None else None
