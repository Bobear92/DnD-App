from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from auth.models import User
from gm.campaigns.models import Campaign, CampaignMember
from gm.worlds.access import require_world_access, require_world_gm, world_role
from gm.worlds.models import ContentGrant, World
from gm.worlds.schemas import GrantSet, WorldCampaignItem, WorldCreate, WorldUpdate
from gm.worlds.visibility import get_type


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


# ── Grants: the GM shares world content with campaigns and players ───────────

def get_grantees(db: Session, world_id: int, user_id: int, content_type: Optional[str] = None,
                 content_id: Optional[int] = None) -> dict:
    """Who the GM can share with: every campaign in the world (ended ones too) and every player in any of them. Given a
    piece of campaign-scoped content (a session note), only its own campaign and that campaign's players."""
    _get_world_or_404(db, world_id)
    require_world_gm(db, world_id, user_id)
    only_campaign = None
    if content_type is not None and content_id is not None:
        spec = _require_content_in_world(db, world_id, content_type, content_id)
        only_campaign = spec.campaign_of(db, content_id)
    campaign_query = db.query(Campaign).filter(Campaign.world_id == world_id)
    player_query = (
        db.query(User)
        .join(CampaignMember, CampaignMember.user_id == User.id)
        .join(Campaign, Campaign.id == CampaignMember.campaign_id)
        .filter(Campaign.world_id == world_id, CampaignMember.role == "player")
    )
    if only_campaign is not None:
        campaign_query = campaign_query.filter(Campaign.id == only_campaign)
        player_query = player_query.filter(Campaign.id == only_campaign)
    campaigns = campaign_query.order_by(Campaign.id).all()
    players = player_query.distinct().order_by(User.username).all()
    return {
        "campaigns": [{"id": c.id, "name": c.name, "status": c.status} for c in campaigns],
        "players": [{"id": u.id, "username": u.username} for u in players],
    }


def _require_content_in_world(db: Session, world_id: int, content_type: str, content_id: int):
    spec = get_type(content_type)
    if spec.world_of(db, content_id) != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{spec.label} not found in this world")
    return spec


def get_grants(db: Session, world_id: int, content_type: str, content_id: int, user_id: int) -> dict:
    """Everyone a piece is shared with, one entry per grantee (GM only)."""
    _get_world_or_404(db, world_id)
    require_world_gm(db, world_id, user_id)
    spec = _require_content_in_world(db, world_id, content_type, content_id)
    rows = db.query(ContentGrant).filter(
        ContentGrant.content_type == content_type, ContentGrant.content_id == content_id).all()

    by_grantee: dict = {}
    for g in rows:
        entry = by_grantee.setdefault((g.grantee_type, g.grantee_id),
                                      {"piece": False, "sections": set(), "can_edit": False})
        if g.section is None:
            entry["piece"] = True
            entry["can_edit"] = bool(g.can_edit)
        else:
            entry["sections"].add(g.section)

    campaign_ids = [gid for (gtype, gid) in by_grantee if gtype == "campaign"]
    user_ids = [gid for (gtype, gid) in by_grantee if gtype == "user"]
    campaigns = {c.id: c for c in db.query(Campaign).filter(Campaign.id.in_(campaign_ids)).all()} if campaign_ids else {}
    users = {u.id: u for u in db.query(User).filter(User.id.in_(user_ids)).all()} if user_ids else {}

    grants = []
    for (gtype, gid), entry in by_grantee.items():
        if gtype == "campaign":
            c = campaigns.get(gid)
            name, c_status = (c.name, c.status) if c else ("Deleted campaign", None)
        else:
            u = users.get(gid)
            name, c_status = (u.username if u else "Deleted user"), None
        grants.append({
            "grantee_type": gtype, "grantee_id": gid, "name": name, "campaign_status": c_status,
            "piece": entry["piece"], "sections": [k for k in spec.section_keys if k in entry["sections"]],
            "can_edit": entry["can_edit"],
        })
    # Campaigns first, then players, each by name.
    grants.sort(key=lambda g: (g["grantee_type"] != "campaign", g["name"].lower()))
    return {
        "content_type": content_type,
        "content_id": content_id,
        "sections": [{"key": k, "label": label} for k, (label, _) in spec.sections.items()],
        "grants": grants,
        "editable": spec.player_editable,
    }


def set_grant(db: Session, world_id: int, content_type: str, content_id: int, data: GrantSet, user_id: int) -> dict:
    """Replace what one grantee has of one piece. `piece: false` with no sections removes the grantee entirely."""
    _get_world_or_404(db, world_id)
    require_world_gm(db, world_id, user_id)
    spec = _require_content_in_world(db, world_id, content_type, content_id)

    unknown = [s for s in data.sections if s not in spec.sections]
    if unknown:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail=f"Unknown section(s) for {content_type}: {', '.join(unknown)}")
    if data.can_edit:
        # One player at a time: a campaign share never carries edit rights (every player of it could edit).
        if data.grantee_type != "user":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                detail="Edit rights are given to one player, not to a campaign")
        if not data.piece:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                detail="Edit rights need the piece itself to be shared")
        if not spec.player_editable:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                detail=f"Players cannot edit a {spec.label}")
    if data.grantee_type == "campaign":
        if not db.query(Campaign.id).filter(Campaign.id == data.grantee_id, Campaign.world_id == world_id).first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That campaign is not in this world")
    elif world_role(db, world_id, data.grantee_id) != "player":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That user is not a player in this world")
    # Campaign-scoped content (a session note) is shared only inside its own campaign.
    own_campaign = spec.campaign_of(db, content_id)
    if own_campaign is not None:
        if data.grantee_type == "campaign" and data.grantee_id != own_campaign:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                detail=f"A {spec.label} can only be shared with its own campaign")
        if data.grantee_type == "user" and not db.query(CampaignMember.id).filter(
                CampaignMember.campaign_id == own_campaign, CampaignMember.user_id == data.grantee_id,
                CampaignMember.role == "player").first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                detail=f"A {spec.label} can only be shared with a player of its own campaign")

    db.query(ContentGrant).filter(
        ContentGrant.content_type == content_type, ContentGrant.content_id == content_id,
        ContentGrant.grantee_type == data.grantee_type, ContentGrant.grantee_id == data.grantee_id,
    ).delete(synchronize_session=False)
    wanted = ([None] if data.piece else []) + sorted(set(data.sections))
    for section in wanted:
        db.add(ContentGrant(world_id=world_id, content_type=content_type, content_id=content_id, section=section,
                            grantee_type=data.grantee_type, grantee_id=data.grantee_id,
                            can_edit=data.can_edit and section is None))
    db.commit()
    return get_grants(db, world_id, content_type, content_id, user_id)
