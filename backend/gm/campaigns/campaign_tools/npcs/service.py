from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, UploadFile, status
from typing import List, Optional

from .models import NPC, NPCPlayerRelationship
from .schemas import (
    NPCCreate, NPCUpdate,
    NPCPlayerRelationshipCreate, NPCPlayerRelationshipResponse,
)
from shared.file_storage import save_upload, delete_upload, delete_owned_upload, delete_upload_folder, NPC_IMAGE, MUSIC
from gm.worlds.models import World
from gm.worlds.access import require_world_access, require_world_gm, world_of_campaign, world_role
from gm.worlds import revisions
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
    # The full check (nobody else has edited it) needs a query: the detail and update responses refine it
    # (_serialize_one); a list never shows it.
    data["can_delete"] = view.is_gm or (npc.created_by_user_id == view.user_id and view.can_see(npc.id))
    return data


def _serialize_one(db: Session, npc: NPC, view: ContentView, location_view: ContentView = None) -> dict:
    data = _serialize(npc, view, shared_ids(db, npc.world_id, "npc", [npc.id]) if view.is_gm else set(),
                      location_view)
    if not view.is_gm and data["can_delete"]:
        data["can_delete"] = player_delete_refusal(db, npc, view.user_id) is None
    return data


def player_delete_refusal(db: Session, npc: NPC, user_id: int) -> Optional[str]:
    """Why this player may not delete the NPC, or None: only its creator, and only until someone else — the GM or
    another player — has changed it (Robert, 2026-12-11; the same rule as a location or an event)."""
    if npc.created_by_user_id != user_id:
        return "Only the GM or the player who made this NPC can delete it"
    if revisions.edited_by_others(db, "npc", npc.id, user_id):
        return "Someone else has changed this NPC since you made it; ask the GM to delete it"
    return None


def quick_create_values(values: dict) -> dict:
    """The quick-create hook for gm/worlds/anchors.py: an NPC is made from its name alone; its race (required by the
    table) is filled in on its page."""
    return {**values, "race": ""}


def link_summary(db: Session, npc: NPC, user_id: int, role: str) -> Optional[str]:
    """Race · occupation, as this reader may see them (unshared sections blanked), for a starting point's list."""
    view = content_view(db, user_id, npc.world_id, "npc", role)
    shown = view.redact({"race": npc.race, "occupation": npc.occupation}, npc.id)
    return " · ".join(v for v in (shown["race"], shown["occupation"]) if v) or None


def _gm_view(db: Session, npc: NPC, user_id: int) -> dict:
    """After a GM write: the full NPC."""
    return _serialize_one(db, npc, content_view(db, user_id, npc.world_id, "npc", role="gm"))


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
    """The GM, or the player who made it while nobody else has changed it (a real delete: its history keeps the last
    text, readable by the GM)."""
    npc = _get_npc_or_404(db, npc_id)
    role = require_world_access(db, npc.world_id, current_user_id)
    if role != "gm":
        content_view(db, current_user_id, npc.world_id, "npc", role).require(npc.id)
        refusal = player_delete_refusal(db, npc, current_user_id)
        if refusal:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=refusal)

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


# ── NPC–Player Relationships ───────────────────────────────────────────────────
# (NPC-to-NPC relationships are made, linked and removed from NPC a through gm/worlds/anchors.py.)

def _readable_npc_view(db: Session, npc: NPC, user_id: int) -> ContentView:
    """A player may not reach a hidden NPC through any endpoint — same rule (and 403) as the NPC detail."""
    role = require_world_access(db, npc.world_id, user_id)
    view = content_view(db, user_id, npc.world_id, "npc", role)
    view.require(npc.id)
    return view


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
