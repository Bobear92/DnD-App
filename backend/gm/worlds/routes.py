from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from auth.models import User
from gm.worlds import service
from gm.worlds.schemas import WorldCreate, WorldListItem, WorldResponse, WorldUpdate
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


@router.delete("/{world_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_world(world_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Delete an empty world (GM only); 400 while it still has campaigns."""
    service.delete_world(db, world_id, current_user.id)
