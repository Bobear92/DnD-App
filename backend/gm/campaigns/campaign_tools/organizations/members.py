"""Who belongs to an organization (docs/systems/organizations.md › Members). Only the GM manages members; the one
membership a player makes is their own character's, in the organization they found (gm/worlds/anchors.py).

`_visible_rows` is the ONE place that decides which memberships a reader gets, whichever end they ask from. A player
gets one only when all of these hold:
  - they can see the organization AND its "members" section is shared with them;
  - they can see the person (shared with them, or it is their own character);
  - it is not secret, unless the person is their own character.
What is left out is left out silently: no count, no "and others", no refusal that names it.
"""
from typing import Iterable, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

# A module, not names: visibility.py imports this package's models. The NPC and Character models come from its registry
# for the same reason.
from gm.worlds import visibility as vis
from gm.worlds.access import require_world_access, require_world_gm

from .models import Organization, OrganizationMember
from .schemas import MemberCreate, MemberUpdate

# person type → its column on the membership
PERSON_COLUMNS = {"npc": OrganizationMember.npc_id, "character": OrganizationMember.character_id}


def _not_found(what: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{what} not found in this world")


def _person_of(member: OrganizationMember) -> Tuple[str, int]:
    return ("npc", member.npc_id) if member.npc_id is not None else ("character", member.character_id)


def _people(db: Session, person_type: str, ids: Iterable[int]) -> dict:
    model = vis.get_type(person_type).model
    ids = set(ids)
    return {p.id: p for p in db.query(model).filter(model.id.in_(ids))} if ids else {}


def _visible_rows(db: Session, world_id: int, user_id: int, role: str,
                  rows: List[Tuple[OrganizationMember, Organization]]) -> List[dict]:
    """The memberships this reader may see, serialized for them (see the module docstring)."""
    org_view = vis.content_view(db, user_id, world_id, "organization", role)
    people = {t: _people(db, t, [i for m, _ in rows for pt, i in [_person_of(m)] if pt == t]) for t in PERSON_COLUMNS}
    views = {t: vis.content_view(db, user_id, world_id, t, role) for t in PERSON_COLUMNS}
    out = []
    for member, org in rows:
        person_type, person_id = _person_of(member)
        person, view = people[person_type][person_id], views[person_type]
        if not org_view.is_gm:
            own = person_type == "character" and person.user_id == user_id
            if ("members" not in org_view.sections(org.id) or not (own or view.can_see(person_id))
                    or (member.is_secret and not own)):
                continue
        org_seen = org_view.redact({"org_type": org.org_type, "image_path": org.image_path}, org.id)
        person_seen = view.redact({"image_path": person.image_path}, person_id)
        out.append({
            "id": member.id, "role": member.role, "is_secret": member.is_secret,
            "gm_note": member.gm_note if org_view.is_gm else None,
            "organization": {"id": org.id, "name": org.name, "org_type": org_seen["org_type"],
                             "image_path": org_seen["image_path"]},
            "person": {"type": person_type, "id": person_id, "name": person.name,
                       "image_path": person_seen["image_path"], "campaign_id": getattr(person, "campaign_id", None)},
        })
    return out


def _listed(db: Session, organization_id: int) -> List[OrganizationMember]:
    """An organization's members in the GM's order. A moved character is listed once, as its current version: the older
    version a move leaves behind keeps its membership on its own sheet only."""
    character = vis.get_type("character").model
    return (db.query(OrganizationMember)
            .outerjoin(character, character.id == OrganizationMember.character_id)
            .filter(OrganizationMember.organization_id == organization_id, character.superseded_by_id.is_(None))
            .order_by(OrganizationMember.position, OrganizationMember.id).all())


def _organization(db: Session, world_id: int, organization_id: int) -> Organization:
    org = db.query(Organization).filter(
        Organization.id == organization_id, Organization.world_id == world_id).first()
    if org is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    return org


def _member(db: Session, world_id: int, organization_id: int, member_id: int) -> Tuple[OrganizationMember, Organization]:
    org = _organization(db, world_id, organization_id)
    member = db.query(OrganizationMember).filter(
        OrganizationMember.id == member_id, OrganizationMember.organization_id == org.id).first()
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    return member, org


# ── Reading, from either end ──────────────────────────────────────────────────

def list_members(db: Session, world_id: int, organization_id: int, user_id: int) -> List[dict]:
    role = require_world_access(db, world_id, user_id)
    org = _organization(db, world_id, organization_id)
    vis.content_view(db, user_id, world_id, "organization", role).require(org.id)
    return _visible_rows(db, world_id, user_id, role, [(m, org) for m in _listed(db, org.id)])


def list_memberships(db: Session, world_id: int, person_type: str, person_id: int, user_id: int) -> List[dict]:
    """The organizations a person belongs to, by name. 403 when the reader cannot see the person."""
    role = require_world_access(db, world_id, user_id)
    spec = vis.get_type(person_type)
    if spec.world_of(db, person_id) != world_id:
        raise _not_found(spec.label)
    own = person_type == "character" and _people(db, person_type, [person_id])[person_id].user_id == user_id
    if not own:
        vis.content_view(db, user_id, world_id, person_type, role).require(person_id)
    rows = (db.query(OrganizationMember, Organization)
            .join(Organization, Organization.id == OrganizationMember.organization_id)
            .filter(PERSON_COLUMNS[person_type] == person_id, Organization.world_id == world_id)
            .order_by(Organization.name, Organization.id).all())
    return _visible_rows(db, world_id, user_id, role, [(m, o) for m, o in rows])


# ── Managing: the GM only, checked before anything is looked up ───────────────

def add_member(db: Session, world_id: int, organization_id: int, data: MemberCreate, user_id: int) -> dict:
    require_world_gm(db, world_id, user_id)
    org = _organization(db, world_id, organization_id)
    spec = vis.get_type(data.person_type)
    if spec.world_of(db, data.person_id) != world_id:
        raise _not_found(spec.label)
    person = _people(db, data.person_type, [data.person_id])[data.person_id]
    if getattr(person, "superseded_by_id", None) is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"This is an older version of {person.name}: add the newer one")
    last: Optional[int] = db.query(func.max(OrganizationMember.position)).filter(
        OrganizationMember.organization_id == org.id).scalar()
    member = OrganizationMember(
        organization_id=org.id, created_by_user_id=user_id, role=data.role, is_secret=data.is_secret, gm_note=data.gm_note,
        position=0 if last is None else last + 1, **{PERSON_COLUMNS[data.person_type].key: data.person_id})
    db.add(member)
    name, org_name = person.name, org.name
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"{name} is already in {org_name}")
    return _visible_rows(db, world_id, user_id, "gm", [(member, org)])[0]


def update_member(db: Session, world_id: int, organization_id: int, member_id: int, data: MemberUpdate,
                  user_id: int) -> dict:
    require_world_gm(db, world_id, user_id)
    member, org = _member(db, world_id, organization_id, member_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(member, field, value)
    db.commit()
    return _visible_rows(db, world_id, user_id, "gm", [(member, org)])[0]


def remove_member(db: Session, world_id: int, organization_id: int, member_id: int, user_id: int) -> dict:
    require_world_gm(db, world_id, user_id)
    member, _ = _member(db, world_id, organization_id, member_id)
    db.delete(member)
    db.commit()
    return {"message": "Member removed"}


def reorder_members(db: Session, world_id: int, organization_id: int, member_ids: List[int], user_id: int) -> List[dict]:
    """The whole list in its new order, so two open tabs cannot half-apply each other's: 409 when it is out of date."""
    require_world_gm(db, world_id, user_id)
    org = _organization(db, world_id, organization_id)
    listed = {m.id: m for m in _listed(db, org.id)}
    if sorted(member_ids) != sorted(listed):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="The members have changed: reload the page and try again")
    for position, member_id in enumerate(member_ids):
        listed[member_id].position = position
    db.commit()
    return list_members(db, world_id, org.id, user_id)


def copy_memberships(db: Session, character_id: int, copy_id: int) -> None:
    """A character moved to another campaign is a copy (players/characters move_character): it belongs to the same
    organizations, secret ones still secret. Added to the session; the caller commits."""
    kept = [c.name for c in OrganizationMember.__table__.columns
            if c.name not in ("id", "character_id", "created_at", "updated_at")]
    for member in db.query(OrganizationMember).filter(OrganizationMember.character_id == character_id).all():
        db.add(OrganizationMember(character_id=copy_id, **{c: getattr(member, c) for c in kept}))
