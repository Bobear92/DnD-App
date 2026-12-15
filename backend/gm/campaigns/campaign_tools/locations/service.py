from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, UploadFile, status
from typing import Callable, List, Optional

from .models import Location, LocationNPC, LocationRelationship, LocationMap, MapPin, LocationLink
from .schemas import (
    LocationCreate, LocationUpdate, LocationListItem,
    LocationNPCAdd, LocationNPCResponse,
    LocationRelationshipCreate,
    MapPinCreate, MapPinUpdate,
    LocationLinkCreate,
)
from shared.file_storage import save_upload, delete_upload, MAP_IMAGE
from gm.worlds.access import require_world_access, require_world_gm
from gm.campaigns.campaign_tools.npcs.models import NPC
from gm.campaigns.models import Campaign
from gm.worlds import visibility as vis  # a module import: visibility imports this package's models
from gm.worlds import revisions  # a module import, like vis (revisions imports visibility)
from .links import require_linkable  # also registers the delete listeners that take links along with their target


# ── Helpers ───────────────────────────────────────────────────────────────────

# Locations belong to a world; the URL's campaign is resolved to it (world_of_campaign) and access is decided in
# gm/worlds/access.py.

def _require_gm(db: Session, world_id: int, user_id: int) -> None:
    require_world_gm(db, world_id, user_id)


def _require_member(db: Session, world_id: int, user_id: int) -> str:
    """The caller's role in the world ('gm' | 'player'); 403 when they have none."""
    return require_world_access(db, world_id, user_id)


def _get_location_or_404(db: Session, location_id: int) -> Location:
    loc = db.query(Location).filter(Location.id == location_id).first()
    if not loc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")
    return loc


def _get_map_or_404(db: Session, map_id: int) -> LocationMap:
    m = db.query(LocationMap).filter(LocationMap.id == map_id).first()
    if not m:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Map {map_id} not found")
    return m


def _get_world_location(db: Session, world_id: int, location_id: int) -> Location:
    """The location, but only if it belongs to the world of the campaign in the URL.

    Every nested endpoint (maps, pins, NPC links, relationships, links) must call this first. The access check is
    against the URL's world, so without it a GM of world B could address world A's children by id (security review,
    deploy T10).
    """
    loc = _get_location_or_404(db, location_id)
    if loc.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")
    return loc


def _get_world_map(db: Session, world_id: int, location_id: int, map_id: int) -> LocationMap:
    _get_world_location(db, world_id, location_id)
    m = _get_map_or_404(db, map_id)
    if m.location_id != location_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Map {map_id} not found")
    return m


def _view(db: Session, world_id: int, user_id: int, content_type: str, role: str) -> "vis.ContentView":
    """What this member may see of locations / maps / pins (gm/worlds/visibility.py — the ONE place it is decided)."""
    return vis.content_view(db, user_id, world_id, content_type, role)


def _get_readable_location(db: Session, role: str, world_id: int, location_id: int, user_id: int) -> Location:
    """The location, if this member may read it and its children (maps, pins, NPCs, relationships).

    A player is refused a hidden location's children exactly as they are refused the location itself — listing them
    by id used to work (security follow-up, post-deploy T2).
    """
    loc = _get_world_location(db, world_id, location_id)
    _view(db, world_id, user_id, "location", role).require(location_id)
    return loc


def _get_readable_map(db: Session, role: str, world_id: int, location_id: int, map_id: int,
                      user_id: int) -> LocationMap:
    """The map, if this member may see it: a map shows only while its location is visible too."""
    _get_readable_location(db, role, world_id, location_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    _view(db, world_id, user_id, "map", role).require(map_id)
    return m


def _columns(row) -> dict:
    return {c.name: getattr(row, c.name) for c in row.__table__.columns}


def _location_out(loc: Location, view, can_see_location: Callable[[int], bool], shared: set) -> dict:
    """A location through its visibility: unshared sections blanked for a player, a hidden parent never named, and
    the GM's shared / not-shared marker."""
    data = view.redact(_columns(loc), loc.id)
    if data.get("parent_location_id") is not None and not can_see_location(data["parent_location_id"]):
        data["parent_location_id"] = None
    data["is_shared"] = (loc.id in shared) if view.is_gm else None
    # Player editing (docs/tickets/player-legend-editing.md): whether this reader may edit it and — for a player —
    # exactly which fields (derived from the registry; update_location enforces the same set). Its creator or the GM
    # may delete it.
    data["can_edit"] = view.can_edit(loc.id)
    data["editable_fields"] = None if view.is_gm else sorted(view.editable_fields(loc.id))
    # The full check (nobody else has edited it) needs queries: the detail and update responses refine it
    # (_with_delete_right); a list never shows it.
    data["can_delete"] = view.is_gm or (loc.created_by_user_id == view.user_id and view.can_see(loc.id))
    return data


def player_delete_refusal(db: Session, loc: Location, user_id: int) -> Optional[str]:
    """Why this player may not delete the location, or None. Only its creator, and only until someone else — the GM
    or another player — has changed it (Robert, 2026-12-11): a save by anyone else, or a map (only the GM adds maps)."""
    if loc.created_by_user_id != user_id:
        return "Only the GM or the player who made this location can delete it"
    if revisions.edited_by_others(db, "location", loc.id, user_id) or db.query(LocationMap.id).filter(
            LocationMap.location_id == loc.id).first():
        return "Someone else has changed this location since you made it; ask the GM to delete it"
    return None


def _with_delete_right(db: Session, loc: Location, view, data: dict) -> dict:
    if not view.is_gm and data["can_delete"]:
        data["can_delete"] = player_delete_refusal(db, loc, view.user_id) is None
    return data


def _map_out(m: LocationMap, view, shared: set) -> dict:
    data = view.redact(_columns(m), m.id)
    data["is_shared"] = (m.id in shared) if view.is_gm else None
    return data


def _pin_out(pin: MapPin, view, can_see_location: Callable[[int], bool], shared: set) -> dict:
    """A pin through its visibility: the description is a section, and a linked location the player cannot see is
    never named."""
    data = view.redact(_columns(pin), pin.id)
    if data.get("linked_location_id") is not None and not can_see_location(data["linked_location_id"]):
        data["linked_location_id"] = None
    data["is_shared"] = (pin.id in shared) if view.is_gm else None
    return data


def _gm_location_out(db: Session, world_id: int, user_id: int, loc: Location) -> dict:
    view = _view(db, world_id, user_id, "location", "gm")
    return _location_out(loc, view, lambda _id: True, vis.shared_ids(db, world_id, "location", [loc.id]))


def _gm_pin_out(db: Session, world_id: int, user_id: int, pin: MapPin) -> dict:
    view = _view(db, world_id, user_id, "pin", "gm")
    return _pin_out(pin, view, lambda _id: True, vis.shared_ids(db, world_id, "pin", [pin.id]))


def _check_linked_location(db: Session, world_id: int, linked_location_id: int | None) -> None:
    """A pin may only link to a location in the same world (it can re-parent the linked location)."""
    if linked_location_id is None:
        return
    linked = db.query(Location).filter(Location.id == linked_location_id).first()
    if not linked or linked.world_id != world_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The linked location must belong to this world",
        )


def _location_npc_response(npc: NPC, view, shared: set, *, link_id, description, source) -> LocationNPCResponse:
    """An NPC card on a location, through the NPC's visibility (unshared sections blanked for a player)."""
    data = view.redact({
        "race": npc.race, "occupation": npc.occupation, "summary": npc.summary, "image_path": npc.image_path,
    }, npc.id)
    return LocationNPCResponse(
        id=link_id,
        npc_id=npc.id,
        name=npc.name,
        race=data["race"],
        occupation=data["occupation"],
        summary=data["summary"],
        description=description,
        image_path=data["image_path"],
        is_shared=(npc.id in shared) if view.is_gm else None,
        source=source,
    )


# ── Locations ─────────────────────────────────────────────────────────────────

def create_location(db: Session, world_id: int, data: LocationCreate, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    share_with = data.share_with_campaign_id
    if share_with is not None and not db.query(Campaign.id).filter(
            Campaign.id == share_with, Campaign.world_id == world_id).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That campaign is not in this world")
    loc = Location(world_id=world_id, **data.model_dump(exclude={"share_with_campaign_id"}))
    db.add(loc)
    db.flush()
    if share_with is not None:
        # Created from a session's link card with "visible to players" ticked: shared, all of it, with that campaign.
        vis.grant_everything(db, world_id, "location", loc.id, "campaign", share_with)
    revisions.record_revision(db, "location", loc, user_id)  # every save of world content is history (gm/worlds/revisions.py)
    db.commit()
    db.refresh(loc)
    return _gm_location_out(db, world_id, user_id, loc)


def get_locations(db: Session, world_id: int, user_id: int) -> List[LocationListItem]:
    role = _require_member(db, world_id, user_id)
    view = _view(db, world_id, user_id, "location", role)
    query = db.query(Location).filter(Location.world_id == world_id)
    visible = view.visible_ids()
    if visible is not None:
        query = query.filter(Location.id.in_(visible))
    locations = query.order_by(Location.name).all()
    can_see = view.can_see

    # Children placed by a pin on a parent's map. A player counts only pins they can see, on maps they can see,
    # pointing at locations they can see — otherwise the tree would say where a hidden pin points.
    location_ids = [l.id for l in locations]
    pin_children: dict[int, list[int]] = {}
    if location_ids:
        rows = (
            db.query(LocationMap.location_id, LocationMap.id, MapPin.id, MapPin.linked_location_id)
            .join(MapPin, MapPin.map_id == LocationMap.id)
            .filter(
                LocationMap.location_id.in_(location_ids),
                MapPin.linked_location_id.isnot(None),
            )
            .all()
        )
        map_view = pin_view = None
        if not view.is_gm:
            map_view = _view(db, world_id, user_id, "map", role)
            pin_view = _view(db, world_id, user_id, "pin", role)
        for parent_id, map_id, pin_id, child_id in rows:
            if map_view is not None and not (map_view.can_see(map_id) and pin_view.can_see(pin_id)
                                             and can_see(child_id)):
                continue
            pin_children.setdefault(parent_id, [])
            if child_id not in pin_children[parent_id]:
                pin_children[parent_id].append(child_id)

    # Placement is read from the REAL hierarchy, before any redaction: a player's town whose parent is hidden is
    # placed (it starts their tree); a location nobody has placed yet is not. ONE answer for GM and player (T6).
    pinned_anywhere = {
        child_id for (child_id,) in
        db.query(MapPin.linked_location_id)
        .join(LocationMap, MapPin.map_id == LocationMap.id)
        .join(Location, LocationMap.location_id == Location.id)
        .filter(Location.world_id == world_id, MapPin.linked_location_id.isnot(None))
        .distinct()
    }

    def is_unplaced(loc: Location) -> bool:
        return (loc.parent_location_id is None and not loc.is_top_level and not loc.is_unknown
                and loc.id not in pinned_anywhere)

    shared = vis.shared_ids(db, world_id, "location") if view.is_gm else set()
    return [
        LocationListItem(**_location_out(loc, view, can_see, shared), pin_child_ids=pin_children.get(loc.id, []),
                         is_unplaced=is_unplaced(loc))
        for loc in locations
    ]


def get_location_by_id(db: Session, world_id: int, location_id: int, user_id: int) -> dict:
    role = _require_member(db, world_id, user_id)
    loc = _get_readable_location(db, role, world_id, location_id, user_id)
    view = _view(db, world_id, user_id, "location", role)
    shared = vis.shared_ids(db, world_id, "location", [loc.id]) if view.is_gm else set()
    return _with_delete_right(db, loc, view, _location_out(loc, view, view.can_see, shared))


def update_location(db: Session, world_id: int, location_id: int, data: LocationUpdate, user_id: int) -> dict:
    """The GM, or a player the GM gave edit rights to (one they made from their character or legend gets them): they
    change only the name and the fields of the sections they can see (visibility.require_editable) — never its place in
    the tree. Every save is a revision."""
    role = _require_member(db, world_id, user_id)
    loc = _get_world_location(db, world_id, location_id)
    view = _view(db, world_id, user_id, "location", role)
    seen = None if view.is_gm else _location_out(loc, view, view.can_see, set())
    fields = vis.require_editable(view, location_id, data.model_dump(exclude_unset=True), seen)

    if fields.get("is_top_level"):
        # Enforce single top-level per world
        db.query(Location).filter(
            Location.world_id == world_id,
            Location.id != location_id,
            Location.is_top_level == True,
        ).update({"is_top_level": False}, synchronize_session=False)
        # Top-level has no parent and is not unknown
        fields["parent_location_id"] = None
        fields["is_unknown"] = False

    if fields.get("is_unknown"):
        # Unknown locations have no parent and are not top-level
        fields["parent_location_id"] = None
        fields["is_top_level"] = False

    if "parent_location_id" in fields and fields["parent_location_id"] is not None:
        # Giving a location a parent clears top-level status
        fields["is_top_level"] = False
        # Validate parent belongs to same world
        parent = db.query(Location).filter(
            Location.id == fields["parent_location_id"],
            Location.world_id == world_id,
        ).first()
        if not parent:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Parent location not found in this world",
            )
        if fields["parent_location_id"] == location_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A location cannot be its own parent",
            )

    before = revisions.snapshot(loc)
    for field, value in fields.items():
        setattr(loc, field, value)
    revisions.record_revision(db, "location", loc, user_id, before)
    db.commit()
    db.refresh(loc)
    if view.is_gm:
        return _gm_location_out(db, world_id, user_id, loc)
    return _with_delete_right(db, loc, view, _location_out(loc, view, view.can_see, set()))


def delete_location(db: Session, world_id: int, location_id: int, user_id: int) -> dict:
    """The GM, or the player who made it while nobody else has changed it (a real delete: its history keeps the last
    text, readable by the GM)."""
    role = _require_member(db, world_id, user_id)
    loc = _get_world_location(db, world_id, location_id)
    if role != "gm":
        _view(db, world_id, user_id, "location", role).require(location_id)
        refusal = player_delete_refusal(db, loc, user_id)
        if refusal:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=refusal)
    maps = db.query(LocationMap).filter(LocationMap.location_id == location_id).all()
    for m in maps:
        delete_upload(m.image_path)
    _delete_map_grants(db, [m.id for m in maps])
    vis.delete_grants(db, "location", location_id)
    db.delete(loc)
    db.commit()
    return {"message": f"Location '{loc.name}' deleted successfully"}


def _delete_map_grants(db: Session, map_ids: List[int]) -> None:
    """Grants have no FK to their content, so the maps' and their pins' grants go with them."""
    if not map_ids:
        return
    pin_ids = [pid for (pid,) in db.query(MapPin.id).filter(MapPin.map_id.in_(map_ids))]
    vis.delete_grants(db, "pin", pin_ids)
    vis.delete_grants(db, "map", map_ids)


# ── Location NPCs ─────────────────────────────────────────────────────────────

def get_location_npcs(db: Session, world_id: int, location_id: int, user_id: int) -> List[LocationNPCResponse]:
    role = _require_member(db, world_id, user_id)
    _get_readable_location(db, role, world_id, location_id, user_id)

    npc_view = vis.content_view(db, user_id, world_id, "npc", role)
    shared = vis.shared_ids(db, world_id, "npc") if npc_view.is_gm else set()

    # Manually linked NPCs (location_npcs junction)
    linked_rows = (
        db.query(LocationNPC, NPC)
        .join(NPC, LocationNPC.npc_id == NPC.id)
        .filter(LocationNPC.location_id == location_id)
        .all()
    )
    linked = [
        _location_npc_response(npc, npc_view, shared, link_id=ln.id, description=ln.description, source="linked")
        for ln, npc in linked_rows if npc_view.can_see(npc.id)
    ]
    linked_npc_ids = {r.npc_id for r in linked}

    # NPCs whose last known location is here (deduped against linked). Where an NPC was last seen is its
    # "whereabouts" section, so a player sees it here only when that section is shared too.
    last_seen_rows = db.query(NPC).filter(
        NPC.last_known_location_id == location_id,
        NPC.world_id == world_id,
        NPC.id.notin_(linked_npc_ids),
    ).all()
    last_seen = [
        _location_npc_response(npc, npc_view, shared, link_id=None, description=npc.last_seen_notes,
                               source="last_seen")
        for npc in last_seen_rows if "whereabouts" in npc_view.sections(npc.id)
    ]

    return linked + last_seen


def add_location_npc(db: Session, world_id: int, location_id: int, data: LocationNPCAdd, user_id: int) -> LocationNPCResponse:
    _require_gm(db, world_id, user_id)
    loc = _get_location_or_404(db, location_id)
    if loc.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")
    npc = db.query(NPC).filter(NPC.id == data.npc_id, NPC.world_id == world_id).first()
    if not npc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"NPC {data.npc_id} not found in this world")
    ln = LocationNPC(location_id=location_id, npc_id=data.npc_id, description=data.description)
    db.add(ln)
    try:
        db.commit()
        db.refresh(ln)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This NPC is already linked to this location")
    view = vis.content_view(db, user_id, world_id, "npc", role="gm")
    return _location_npc_response(npc, view, vis.shared_ids(db, world_id, "npc", [npc.id]),
                                  link_id=ln.id, description=ln.description, source="linked")


def remove_location_npc(db: Session, world_id: int, location_id: int, ln_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    _get_world_location(db, world_id, location_id)
    ln = db.query(LocationNPC).filter(
        LocationNPC.id == ln_id,
        LocationNPC.location_id == location_id,
    ).first()
    if not ln:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location NPC link {ln_id} not found")
    db.delete(ln)
    db.commit()
    return {"message": "NPC removed from location"}


# ── Relationships ─────────────────────────────────────────────────────────────

def add_relationship(
    db: Session, world_id: int, location_id: int, data: LocationRelationshipCreate, user_id: int
) -> LocationRelationship:
    _require_gm(db, world_id, user_id)
    loc_a = _get_location_or_404(db, location_id)
    loc_b = _get_location_or_404(db, data.location_b_id)
    if loc_a.world_id != world_id or loc_b.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Both locations must belong to this world")
    if location_id == data.location_b_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A location cannot be linked to itself")

    rel = LocationRelationship(
        world_id=world_id,
        location_a_id=location_id,
        location_b_id=data.location_b_id,
        label=data.label,
        direction=data.direction,
    )
    db.add(rel)
    try:
        db.commit()
        db.refresh(rel)
        return rel
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A relationship between these two locations already exists",
        )


def get_relationships(db: Session, world_id: int, location_id: int, user_id: int) -> List[LocationRelationship]:
    role = _require_member(db, world_id, user_id)
    _get_readable_location(db, role, world_id, location_id, user_id)
    rels = db.query(LocationRelationship).filter(
        (LocationRelationship.location_a_id == location_id) |
        (LocationRelationship.location_b_id == location_id)
    ).all()
    # Drop relationships whose other side is hidden — the id alone tells a player a hidden place exists.
    view = _view(db, world_id, user_id, "location", role)
    return [r for r in rels if view.can_see(r.location_b_id if r.location_a_id == location_id else r.location_a_id)]


def delete_relationship(db: Session, world_id: int, location_id: int, rel_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    _get_world_location(db, world_id, location_id)
    rel = db.query(LocationRelationship).filter(LocationRelationship.id == rel_id).first()
    if not rel or (rel.location_a_id != location_id and rel.location_b_id != location_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Relationship {rel_id} not found")
    db.delete(rel)
    db.commit()
    return {"message": "Relationship deleted successfully"}


# ── Maps ──────────────────────────────────────────────────────────────────────

async def upload_map(
    db: Session, world_id: int, location_id: int, name: str, file: UploadFile, user_id: int
) -> LocationMap:
    _require_gm(db, world_id, user_id)
    loc = _get_location_or_404(db, location_id)
    if loc.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")

    image_path = await save_upload(file, MAP_IMAGE, world_id, location_id)
    m = LocationMap(location_id=location_id, name=name, image_path=image_path)
    db.add(m)
    db.commit()
    db.refresh(m)
    return _map_out(m, _view(db, world_id, user_id, "map", "gm"), set())


def get_maps(db: Session, world_id: int, location_id: int, user_id: int) -> List[dict]:
    role = _require_member(db, world_id, user_id)
    _get_readable_location(db, role, world_id, location_id, user_id)
    view = _view(db, world_id, user_id, "map", role)
    query = db.query(LocationMap).filter(LocationMap.location_id == location_id)
    visible = view.visible_ids()
    if visible is not None:
        query = query.filter(LocationMap.id.in_(visible))
    maps = query.order_by(LocationMap.name).all()
    shared = vis.shared_ids(db, world_id, "map", [m.id for m in maps]) if view.is_gm else set()
    return [_map_out(m, view, shared) for m in maps]


def delete_map(db: Session, world_id: int, location_id: int, map_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    delete_upload(m.image_path)
    _delete_map_grants(db, [m.id])
    db.delete(m)
    db.commit()
    return {"message": f"Map '{m.name}' deleted successfully"}


# ── Pins ──────────────────────────────────────────────────────────────────────

def _maybe_set_pin_parent(db: Session, linked_location_id: int | None, parent_location_id: int) -> None:
    """If the linked location has no parent yet, set it to the map's parent location."""
    if not linked_location_id:
        return
    linked = db.query(Location).filter(Location.id == linked_location_id).first()
    if linked and linked.parent_location_id is None and not linked.is_top_level and not linked.is_unknown:
        linked.parent_location_id = parent_location_id
        db.commit()



def create_pin(db: Session, world_id: int, location_id: int, map_id: int, data: MapPinCreate, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    _check_linked_location(db, world_id, data.linked_location_id)
    pin = MapPin(map_id=map_id, **data.model_dump())
    db.add(pin)
    db.commit()
    db.refresh(pin)
    _maybe_set_pin_parent(db, pin.linked_location_id, location_id)
    return _gm_pin_out(db, world_id, user_id, pin)


def get_pins(db: Session, world_id: int, location_id: int, map_id: int, user_id: int) -> List[dict]:
    role = _require_member(db, world_id, user_id)
    _get_readable_map(db, role, world_id, location_id, map_id, user_id)
    view = _view(db, world_id, user_id, "pin", role)
    query = db.query(MapPin).filter(MapPin.map_id == map_id)
    visible = view.visible_ids()
    if visible is not None:
        query = query.filter(MapPin.id.in_(visible))
    pins = query.order_by(MapPin.id).all()
    location_view = _view(db, world_id, user_id, "location", role)
    shared = vis.shared_ids(db, world_id, "pin", [p.id for p in pins]) if view.is_gm else set()
    return [_pin_out(p, view, location_view.can_see, shared) for p in pins]


def update_pin(
    db: Session, world_id: int, location_id: int, map_id: int, pin_id: int, data: MapPinUpdate, user_id: int
) -> dict:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    pin = db.query(MapPin).filter(MapPin.id == pin_id, MapPin.map_id == map_id).first()
    if not pin:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Pin {pin_id} not found")
    fields = data.model_dump(exclude_unset=True)
    new_linked_id = fields.get('linked_location_id')
    _check_linked_location(db, world_id, new_linked_id)
    for field, value in fields.items():
        setattr(pin, field, value)
    db.commit()
    db.refresh(pin)
    if new_linked_id:
        _maybe_set_pin_parent(db, new_linked_id, location_id)
    return _gm_pin_out(db, world_id, user_id, pin)


def delete_pin(db: Session, world_id: int, location_id: int, map_id: int, pin_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    pin = db.query(MapPin).filter(MapPin.id == pin_id, MapPin.map_id == map_id).first()
    if not pin:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Pin {pin_id} not found")
    vis.delete_grants(db, "pin", pin_id)
    db.delete(pin)
    db.commit()
    return {"message": "Pin deleted successfully"}


# ── Links ─────────────────────────────────────────────────────────────────────

def create_link(
    db: Session, world_id: int, location_id: int, data: LocationLinkCreate, user_id: int
) -> LocationLink:
    _require_gm(db, world_id, user_id)
    loc = _get_location_or_404(db, location_id)
    if loc.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")
    require_linkable(db, world_id, data.content_type, data.content_id)
    link = LocationLink(location_id=location_id, **data.model_dump())
    db.add(link)
    db.commit()
    db.refresh(link)
    return link


def get_links(db: Session, world_id: int, location_id: int, user_id: int) -> List[LocationLink]:
    # GM-only: a link (to an NPC, loot table, creature...) has no visibility flag of its own and carries GM notes, so
    # showing it to players would leak hidden content. Give players a view later via a flag, not by loosening this.
    _require_gm(db, world_id, user_id)
    _get_world_location(db, world_id, location_id)
    return db.query(LocationLink).filter(LocationLink.location_id == location_id).all()


def delete_link(db: Session, world_id: int, location_id: int, link_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    _get_world_location(db, world_id, location_id)
    link = db.query(LocationLink).filter(
        LocationLink.id == link_id, LocationLink.location_id == location_id
    ).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Link {link_id} not found")
    db.delete(link)
    db.commit()
    return {"message": "Link deleted successfully"}
