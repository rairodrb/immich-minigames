"""Admin REST endpoints that let an is_admin account list, edit (full name/username/
skin) and delete any other account. Mounted under /admin by api/api.py. Reuses auth_api.py's
get_current_user dependency and api/dto/auth.py's DTOs (UpdateProfileIn/UpdateSkinIn/UserOut) -
these are the same shapes the self-service /auth/me routes already accept/return, just applied to
an arbitrary user_id instead of the caller's own account."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from api.auth_api import get_auth_service, get_current_user
from api.deps import get_db_session, get_immich_service, get_invite_service
from api.dto.admin import CreateInviteOut
from api.dto.auth import UpdateProfileIn, UpdateSkinIn, UserOut
from app_errors import ConflictError
from observability.audit import audit
from persistence.users import UserModel
from services import skin_service
from services.account_deletion import delete_account
from services.auth_service import AuthService
from services.immich import ImmichService
from services.invite_service import InviteService

router = APIRouter(prefix="/admin", tags=["admin"])


class CannotDeleteSelfError(ConflictError):
    code = "cannot_delete_self"


def get_current_admin_user(user: Annotated[UserModel, Depends(get_current_user)]) -> UserModel:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="admin access required")
    return user


def _get_target_user(auth_service: AuthService, user_id: UUID) -> UserModel:
    user = auth_service.get_user_by_id(user_id)
    if user is None:
        raise HTTPException(status_code=404, detail=f"user {user_id} not found")
    return user


@router.get("/users", response_model=list[UserOut])
def list_users(
    _admin: Annotated[UserModel, Depends(get_current_admin_user)],
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 5,
) -> list[UserOut]:
    return [UserOut.model_validate(u) for u in auth_service.list_users(offset=offset, limit=limit)]


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: UUID,
    body: UpdateProfileIn,
    _admin: Annotated[UserModel, Depends(get_current_admin_user)],
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
) -> UserOut:
    target = _get_target_user(auth_service, user_id)
    updated = auth_service.update_profile(target, username=body.username, full_name=body.full_name)
    return UserOut.model_validate(updated)


@router.post("/users/{user_id}/password-reset", response_model=CreateInviteOut, status_code=201)
def create_password_reset(
    user_id: UUID,
    _admin: Annotated[UserModel, Depends(get_current_admin_user)],
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
    invite_service: Annotated[InviteService, Depends(get_invite_service)],
) -> CreateInviteOut:
    target = _get_target_user(auth_service, user_id)
    invite, token = invite_service.create_invite(kind="password_reset", user_id=target.id)
    # In addition to invite_service's own generic invite_created - this one
    # carries target_user_id, which invite_service has no reason to know about.
    audit(
        "password_reset_created",
        target_user_id=str(target.id),
        invite_id=str(invite.id),
        expires_at=invite.expires_at.isoformat(),
    )
    return CreateInviteOut(id=invite.id, token=token, expires_at=invite.expires_at)


@router.put("/users/{user_id}/skin", response_model=UserOut)
def update_user_skin(
    user_id: UUID,
    body: UpdateSkinIn,
    _admin: Annotated[UserModel, Depends(get_current_admin_user)],
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
    immich_service: Annotated[ImmichService, Depends(get_immich_service)],
) -> UserOut:
    target = _get_target_user(auth_service, user_id)
    updated = skin_service.set_skin(auth_service, immich_service, target, body.person_id)
    return UserOut.model_validate(updated)


@router.delete("/users/{user_id}", status_code=204)
def delete_user(
    user_id: UUID,
    admin: Annotated[UserModel, Depends(get_current_admin_user)],
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
    session: Annotated[Session, Depends(get_db_session)],
) -> None:
    # Also what guarantees an admin always remains: whoever deletes one is another.
    if user_id == admin.id:
        raise CannotDeleteSelfError("an admin can't delete their own account")
    delete_account(session, _get_target_user(auth_service, user_id))
