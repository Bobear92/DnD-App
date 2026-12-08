from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from gm.campaigns.models import Campaign, CampaignMember
from gm.worlds.access import require_world_access, require_world_gm
from gm.worlds.models import World
from gm.worlds.schemas import WorldCampaignItem, WorldCreate, WorldUpdate


def _get_world_or_404(db: Session, world_id: int) -> World:
    world = db.query(World).filter(World.id == world_id).first()
    if not world:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="World not found")
    return world


def _campaigns_for(db: Session, world: World, user_id: int) -> list[Campaign]:
    """The GM sees every campaign in the world; a player only the ones they are a member of."""
    query = db.query(Campaign).filter(Campaign.world_id == world.id)
    if world.created_by != user_id:
        query = query.join(CampaignMember, CampaignMember.campaign_id == Campaign.id).filter(
            CampaignMember.user_id == user_id)
    return query.order_by(Campaign.id).all()


def _to_dict(db: Session, world: World, user_id: int) -> dict:
    return {
        "id": world.id,
        "name": world.name,
        "description": world.description,
        "created_by": world.created_by,
        "created_at": world.created_at,
        "updated_at": world.updated_at,
        "campaigns": [WorldCampaignItem.model_validate(c).model_dump() for c in _campaigns_for(db, world, user_id)],
    }


def create_world(db: Session, data: WorldCreate, user_id: int) -> dict:
    """Any user may create a world; they become its GM."""
    world = World(name=data.name, description=data.description, created_by=user_id)
    db.add(world)
    db.commit()
    db.refresh(world)
    return _to_dict(db, world, user_id)


def list_worlds(db: Session, user_id: int) -> list[dict]:
    """Worlds the user runs, plus worlds where they play in at least one campaign."""
    played = (
        db.query(Campaign.world_id)
        .join(CampaignMember, CampaignMember.campaign_id == Campaign.id)
        .filter(CampaignMember.user_id == user_id)
    )
    worlds = (
        db.query(World)
        .filter((World.created_by == user_id) | (World.id.in_(played)))
        .order_by(World.id)
        .all()
    )
    return [_to_dict(db, w, user_id) for w in worlds]


def get_world(db: Session, world_id: int, user_id: int) -> dict:
    world = _get_world_or_404(db, world_id)
    require_world_access(db, world_id, user_id)
    return _to_dict(db, world, user_id)


def update_world(db: Session, world_id: int, data: WorldUpdate, user_id: int) -> dict:
    world = _get_world_or_404(db, world_id)
    require_world_gm(db, world_id, user_id)
    if data.name is not None:
        world.name = data.name
    if data.description is not None:
        world.description = data.description
    db.commit()
    db.refresh(world)
    return _to_dict(db, world, user_id)


def delete_world(db: Session, world_id: int, user_id: int) -> None:
    """Only an empty world can be deleted: its campaigns hold players' characters, so they go first, one by one."""
    world = _get_world_or_404(db, world_id)
    require_world_gm(db, world_id, user_id)
    if db.query(Campaign.id).filter(Campaign.world_id == world_id).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Delete this world's campaigns before deleting the world")
    db.delete(world)
    db.commit()
