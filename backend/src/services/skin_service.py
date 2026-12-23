"""Setting an account's skin - the Immich person whose face stands in as its avatar. Kept apart
from AuthService, which has no Immich dependency by design: this is the one account change that
needs to check something against Immich first."""

from uuid import UUID

from app_errors import NotFoundError
from games.ports import ContentQueries
from persistence.users import UserModel
from services.auth_service import AuthService


class SkinPersonNotFoundError(NotFoundError):
    code = "person_not_found"


def set_skin(
    auth_service: AuthService, immich_service: ContentQueries, user: UserModel, person_id: UUID | None
) -> UserModel:
    """None clears the skin; any other id has to be a person Immich still has."""
    if person_id is not None and not immich_service.get_persons(ids=frozenset({person_id}), limit=1):
        raise SkinPersonNotFoundError(f"person {person_id} not found")
    return auth_service.set_skin(user, person_id)
