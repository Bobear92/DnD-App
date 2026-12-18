"""Organizations: world content (docs/systems/organizations.md). Roles come from gm/worlds/access.py, what a player sees
and may change from gm/worlds/visibility.py, history from gm/worlds/revisions.py."""
from typing import List, Optional, Tuple

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

# Modules, not names: visibility.py imports this package's models, so names may not exist yet at import time.
from gm.worlds import revisions, visibility as vis
from gm.worlds.access import require_world_access, require_world_gm
from shared.file_storage import ORGANIZATION_IMAGE, delete_upload, delete_upload_folder, save_upload

from .models import Organization, OrganizationLocation, OrganizationMember, OrganizationTimelineEvent
from .schemas import OrganizationCreate, OrganizationUpdate

CONTENT_TYPE = "organization"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _load(db: Session, world_id: int, organization_id: int, user_id: int) -> Tuple[Organization, "vis.ContentView"]:
    """The organization and this reader's view of it: 403 outside the world or when it is not shared with them, 404
    when it is not in this world."""
    role = require_world_access(db, world_id, user_id)
    view = vis.content_view(db, user_id, world_id, CONTENT_TYPE, role)
    org = db.query(Organization).filter(
        Organization.id == organization_id, Organization.world_id == world_id).first()
    if org is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    view.require(org.id)
    return org, view


def player_delete_refusal(db: Session, org: Organization, user_id: int) -> Optional[str]:
    """Why this player may not delete the organization, or None. Only its creator, and only until someone else has
    changed it: saved it, or added a member, a place or an event. The reason never says which (a member can be secret)."""
    if org.created_by_user_id != user_id:
        return "Only the GM or the player who made this organization can delete it"
    added_by_others = any(
        db.query(m.id).filter(m.organization_id == org.id, m.created_by_user_id.is_distinct_from(user_id)).first()
        for m in (OrganizationMember, OrganizationLocation, OrganizationTimelineEvent))
    if added_by_others or revisions.edited_by_others(db, CONTENT_TYPE, org.id, user_id):
        return "Someone else has changed this organization since you made it; ask the GM to delete it"
    return None


def _serialize(org: Organization, view: "vis.ContentView", shared: set) -> dict:
    data = view.redact({c.name: getattr(org, c.name) for c in Organization.__table__.columns}, org.id)
    data["is_shared"] = (org.id in shared) if view.is_gm else None
    data["can_edit"] = view.can_edit(org.id)
    data["can_delete"] = view.is_gm or player_delete_refusal(view.db, org, view.user_id) is None
    data["editable_fields"] = None if view.is_gm else sorted(view.editable_fields(org.id))
    return data


def _serialize_one(db: Session, org: Organization, view: "vis.ContentView") -> dict:
    return _serialize(org, view, vis.shared_ids(db, org.world_id, CONTENT_TYPE, [org.id]) if view.is_gm else set())


def _save(db: Session, org: Organization, view: "vis.ContentView", before: dict) -> dict:
    revisions.record_revision(db, CONTENT_TYPE, org, view.user_id, before)
    db.commit()
    db.refresh(org)
    return _serialize_one(db, org, view)


# ── CRUD ──────────────────────────────────────────────────────────────────────

def list_organizations(db: Session, world_id: int, user_id: int) -> List[dict]:
    role = require_world_access(db, world_id, user_id)
    view = vis.content_view(db, user_id, world_id, CONTENT_TYPE, role)
    query = db.query(Organization).filter(Organization.world_id == world_id)
    ids = view.visible_ids()
    if ids is not None:
        query = query.filter(Organization.id.in_(ids))
    shared = vis.shared_ids(db, world_id, CONTENT_TYPE) if view.is_gm else set()
    return [_serialize(org, view, shared) for org in query.order_by(Organization.name, Organization.id).all()]


def get_organization(db: Session, world_id: int, organization_id: int, user_id: int) -> dict:
    org, view = _load(db, world_id, organization_id, user_id)
    return _serialize_one(db, org, view)


def create_organization(db: Session, world_id: int, data: OrganizationCreate, user_id: int) -> dict:
    """GM only. It starts shared with no one."""
    require_world_gm(db, world_id, user_id)
    org = Organization(world_id=world_id, **data.model_dump())
    db.add(org)
    db.flush()
    revisions.record_revision(db, CONTENT_TYPE, org, user_id)
    db.commit()
    db.refresh(org)
    return _serialize_one(db, org, vis.content_view(db, user_id, world_id, CONTENT_TYPE, "gm"))


def update_organization(db: Session, world_id: int, organization_id: int, data: OrganizationUpdate,
                        user_id: int) -> dict:
    """The GM, or a player with edit rights: they change only the name and the fields of the sections they can see."""
    org, view = _load(db, world_id, organization_id, user_id)
    seen = None if view.is_gm else _serialize_one(db, org, view)
    changes = vis.require_editable(view, org.id, data.model_dump(exclude_unset=True), seen)
    before = revisions.snapshot(org)
    for field, value in changes.items():
        setattr(org, field, value)
    return _save(db, org, view, before)


def delete_organization(db: Session, world_id: int, organization_id: int, user_id: int) -> dict:
    """The GM, or its creator until someone else has changed it. Its history keeps the last text, readable by the GM."""
    org, view = _load(db, world_id, organization_id, user_id)
    refusal = None if view.is_gm else player_delete_refusal(db, org, user_id)
    if refusal:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=refusal)
    name = org.name
    vis.delete_grants(db, CONTENT_TYPE, org.id)
    db.delete(org)
    db.commit()
    delete_upload_folder(ORGANIZATION_IMAGE, world_id, organization_id)
    return {"message": f"Organization '{name}' deleted"}


# ── Emblem ────────────────────────────────────────────────────────────────────

async def upload_emblem(db: Session, world_id: int, organization_id: int, file: UploadFile, user_id: int) -> dict:
    """The GM, or a player with edit rights who sees its Details."""
    org, view = _load(db, world_id, organization_id, user_id)
    vis.require_upload(view, org.id, "image_path")
    before = revisions.snapshot(org)
    new_path = await save_upload(file, ORGANIZATION_IMAGE, world_id, org.id)
    if org.image_path:
        delete_upload(org.image_path)
    org.image_path = new_path
    return _save(db, org, view, before)


def delete_emblem(db: Session, world_id: int, organization_id: int, user_id: int) -> dict:
    org, view = _load(db, world_id, organization_id, user_id)
    vis.require_upload(view, org.id, "image_path")
    before = revisions.snapshot(org)
    if org.image_path:
        delete_upload(org.image_path)
        org.image_path = None
    return _save(db, org, view, before)
