from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from auth.models import User
from gm.campaigns import teardown
from gm.worlds import revisions, service
from gm.worlds.schemas import (
    ContentGrantsResponse, ContentRevisionResponse, GranteesResponse, GrantSet, WorldCreate, WorldDeletePreview, WorldListItem, WorldResponse,
    WorldUpdate,
)
from shared.database import get_db
from shared.dependencies import get_current_user

router = APIRouter(prefix="/api/gm/worlds", tags=["Worlds"])


@router.post("", response_model=WorldResponse, status_code=status.HTTP_201_CREATED)
def create_world(data: WorldCreate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create a world — any authenticated user becomes its GM."""
    return service.create_world(db, data, current_user.id)


@router.get("", response_model=List[WorldListItem])
def list_worlds(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Worlds the user runs or plays in, each with the campaigns the user can enter."""
    return service.list_worlds(db, current_user.id)


@router.get("/{world_id}", response_model=WorldResponse)
def get_world(world_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """A world (its GM, or a member of any campaign in it)."""
    return service.get_world(db, world_id, current_user.id)


@router.put("/{world_id}", response_model=WorldResponse)
def update_world(world_id: int, data: WorldUpdate, current_user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    """Rename or describe a world (GM only)."""
    return service.update_world(db, world_id, data, current_user.id)


@router.get("/{world_id}/delete-preview", response_model=WorldDeletePreview)
def world_delete_preview(world_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """What deleting this world would take with it, and how many campaigns still block it (GM only)."""
    return teardown.world_delete_preview(db, world_id, current_user.id)


@router.delete("/{world_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_world(world_id: int, confirm_name: str = Query(..., description="The world's exact name, typed by the GM"),
                 current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Delete an empty world (GM only); 400 while it still has campaigns or when the name does not match."""
    teardown.delete_world(db, world_id, current_user.id, confirm_name)


# ── Grants (docs/systems/worlds-and-visibility.md) ───────────────────────────
# Grants live on the world whichever address the content was opened from: the content row carries its world_id.

@router.get("/{world_id}/grantees", response_model=GranteesResponse)
def get_grantees(world_id: int, content_type: Optional[str] = Query(None), content_id: Optional[int] = Query(None),
                 current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The campaigns and players the GM can share world content with (GM only). Given a piece of campaign-scoped
    content (`?content_type=session&content_id=N`), only that piece's campaign and its players."""
    return service.get_grantees(db, world_id, current_user.id, content_type, content_id)


@router.get("/{world_id}/grants/{content_type}/{content_id}", response_model=ContentGrantsResponse)
def get_grants(world_id: int, content_type: str, content_id: int,
               current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Who a piece of world content is shared with, and which sections (GM only)."""
    return service.get_grants(db, world_id, content_type, content_id, current_user.id)


@router.put("/{world_id}/grants/{content_type}/{content_id}", response_model=ContentGrantsResponse)
def set_grant(world_id: int, content_type: str, content_id: int, data: GrantSet,
              current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Replace what one campaign or player is given of a piece (GM only). Returns the piece's grants."""
    return service.set_grant(db, world_id, content_type, content_id, data, current_user.id)


# ── History of editable content (gm/worlds/revisions.py) ─────────────────────

@router.get("/{world_id}/revisions/{content_type}/{content_id}", response_model=List[ContentRevisionResponse])
def list_revisions(world_id: int, content_type: str, content_id: int,
                   current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Every saved version of an NPC, location or timeline event, newest first: the GM, or a player who can see it
    (each version redacted like the piece itself)."""
    return revisions.list_revisions(db, world_id, content_type, content_id, current_user.id)


@router.post("/{world_id}/revisions/{content_type}/{content_id}/{revision_id}/restore",
             response_model=List[ContentRevisionResponse])
def restore_revision(world_id: int, content_type: str, content_id: int, revision_id: int,
                     current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Write an older version back (GM only); recorded as a new version. Returns the history."""
    return revisions.restore_revision(db, world_id, content_type, content_id, revision_id, current_user.id)
