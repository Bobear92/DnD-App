"""Who may reach a world's shared content — the ONE place this is decided.

World content (locations, NPCs, the calendar, the timeline) is keyed by `world_id`. The API still reaches it through a
campaign URL, so a service first resolves the campaign to its world (`world_of_campaign`) and then asks for the
caller's role in that world. Never hand-roll a CampaignMember query for world content.

Roles:
- 'gm'     — the world's creator (the GM of every campaign in it).
- 'player' — a member of any campaign in the world, ended campaigns included.

What a player may SEE inside the world is gm/worlds/visibility.py's job (grants). NPCs, locations, eras and timeline
events use it; session notes still use their `is_visible_to_players` flag until T5 of docs/tickets/world-vs-campaign.md.
"""
from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from shared.database import get_db

from gm.campaigns.models import Campaign, CampaignMember
from gm.worlds.models import World


def world_of_campaign(db: Session, campaign_id: int) -> int:
    """The world a campaign belongs to. 404 when the campaign does not exist."""
    world_id = db.query(Campaign.world_id).filter(Campaign.id == campaign_id).scalar()
    if world_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    return world_id


def world_role(db: Session, world_id: int, user_id: int) -> Optional[str]:
    """'gm', 'player', or None when the user has no place in the world (or it does not exist)."""
    world = db.query(World).filter(World.id == world_id).first()
    if world is None:
        return None
    if world.created_by == user_id:
        return 'gm'
    member = (
        db.query(CampaignMember.id)
        .join(Campaign, Campaign.id == CampaignMember.campaign_id)
        .filter(Campaign.world_id == world_id, CampaignMember.user_id == user_id)
        .first()
    )
    return 'player' if member else None


def require_world_access(db: Session, world_id: int, user_id: int) -> str:
    """The caller's role in the world; 403 when they have none."""
    role = world_role(db, world_id, user_id)
    if role is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="You must be a member of a campaign in this world")
    return role


def require_world_gm(db: Session, world_id: int, user_id: int) -> None:
    """403 unless the caller is the world's GM."""
    if world_role(db, world_id, user_id) != 'gm':
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="Only the GM of this world can perform this action")


def scope_world_id(request: Request, db: Session = Depends(get_db)) -> int:
    """Route dependency for world content mounted under BOTH addresses (main.py WORLD_CONTENT_ROUTERS):
    `/api/gm/worlds/{world_id}/...` (the GM building a world before any campaign exists) and
    `/api/gm/campaigns/{campaign_id}/...` (inside a campaign). Either way the route gets the world id; the service
    then checks the caller's role in that world. 404 for a world or campaign that does not exist.
    """
    params = request.path_params
    try:
        if "world_id" in params:
            world_id = int(params["world_id"])
            if not db.query(World.id).filter(World.id == world_id).first():
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="World not found")
            return world_id
        return world_of_campaign(db, int(params["campaign_id"]))
    except (KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="World not found")


def scope_campaign_id(request: Request) -> Optional[int]:
    """Route dependency beside `scope_world_id`: the campaign of a campaign address, None on a world address. For the
    few world-content reads that also carry a campaign's own state (the calendar's "today" is per campaign)."""
    try:
        return int(request.path_params["campaign_id"])
    except (KeyError, ValueError):
        return None


def is_campaign_member(db: Session, campaign_id: int, user_id: int) -> bool:
    return db.query(CampaignMember.id).filter(
        CampaignMember.campaign_id == campaign_id, CampaignMember.user_id == user_id).first() is not None
