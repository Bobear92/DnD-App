from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, UploadFile, status
from typing import List

from .models import NPC, NPCRelationship, NPCPlayerRelationship
from .schemas import (
    NPCCreate, NPCUpdate,
    NPCRelationshipCreate, NPCRelationshipResponse,
    NPCPlayerRelationshipCreate, NPCPlayerRelationshipResponse,
)
from shared.file_storage import save_upload, delete_upload, delete_owned_upload, delete_upload_folder, NPC_IMAGE, MUSIC
from gm.worlds.models import World
from gm.worlds.access import require_world_access, require_world_gm, world_of_campaign, world_role
from gm.worlds.revisions import record_revision, snapshot
from gm.worlds.visibility import (
    ContentView, content_view, delete_grants, grant_everything, require_editable, require_upload, shared_ids,
)
from auth.models import User


# ── Helpers ────────────────────────────────────────────────────────────────────
# NPCs belong to a world; who may reach them is decided in gm/worlds/access.py.

def _require_world_exists(db: Session, world_id: int) -> None:
    if not db.query(World.id).filter(World.id == world_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="World not found")


def _get_npc_or_404(db: Session, npc_id: int) -> NPC:
    npc = db.query(NPC).filter(NPC.id == npc_id).first()
    if not npc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"NPC {npc_id} not found")
    return npc


def _npc_dict(npc: NPC) -> dict:
    data = {c.name: getattr(npc, c.name) for c in NPC.__table__.columns}
    if npc.status is not None:
        data["status"] = npc.status.value
    return data


def _serialize(npc: NPC, view: ContentView, shared: set, location_view: ContentView = None) -> dict:
    """The NPC as this reader may see it: unshared sections blanked for a player (visibility.redact), and a last
    known location the player cannot see never named (pass the player's `location_view`)."""
    data = view.redact(_npc_dict(npc), npc.id)
    loc_id = data.get("last_known_location_id")
    if loc_id is not None and location_view is not None and not location_view.can_see(loc_id):
        data["last_known_location_id"] = None
    data["is_shared"] = (npc.id in shared) if view.is_gm else None
    # Player editing (docs/tickets/player-legend-editing.md): whether this reader may edit it, and — for a player —
    # exactly which fields (derived from the registry; the server enforces the same set in require_editable).
    data["can_edit"] = view.can_edit(npc.id)
    data["editable_fields"] = None if view.is_gm else sorted(view.editable_fields(npc.id))
    return data


def _serialize_one(db: Session, npc: NPC, view: ContentView, location_view: ContentView = None) -> dict:
    return _serialize(npc, view, shared_ids(db, npc.world_id, "npc", [npc.id]) if view.is_gm else set(),
                      location_view)


def _gm_view(db: Session, npc: NPC, user_id: int) -> dict:
    """After a GM write: the full NPC."""
    return _serialize_one(db, npc, content_view(db, user_id, npc.world_id, "npc", role="gm"))


def _build_relationship_response(rel: NPCRelationship, db: Session) -> NPCRelationshipResponse:
    npc_b = db.query(NPC).filter(NPC.id == rel.npc_b_id).first()
    return NPCRelationshipResponse(
        id=rel.id,
        npc_a_id=rel.npc_a_id,
        npc_b_id=rel.npc_b_id,
        npc_b_name=npc_b.name if npc_b else "Unknown",
        relationship_type=rel.relationship_type,
        description=rel.description,
        created_at=rel.created_at,
    )


def _build_player_rel_response(rel: NPCPlayerRelationship, db: Session) -> NPCPlayerRelationshipResponse:
    user = db.query(User).filter(User.id == rel.user_id).first()
    return NPCPlayerRelationshipResponse(
        id=rel.id,
        npc_id=rel.npc_id,
        user_id=rel.user_id,
        username=user.username if user else "Unknown",
        relationship_type=rel.relationship_type,
        description=rel.description,
        created_at=rel.created_at,
    )


# ── NPC CRUD ───────────────────────────────────────────────────────────────────

def create_npc(db: Session, npc_data: NPCCreate, current_user_id: int) -> dict:
    world_id = npc_data.world_id or world_of_campaign(db, npc_data.campaign_id)
    _require_world_exists(db, world_id)
    require_world_gm(db, world_id, current_user_id)

    db_npc = NPC(world_id=world_id, **npc_data.model_dump(exclude={"campaign_id", "world_id", "share_with_campaign"}))
    db.add(db_npc)
    try:
        db.flush()
        if npc_data.share_with_campaign:
            grant_everything(db, world_id, "npc", db_npc.id, "campaign", npc_data.campaign_id)
        record_revision(db, "npc", db_npc, current_user_id)
        db.commit()
        db.refresh(db_npc)
        return _gm_view(db, db_npc, current_user_id)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Failed to create NPC due to database constraint")


def get_npcs_by_campaign(db: Session, campaign_id: int, current_user_id: int) -> List[dict]:
    return get_npcs_by_world(db, world_of_campaign(db, campaign_id), current_user_id)


def get_npcs_by_world(db: Session, world_id: int, current_user_id: int) -> List[dict]:
    _require_world_exists(db, world_id)
    role = require_world_access(db, world_id, current_user_id)
    view = content_view(db, current_user_id, world_id, "npc", role)
    query = db.query(NPC).filter(NPC.world_id == world_id)
    ids = view.visible_ids()
    if ids is not None:
        query = query.filter(NPC.id.in_(ids))
    shared = shared_ids(db, world_id, "npc") if view.is_gm else set()
    location_view = None if view.is_gm else content_view(db, current_user_id, world_id, "location", role)
    return [_serialize(npc, view, shared, location_view) for npc in query.order_by(NPC.name).all()]


def get_npc_by_id(db: Session, npc_id: int, current_user_id: int) -> dict:
    npc = _get_npc_or_404(db, npc_id)
    role = require_world_access(db, npc.world_id, current_user_id)
    view = content_view(db, current_user_id, npc.world_id, "npc", role)
    view.require(npc.id)
    location_view = None if view.is_gm else content_view(db, current_user_id, npc.world_id, "location", role)
    return _serialize_one(db, npc, view, location_view)


def update_npc(db: Session, npc_id: int, npc_data: NPCUpdate, current_user_id: int) -> dict:
    """The GM, or a player the GM gave edit rights to (their legend): they change only the name and the fields of the
    sections they can see (visibility.require_editable). Every save is a revision."""
    npc = _get_npc_or_404(db, npc_id)
    role = require_world_access(db, npc.world_id, current_user_id)
    view = content_view(db, current_user_id, npc.world_id, "npc", role)
    location_view = None if view.is_gm else content_view(db, current_user_id, npc.world_id, "location", role)
    seen = None if view.is_gm else _serialize(npc, view, set(), location_view)
    changes = require_editable(view, npc.id, npc_data.model_dump(exclude_unset=True), seen)

    before = snapshot(npc)
    for field, value in changes.items():
        setattr(npc, field, value)

    try:
        record_revision(db, "npc", npc, current_user_id, before)
        db.commit()
        db.refresh(npc)
        return _serialize_one(db, npc, view, location_view)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Failed to update NPC due to database constraint")


def delete_npc(db: Session, npc_id: int, current_user_id: int) -> dict:
    npc = _get_npc_or_404(db, npc_id)
    require_world_gm(db, npc.world_id, current_user_id)

    name, world_id = npc.name, npc.world_id
    delete_grants(db, "npc", npc.id)
    db.delete(npc)  # location links to it go too (locations/links.py listener)
    db.commit()
    delete_upload_folder(NPC_IMAGE, world_id, npc_id)
    delete_upload_folder(MUSIC, "npcs", world_id, npc_id)
    return {"message": f"NPC '{name}' deleted successfully"}


# ── Image upload ───────────────────────────────────────────────────────────────

def _portrait_writer(db: Session, npc_id: int, user_id: int):
    """The NPC and its reader's view, once they may change its portrait: the GM, or a player with edit rights who can
    see its Appearance (visibility.require_upload)."""
    npc = _get_npc_or_404(db, npc_id)
    role = require_world_access(db, npc.world_id, user_id)
    view = content_view(db, user_id, npc.world_id, "npc", role)
    require_upload(view, npc.id, "image_path")
    return npc, view, role


def _after_portrait_change(db: Session, npc: NPC, view: ContentView, role: str, user_id: int, before: dict) -> dict:
    record_revision(db, "npc", npc, user_id, before)
    db.commit()
    db.refresh(npc)
    location_view = None if view.is_gm else content_view(db, user_id, npc.world_id, "location", role)
    return _serialize_one(db, npc, view, location_view)


async def upload_npc_image(db: Session, npc_id: int, file: UploadFile, current_user_id: int) -> dict:
    npc, view, role = _portrait_writer(db, npc_id, current_user_id)
    before = snapshot(npc)
    new_path = await save_upload(file, NPC_IMAGE, npc.world_id, npc_id)
    if npc.image_path:
        delete_upload(npc.image_path)
    npc.image_path = new_path
    return _after_portrait_change(db, npc, view, role, current_user_id, before)


def delete_npc_image_endpoint(db: Session, npc_id: int, current_user_id: int) -> dict:
    npc, view, role = _portrait_writer(db, npc_id, current_user_id)
    before = snapshot(npc)
    if npc.image_path:
        delete_upload(npc.image_path)
        npc.image_path = None
    return _after_portrait_change(db, npc, view, role, current_user_id, before)


# ── Theme music upload ───────────────────────────────────────────────────────

async def upload_npc_music(db: Session, npc_id: int, file: UploadFile, current_user_id: int) -> dict:
    npc = _get_npc_or_404(db, npc_id)
    require_world_gm(db, npc.world_id, current_user_id)

    delete_owned_upload(npc.theme_music_url, MUSIC, "npcs", npc.world_id, npc_id)

    npc.theme_music_url = await save_upload(file, MUSIC, "npcs", npc.world_id, npc_id)
    db.commit()
    db.refresh(npc)
    return _gm_view(db, npc, current_user_id)


def delete_npc_music_endpoint(db: Session, npc_id: int, current_user_id: int) -> dict:
    npc = _get_npc_or_404(db, npc_id)
    require_world_gm(db, npc.world_id, current_user_id)

    if npc.theme_music_url:
        delete_owned_upload(npc.theme_music_url, MUSIC, "npcs", npc.world_id, npc_id)
        npc.theme_music_url = None
        db.commit()
        db.refresh(npc)

    return _gm_view(db, npc, current_user_id)


# ── NPC Relationships ──────────────────────────────────────────────────────────

def _readable_npc_view(db: Session, npc: NPC, user_id: int) -> ContentView:
    """A player may not reach a hidden NPC through any endpoint — same rule (and 403) as the NPC detail."""
    role = require_world_access(db, npc.world_id, user_id)
    view = content_view(db, user_id, npc.world_id, "npc", role)
    view.require(npc.id)
    return view


def get_npc_relationships(db: Session, npc_id: int, current_user_id: int) -> List[NPCRelationshipResponse]:
    npc = _get_npc_or_404(db, npc_id)
    view = _readable_npc_view(db, npc, current_user_id)
    rels = db.query(NPCRelationship).filter(NPCRelationship.npc_a_id == npc_id).all()
    # The other side of the relationship is named in the response, so a hidden one would leak.
    return [_build_relationship_response(r, db) for r in rels if view.can_see(r.npc_b_id)]


def add_npc_relationship(db: Session, npc_id: int, data: NPCRelationshipCreate,
                         current_user_id: int) -> NPCRelationshipResponse:
    npc = _get_npc_or_404(db, npc_id)
    require_world_gm(db, npc.world_id, current_user_id)

    npc_b = _get_npc_or_404(db, data.npc_b_id)
    if npc_b.world_id != npc.world_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Both NPCs must belong to the same world")
    if data.npc_b_id == npc_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="An NPC cannot have a relationship with itself")

    rel = NPCRelationship(npc_a_id=npc_id, npc_b_id=data.npc_b_id,
                          relationship_type=data.relationship_type, description=data.description)
    db.add(rel)
    try:
        db.commit()
        db.refresh(rel)
        return _build_relationship_response(rel, db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="This relationship already exists")


def delete_npc_relationship(db: Session, npc_id: int, rel_id: int, current_user_id: int) -> dict:
    npc = _get_npc_or_404(db, npc_id)
    require_world_gm(db, npc.world_id, current_user_id)
    rel = db.query(NPCRelationship).filter(
        NPCRelationship.id == rel_id,
        NPCRelationship.npc_a_id == npc_id,
    ).first()
    if not rel:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Relationship {rel_id} not found")
    db.delete(rel)
    db.commit()
    return {"message": "Relationship deleted"}


# ── NPC–Player Relationships ───────────────────────────────────────────────────

def get_npc_player_relationships(db: Session, npc_id: int,
                                  current_user_id: int) -> List[NPCPlayerRelationshipResponse]:
    npc = _get_npc_or_404(db, npc_id)
    _readable_npc_view(db, npc, current_user_id)
    rels = db.query(NPCPlayerRelationship).filter(NPCPlayerRelationship.npc_id == npc_id).all()
    return [_build_player_rel_response(r, db) for r in rels]


def add_npc_player_relationship(db: Session, npc_id: int, data: NPCPlayerRelationshipCreate,
                                 current_user_id: int) -> NPCPlayerRelationshipResponse:
    npc = _get_npc_or_404(db, npc_id)
    require_world_gm(db, npc.world_id, current_user_id)

    if world_role(db, npc.world_id, data.user_id) != 'player':
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="That user is not a player in this world")

    rel = NPCPlayerRelationship(
        npc_id=npc_id,
        user_id=data.user_id,
        relationship_type=data.relationship_type,
        description=data.description,
    )
    db.add(rel)
    try:
        db.commit()
        db.refresh(rel)
        return _build_player_rel_response(rel, db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="A relationship between this NPC and player already exists")


def delete_npc_player_relationship(db: Session, npc_id: int, rel_id: int,
                                    current_user_id: int) -> dict:
    npc = _get_npc_or_404(db, npc_id)
    require_world_gm(db, npc.world_id, current_user_id)
    rel = db.query(NPCPlayerRelationship).filter(
        NPCPlayerRelationship.id == rel_id,
        NPCPlayerRelationship.npc_id == npc_id,
    ).first()
    if not rel:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Player relationship {rel_id} not found")
    db.delete(rel)
    db.commit()
    return {"message": "Player relationship deleted"}
