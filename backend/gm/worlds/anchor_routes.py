"""Creating and linking world content from a starting point (a character, an NPC, an organization) — gm/worlds/anchors.py."""
from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from auth.models import User
from gm.worlds import anchors
from gm.worlds.schemas import AnchoredCreate, AnchoredLinkExisting, AnchoredLinkResponse
from shared.database import get_db
from shared.dependencies import get_current_user

router = APIRouter(prefix="/api/anchors", tags=["Starting points"])


@router.get("/{anchor_type}/{anchor_id}/{content_type}", response_model=List[AnchoredLinkResponse])
def list_links(anchor_type: str, anchor_id: int, content_type: str,
               current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """What is linked to the starting point: the pieces the caller can see (anyone who can read the starting point)."""
    return anchors.list_links(db, anchor_type, anchor_id, content_type, current_user.id)


@router.post("/{anchor_type}/{anchor_id}/{content_type}", response_model=AnchoredLinkResponse,
             status_code=status.HTTP_201_CREATED)
def create_from_anchor(anchor_type: str, anchor_id: int, content_type: str, data: AnchoredCreate,
                       current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create a piece from the starting point and link it (its owner / an editor of the NPC or organization / the GM)."""
    fields = data.model_dump(exclude_unset=True, exclude={"link_description"})
    return anchors.create_from_anchor(db, anchor_type, anchor_id, content_type, fields, data.link_description,
                                      current_user.id)


@router.post("/{anchor_type}/{anchor_id}/{content_type}/existing", response_model=AnchoredLinkResponse,
             status_code=status.HTTP_201_CREATED)
def link_existing(anchor_type: str, anchor_id: int, content_type: str, data: AnchoredLinkExisting,
                  current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Link a piece the caller can already see. Grants nothing."""
    return anchors.link_existing(db, anchor_type, anchor_id, content_type, data.content_id, data.link_description,
                                 current_user.id)


@router.delete("/{anchor_type}/{anchor_id}/{content_type}/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def unlink(anchor_type: str, anchor_id: int, content_type: str, link_id: int,
           current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Remove a link (never the piece)."""
    anchors.unlink(db, anchor_type, anchor_id, content_type, link_id, current_user.id)
