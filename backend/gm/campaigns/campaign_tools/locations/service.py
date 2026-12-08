from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, UploadFile, status
from typing import List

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
from gm.worlds.visibility import content_view, shared_ids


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


def _get_readable_location(db: Session, role: str, world_id: int, location_id: int) -> Location:
    """The location, if this member may read it and its children (maps, pins, NPCs, relationships, links).

    A player is refused a hidden location's children exactly as they are refused the location itself — listing them
    by id used to work (security follow-up, post-deploy T2).
    """
    loc = _get_world_location(db, world_id, location_id)
    if role == "player" and not loc.is_visible_to_players:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This location is not visible to players")
    return loc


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

def create_location(db: Session, world_id: int, data: LocationCreate, user_id: int) -> Location:
    _require_gm(db, world_id, user_id)
    loc = Location(world_id=world_id, **data.model_dump())
    db.add(loc)
    db.commit()
    db.refresh(loc)
    return loc


def get_locations(db: Session, world_id: int, user_id: int) -> List[LocationListItem]:
    role = _require_member(db, world_id, user_id)
    query = db.query(Location).filter(Location.world_id == world_id)
    if role == "player":
        query = query.filter(Location.is_visible_to_players == True)
    locations = query.order_by(Location.name).all()

    location_ids = [l.id for l in locations]
    pin_children: dict[int, list[int]] = {}
    if location_ids:
        rows = (
            db.query(LocationMap.location_id, MapPin.linked_location_id)
            .join(MapPin, MapPin.map_id == LocationMap.id)
            .filter(
                LocationMap.location_id.in_(location_ids),
                MapPin.linked_location_id.isnot(None),
            )
            .all()
        )
        for parent_id, child_id in rows:
            pin_children.setdefault(parent_id, [])
            if child_id not in pin_children[parent_id]:
                pin_children[parent_id].append(child_id)

    return [
        LocationListItem(
            id=loc.id,
            world_id=loc.world_id,
            name=loc.name,
            description=loc.description,
            location_type=loc.location_type,
            status=loc.status,
            is_visible_to_players=loc.is_visible_to_players,
            parent_location_id=loc.parent_location_id,
            is_top_level=loc.is_top_level,
            is_unknown=loc.is_unknown,
            pin_child_ids=pin_children.get(loc.id, []),
            created_at=loc.created_at,
        )
        for loc in locations
    ]


def get_location_by_id(db: Session, world_id: int, location_id: int, user_id: int) -> Location:
    role = _require_member(db, world_id, user_id)
    loc = _get_readable_location(db, role, world_id, location_id)
    if role == "player":
        loc.gm_notes = None
    return loc


def update_location(db: Session, world_id: int, location_id: int, data: LocationUpdate, user_id: int) -> Location:
    _require_gm(db, world_id, user_id)
    loc = _get_location_or_404(db, location_id)
    if loc.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")

    fields = data.model_dump(exclude_unset=True)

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

    for field, value in fields.items():
        setattr(loc, field, value)
    db.commit()
    db.refresh(loc)
    return loc


def delete_location(db: Session, world_id: int, location_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    loc = _get_location_or_404(db, location_id)
    if loc.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")
    for m in db.query(LocationMap).filter(LocationMap.location_id == location_id).all():
        delete_upload(m.image_path)
    db.delete(loc)
    db.commit()
    return {"message": f"Location '{loc.name}' deleted successfully"}


def toggle_location_visibility(db: Session, world_id: int, location_id: int, user_id: int) -> Location:
    _require_gm(db, world_id, user_id)
    loc = _get_location_or_404(db, location_id)
    if loc.world_id != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Location {location_id} not found")
    loc.is_visible_to_players = not loc.is_visible_to_players
    db.commit()
    db.refresh(loc)
    return loc


# ── Location NPCs ─────────────────────────────────────────────────────────────

def get_location_npcs(db: Session, world_id: int, location_id: int, user_id: int) -> List[LocationNPCResponse]:
    role = _require_member(db, world_id, user_id)
    _get_readable_location(db, role, world_id, location_id)

    npc_view = content_view(db, user_id, world_id, "npc", role)
    shared = shared_ids(db, world_id, "npc") if npc_view.is_gm else set()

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
    view = content_view(db, user_id, world_id, "npc", role="gm")
    return _location_npc_response(npc, view, shared_ids(db, world_id, "npc", [npc.id]),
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
    _get_readable_location(db, role, world_id, location_id)
    rels = db.query(LocationRelationship).filter(
        (LocationRelationship.location_a_id == location_id) |
        (LocationRelationship.location_b_id == location_id)
    ).all()
    if role == "player":
        # Drop relationships whose other side is hidden — the id alone tells a player a hidden place exists.
        other_ids = {r.location_b_id if r.location_a_id == location_id else r.location_a_id for r in rels}
        visible = {
            lid for (lid,) in db.query(Location.id).filter(
                Location.id.in_(other_ids), Location.is_visible_to_players == True
            )
        }
        rels = [r for r in rels if (r.location_b_id if r.location_a_id == location_id else r.location_a_id) in visible]
    return rels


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
    return m


def get_maps(db: Session, world_id: int, location_id: int, user_id: int) -> List[LocationMap]:
    role = _require_member(db, world_id, user_id)
    _get_readable_location(db, role, world_id, location_id)
    query = db.query(LocationMap).filter(LocationMap.location_id == location_id)
    if role == "player":
        query = query.filter(LocationMap.is_visible_to_players == True)
    return query.order_by(LocationMap.name).all()


def delete_map(db: Session, world_id: int, location_id: int, map_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    delete_upload(m.image_path)
    db.delete(m)
    db.commit()
    return {"message": f"Map '{m.name}' deleted successfully"}


def toggle_map_visibility(db: Session, world_id: int, location_id: int, map_id: int, user_id: int) -> LocationMap:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    m.is_visible_to_players = not m.is_visible_to_players
    db.commit()
    db.refresh(m)
    return m


# ── Pins ──────────────────────────────────────────────────────────────────────

def _maybe_set_pin_parent(db: Session, linked_location_id: int | None, parent_location_id: int) -> None:
    """If the linked location has no parent yet, set it to the map's parent location."""
    if not linked_location_id:
        return
    linked = db.query(Location).filter(Location.id == linked_location_id).first()
    if linked and linked.parent_location_id is None and not linked.is_top_level and not linked.is_unknown:
        linked.parent_location_id = parent_location_id
        db.commit()



def create_pin(db: Session, world_id: int, location_id: int, map_id: int, data: MapPinCreate, user_id: int) -> MapPin:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    _check_linked_location(db, world_id, data.linked_location_id)
    pin = MapPin(map_id=map_id, **data.model_dump())
    db.add(pin)
    db.commit()
    db.refresh(pin)
    _maybe_set_pin_parent(db, pin.linked_location_id, location_id)
    return pin


def get_pins(db: Session, world_id: int, location_id: int, map_id: int, user_id: int) -> List[MapPin]:
    role = _require_member(db, world_id, user_id)
    _get_readable_location(db, role, world_id, location_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    if role == "player" and not m.is_visible_to_players:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This map is not visible to players")
    query = db.query(MapPin).filter(MapPin.map_id == map_id)
    if role == "player":
        query = query.filter(MapPin.is_visible_to_players == True)
    return query.all()


def update_pin(
    db: Session, world_id: int, location_id: int, map_id: int, pin_id: int, data: MapPinUpdate, user_id: int
) -> MapPin:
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
    return pin


def delete_pin(db: Session, world_id: int, location_id: int, map_id: int, pin_id: int, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    m = _get_world_map(db, world_id, location_id, map_id)
    pin = db.query(MapPin).filter(MapPin.id == pin_id, MapPin.map_id == map_id).first()
    if not pin:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Pin {pin_id} not found")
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
