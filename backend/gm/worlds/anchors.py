"""Creating and linking world content from a STARTING POINT — the ONE create path for players
(docs/tickets/player-legend-editing.md, re-grilled GO 2026-12-11; docs/systems/worlds-and-visibility.md).

A player creates world content only from a starting point they own: their own character (not a frozen older version,
not in an ended campaign), an NPC they can edit (their legend) or an organization they can edit. The GM may use any
starting point. From one they create a piece, link one that already exists, or unlink one. Each starting point is a row of `ANCHORS`: who may
manage it, whose sharing the new piece copies, and — per content type — the table that links them.

What a create does, for every row and every type (`create_from_anchor`):
  - records the creator (`created_by_user_id`: its creator or the GM may delete it);
  - shares the new piece, all of it, with everyone who can see the starting point — ONCE: sharing the starting point
    later does not share it. Edit rights are never copied. A player creator also gets it, with `can_edit`;
  - writes its first revision (gm/worlds/revisions.py) and adds the link.
Linking an existing piece grants nothing: the player must already see it.

Adding a content type = a `CREATABLE` entry (its hooks point at the type's own service) + a `LinkSpec` in every row of
`ANCHORS` (tests/test_anchors.py checks both). Adding a starting point = an `ANCHORS` row. If either needs more than that,
stop: the abstraction is not finished. A type a starting point links by other means is declared in `linked_elsewhere`.
"""
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional, Set, Tuple

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from gm.campaigns.campaign_tools.locations.models import LocationNPC
from gm.campaigns.campaign_tools.npcs.models import NPCRelationship
from gm.campaigns.campaign_tools.organizations.models import (
    OrganizationLocation, OrganizationMember, OrganizationTimelineEvent,
)
from gm.campaigns.campaign_tools.timeline.models import TimelineEventNPC
from gm.campaigns.models import Campaign
from gm.worlds.access import world_of_campaign, world_role
from gm.worlds.revisions import record_revision
from gm.worlds.visibility import content_view, get_type, grant_everything, piece_grantees
from players.characters.models import Character, CharacterLocation, CharacterNpc, CharacterTimelineEvent


# ── What a starting point allows ──────────────────────────────────────────────

@dataclass
class AnchorAccess:
    """One reader's rights on one starting point."""
    world_id: int
    is_gm: bool
    can_read: bool
    # May create, link and unlink from it.
    can_manage: bool
    # Who sees the starting point: what a new piece's sharing is copied from.
    grantees: Callable[[], Set[Tuple[str, int]]]
    # Why can_manage is False, for the 403.
    refusal: str = ""


@dataclass(frozen=True)
class LinkSpec:
    """The table linking a starting point to one content type."""
    model: type
    anchor_col: str
    content_col: str
    description_col: str = "description"
    # The column naming who made the link: a player removes only their own (tests/test_anchors.py: every row has one).
    creator_col: Optional[str] = None
    # A link between two pieces of the same type that reads both ways (an NPC relationship, Robert 2026-12-12): it lists
    # on both ends, either end may remove it, and the reverse of an existing link is "already linked".
    symmetric: bool = False
    # Only a create goes through here; reading, linking an existing piece and unlinking have their own rules elsewhere
    # (→ 404 here). Says where and why.
    create_only: Optional[str] = None


@dataclass(frozen=True)
class AnchorSpec:
    label: str
    resolve: Callable[[Session, int, int], AnchorAccess]
    links: Dict[str, LinkSpec] = field(default_factory=dict)
    # Creatable types this starting point deliberately does not link here: type → where that link lives and why.
    linked_elsewhere: Dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class CreatableType:
    """A content type a player may create from a starting point. A quick create asks only for these fields; the rest
    is filled in on the piece's own page with its edit form (never a second create form per type)."""
    quick_fields: Tuple[str, ...]
    # The field naming it in a list.
    name_field: str
    # Why this player may not delete the piece, or None — the type's own delete rule (its creator, until someone
    # else has changed it). (db, piece, user_id) -> Optional[str].
    player_delete_refusal: Callable[[Session, object, int], Optional[str]] = lambda db, piece, user_id: "Not allowed"
    # The type's own delete (its grants, files and links go with it). (db, world_id, content_id, user_id).
    delete: Optional[Callable[[Session, int, int, int], object]] = None
    # The type's own check of a quick create's values, and any it derives (an event: its era must be shared with a
    # player; its absolute year). (db, world_id, values, user_id, is_gm) -> values. Raises to refuse.
    prepare: Callable[[Session, int, dict, int, bool], dict] = lambda db, world_id, values, user_id, is_gm: values
    # A line under the name in a list, as this reader may see it (an event: its date). (db, piece, user_id, role).
    summary: Callable[[Session, object, int, str], Optional[str]] = lambda db, piece, user_id, role: None
    # How a starting point's list orders the pieces; by name unless the type says otherwise (events: timeline order).
    # (piece, view — this reader's content_view of the type) -> a sort key.
    sort_key: Optional[Callable[[object, object], tuple]] = None


def _forbidden(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


def _character_access(db: Session, character_id: int, user_id: int) -> AnchorAccess:
    character = db.query(Character).filter(Character.id == character_id).first()
    if not character:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character not found")
    world_id = world_of_campaign(db, character.campaign_id)
    role = world_role(db, world_id, user_id)
    if role is None:
        raise _forbidden("You don't have access to this character")
    is_gm, is_owner = role == "gm", character.user_id == user_id
    can_read = is_gm or is_owner or content_view(db, user_id, world_id, "character", role).can_see(character.id)
    ended = db.query(Campaign.status).filter(Campaign.id == character.campaign_id).scalar() == "ended"
    refusal = ("Only the character's owner or the GM can add to it" if not (is_gm or is_owner)
               else "This character is frozen (an older version); the GM must unfreeze it first" if character.is_frozen
               else "This campaign has ended; the GM must reopen it first" if ended else "")
    owner = character.user_id
    return AnchorAccess(
        world_id=world_id, is_gm=is_gm, can_read=can_read, can_manage=not refusal,
        # The owner sees what was made from their sheet, whoever made it; so does everyone the character is shared with.
        grantees=lambda: {("user", owner)} | piece_grantees(db, world_id, "character", character_id),
        refusal=refusal,
    )


def _piece_access(content_type: str) -> Callable[[Session, int, int], AnchorAccess]:
    """A starting point that is itself a shared piece (an NPC, an organization): whoever may edit it manages it."""
    def resolve(db: Session, piece_id: int, user_id: int) -> AnchorAccess:
        spec = get_type(content_type)
        world_id = spec.world_of(db, piece_id)
        if world_id is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"This {spec.label} was not found")
        role = world_role(db, world_id, user_id)
        if role is None:
            raise _forbidden(f"This {spec.label} is not visible to you")
        view = content_view(db, user_id, world_id, content_type, role)
        return AnchorAccess(
            world_id=world_id, is_gm=view.is_gm, can_read=view.can_see(piece_id), can_manage=view.can_edit(piece_id),
            grantees=lambda: piece_grantees(db, world_id, content_type, piece_id),
            refusal=f"You cannot edit this {spec.label}",
        )
    return resolve


def _location_service():
    from gm.campaigns.campaign_tools.locations import service  # lazy: that package imports this module's models
    return service


def _timeline_service():
    from gm.campaigns.campaign_tools.timeline import service  # lazy, like the location service
    return service


def _npc_service():
    from gm.campaigns.campaign_tools.npcs import service  # lazy, like the location service
    return service


def _organization_service():
    from gm.campaigns.campaign_tools.organizations import service  # lazy, like the location service
    return service


CREATABLE: Dict[str, CreatableType] = {
    "location": CreatableType(
        quick_fields=("name",), name_field="name",
        player_delete_refusal=lambda db, piece, user_id: _location_service().player_delete_refusal(db, piece, user_id),
        delete=lambda db, world_id, content_id, user_id: _location_service().delete_location(
            db, world_id, content_id, user_id),
    ),
    # An event is made dated ("born, 12 AR"); a player dates it only in an era shared with them.
    "timeline_event": CreatableType(
        quick_fields=("title", "era_id", "year"), name_field="title",
        player_delete_refusal=lambda db, piece, user_id: _timeline_service().player_delete_refusal(db, piece, user_id),
        delete=lambda db, world_id, content_id, user_id: _timeline_service().delete_event(
            db, world_id, content_id, user_id),
        prepare=lambda db, world_id, values, user_id, is_gm: _timeline_service().quick_create_values(
            db, world_id, values, user_id, is_gm),
        summary=lambda db, piece, user_id, role: _timeline_service().link_summary(db, piece, user_id, role),
        sort_key=lambda piece, view: _timeline_service().link_sort_key(piece, view),
    ),
    # "My old mentor": made from its name; race, occupation and the rest are filled in on its page.
    "npc": CreatableType(
        quick_fields=("name",), name_field="name",
        player_delete_refusal=lambda db, piece, user_id: _npc_service().player_delete_refusal(db, piece, user_id),
        delete=lambda db, world_id, content_id, user_id: _npc_service().delete_npc(db, content_id, user_id),
        prepare=lambda db, world_id, values, user_id, is_gm: _npc_service().quick_create_values(values),
        summary=lambda db, piece, user_id, role: _npc_service().link_summary(db, piece, user_id, role),
    ),
    # "The gang I founded": made from a character sheet only (Robert, 2026-12-18); the character becomes a member.
    "organization": CreatableType(
        quick_fields=("name",), name_field="name",
        player_delete_refusal=lambda db, piece, user_id: _organization_service().player_delete_refusal(
            db, piece, user_id),
        delete=lambda db, world_id, content_id, user_id: _organization_service().delete_organization(
            db, world_id, content_id, user_id),
    ),
}

_MEMBERS = "organization_members, read and managed only in organizations/members.py: "

ANCHORS: Dict[str, AnchorSpec] = {
    "character": AnchorSpec(
        label="character",
        resolve=_character_access,
        links={
            "location": LinkSpec(CharacterLocation, anchor_col="character_id", content_col="location_id",
                                 creator_col="created_by_user_id"),
            "timeline_event": LinkSpec(CharacterTimelineEvent, anchor_col="character_id", content_col="event_id",
                                       creator_col="created_by_user_id"),
            "npc": LinkSpec(CharacterNpc, anchor_col="character_id", content_col="npc_id",
                            creator_col="created_by_user_id"),
            "organization": LinkSpec(OrganizationMember, anchor_col="character_id", content_col="organization_id",
                                     description_col="role", creator_col="created_by_user_id",
                                     create_only=_MEMBERS + "a member can be secret, and a player never joins an "
                                                            "existing organization by themselves"),
        },
    ),
    "npc": AnchorSpec(
        label="NPC",
        resolve=_piece_access("npc"),
        links={
            "location": LinkSpec(LocationNPC, anchor_col="npc_id", content_col="location_id",
                                 creator_col="created_by_user_id"),
            # The event's own NPC link: the event lists the legend, and the legend's page lists the event.
            "timeline_event": LinkSpec(TimelineEventNPC, anchor_col="npc_id", content_col="event_id",
                                       creator_col="created_by_user_id"),
            # "My rival was <other legend>": a relationship, its label how they are linked. It goes both ways: both
            # NPCs' pages list it (Robert, 2026-12-12).
            "npc": LinkSpec(NPCRelationship, anchor_col="npc_a_id", content_col="npc_b_id",
                            description_col="relationship_type", creator_col="created_by_user_id", symmetric=True),
        },
        linked_elsewhere={"organization": _MEMBERS + "a player makes one from their character sheet only"},
    ),
    # A council's headquarters and founding event. The location's and the event's pages list it back
    # (organizations/links.py).
    "organization": AnchorSpec(
        label="organization",
        resolve=_piece_access("organization"),
        links={
            "location": LinkSpec(OrganizationLocation, anchor_col="organization_id", content_col="location_id",
                                 creator_col="created_by_user_id"),
            "timeline_event": LinkSpec(OrganizationTimelineEvent, anchor_col="organization_id", content_col="event_id",
                                       creator_col="created_by_user_id"),
        },
        linked_elsewhere={"npc": _MEMBERS + "a member can be secret, and only the GM manages members",
                          "organization": "nowhere yet: ally and rival links are deferred (docs/tickets/organizations.md)"},
    ),
}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _spec(anchor_type: str, content_type: str, creating: bool = False) -> Tuple[AnchorSpec, LinkSpec, CreatableType]:
    anchor = ANCHORS.get(anchor_type)
    if anchor is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown starting point '{anchor_type}'")
    link = anchor.links.get(content_type)
    creatable = CREATABLE.get(content_type)
    if link is None or creatable is None or (link.create_only and not creating):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"This {anchor.label} cannot be linked to a '{content_type}'")
    return anchor, link, creatable


def _manager(db: Session, anchor: AnchorSpec, anchor_id: int, user_id: int) -> AnchorAccess:
    access = anchor.resolve(db, anchor_id, user_id)
    if not access.can_read:
        raise _forbidden(f"This {anchor.label} is not visible to you")
    if not access.can_manage:
        raise _forbidden(access.refusal)
    return access


def _player_unlink_refusal(db: Session, link: LinkSpec, row, piece, creatable: CreatableType,
                           user_id: int) -> Optional[str]:
    """Robert, 2026-12-11: a player removes a link only when it is theirs AND the piece is purely theirs (they made it
    and nobody else has changed it) — and then removing it DELETES the piece. Every other link stays."""
    if getattr(row, link.creator_col) != user_id:
        return "This link stays: only the GM can remove a link you did not make"
    refusal = creatable.player_delete_refusal(db, piece, user_id)
    return f"This link stays: {refusal[0].lower()}{refusal[1:]}" if refusal else None


def _item(link: LinkSpec, row, piece, creatable: CreatableType, content_type: str, view, access: AnchorAccess,
          user_id: int) -> dict:
    player_may = (access.can_manage and not access.is_gm and not link.create_only
                  and _player_unlink_refusal(view.db, link, row, piece, creatable, user_id) is None)
    return {
        "id": row.id,
        "content_type": content_type,
        "content_id": piece.id,  # the other end (for a symmetric link listed from its far side, the row's anchor)
        "name": getattr(piece, creatable.name_field),
        "description": getattr(row, link.description_col),
        "summary": creatable.summary(view.db, piece, user_id, "gm" if access.is_gm else "player"),
        "can_edit": view.can_edit(piece.id),
        # The GM removes any link (the piece stays); a player only their own to a piece that is purely theirs, and
        # that deletes it.
        "can_unlink": (access.can_manage and access.is_gm and not link.create_only) or player_may,
        "unlink_deletes": player_may,
        "created_at": row.created_at,
    }


# ── The four operations ───────────────────────────────────────────────────────

def list_links(db: Session, anchor_type: str, anchor_id: int, content_type: str, user_id: int) -> List[dict]:
    """What is linked to the starting point — only the pieces this reader can see."""
    anchor, link, creatable = _spec(anchor_type, content_type)
    access = anchor.resolve(db, anchor_id, user_id)
    if not access.can_read:
        raise _forbidden(f"This {anchor.label} is not visible to you")
    spec = get_type(content_type)
    view = content_view(db, user_id, access.world_id, content_type, "gm" if access.is_gm else "player")
    ends = [(link.anchor_col, link.content_col)] + ([(link.content_col, link.anchor_col)] if link.symmetric else [])
    rows = []
    for here, there in ends:
        rows += (db.query(link.model, spec.model)
                 .join(spec.model, spec.model.id == getattr(link.model, there))
                 .filter(getattr(link.model, here) == anchor_id).all())
    rows = [(row, piece) for row, piece in rows if view.can_see(piece.id)]
    if creatable.sort_key:
        rows.sort(key=lambda pair: creatable.sort_key(pair[1], view))
    else:
        rows.sort(key=lambda pair: getattr(pair[1], creatable.name_field).lower())
    return [_item(link, row, piece, creatable, content_type, view, access, user_id) for row, piece in rows]


def create_from_anchor(db: Session, anchor_type: str, anchor_id: int, content_type: str, fields: dict,
                       link_description: Optional[str], user_id: int) -> dict:
    """Make a new piece from the starting point and link it (see the module docstring for everything it does)."""
    anchor, link, creatable = _spec(anchor_type, content_type, creating=True)
    access = _manager(db, anchor, anchor_id, user_id)
    extra = sorted(set(fields) - set(creatable.quick_fields))
    if extra:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"A quick create takes only {', '.join(creatable.quick_fields)}: "
                                   f"fill in {', '.join(extra)} on its page")
    values = {k: (fields.get(k) or "").strip() if isinstance(fields.get(k), str) else fields.get(k)
              for k in creatable.quick_fields}
    missing = [k for k, v in values.items() if v in (None, "")]
    if missing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Required: {', '.join(missing)}")

    values = creatable.prepare(db, access.world_id, values, user_id, access.is_gm)
    spec = get_type(content_type)
    piece = spec.model(world_id=access.world_id, created_by_user_id=user_id, **values)
    db.add(piece)
    db.flush()

    grantees = set(access.grantees())
    if not access.is_gm:
        grantees.add(("user", user_id))
    for grantee_type, grantee_id in sorted(grantees):
        grant_everything(db, access.world_id, content_type, piece.id, grantee_type, grantee_id,
                         can_edit=not access.is_gm and (grantee_type, grantee_id) == ("user", user_id))
    record_revision(db, content_type, piece, user_id)

    row = _new_link(link, anchor_id, piece.id, link_description, user_id)
    db.add(row)
    db.commit()
    db.refresh(row)
    view = content_view(db, user_id, access.world_id, content_type, "gm" if access.is_gm else "player")
    return _item(link, row, piece, creatable, content_type, view, access, user_id)


def link_existing(db: Session, anchor_type: str, anchor_id: int, content_type: str, content_id: int,
                  link_description: Optional[str], user_id: int) -> dict:
    """Link a piece that already exists. It grants nothing — no sharing, no edit rights: the reader must see it."""
    anchor, link, creatable = _spec(anchor_type, content_type)
    access = _manager(db, anchor, anchor_id, user_id)
    spec = get_type(content_type)
    view = content_view(db, user_id, access.world_id, content_type, "gm" if access.is_gm else "player")
    view.require(content_id)
    piece = db.query(spec.model).filter(spec.model.id == content_id, spec.model.world_id == access.world_id).first()
    if piece is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{spec.label} not found in this world")
    if anchor_type == content_type and content_id == anchor_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"A {spec.label} cannot be linked to itself")
    if link.symmetric and db.query(link.model.id).filter(getattr(link.model, link.anchor_col) == content_id,
                                                         getattr(link.model, link.content_col) == anchor_id).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"This {spec.label} is already linked")
    row = _new_link(link, anchor_id, content_id, link_description, user_id)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"This {spec.label} is already linked")
    db.refresh(row)
    return _item(link, row, piece, creatable, content_type, view, access, user_id)


def unlink(db: Session, anchor_type: str, anchor_id: int, content_type: str, link_id: int, user_id: int) -> None:
    """The GM removes the link (the piece stays). A player removes only their own link to a piece that is purely theirs,
    and that DELETES the piece (its other links go with it); anything else → 403, the link stays."""
    anchor, link, creatable = _spec(anchor_type, content_type)
    access = _manager(db, anchor, anchor_id, user_id)
    row = db.query(link.model).filter(link.model.id == link_id).first()
    # The link must touch this starting point: at its anchor end, or (a symmetric link) at either end.
    near = row is not None and getattr(row, link.anchor_col) == anchor_id
    far = row is not None and link.symmetric and getattr(row, link.content_col) == anchor_id
    if not (near or far):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Link not found")
    if access.is_gm:
        db.delete(row)
        db.commit()
        return
    spec = get_type(content_type)
    other = getattr(row, link.content_col if near else link.anchor_col)
    piece = db.query(spec.model).filter(spec.model.id == other).first()
    refusal = _player_unlink_refusal(db, link, row, piece, creatable, user_id)
    if refusal:
        raise _forbidden(refusal)
    creatable.delete(db, access.world_id, piece.id, user_id)


def _new_link(link: LinkSpec, anchor_id: int, content_id: int, description: Optional[str], user_id: int):
    """The link row. Its text column's own rules apply: a required one gets "" when none was given (a relationship's
    label), and a bounded one refuses longer text (400, not a database error)."""
    column = link.model.__table__.c[link.description_col]
    if description is None and not column.nullable:
        description = ""
    limit = getattr(column.type, "length", None)
    if description and limit and len(description) > limit:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"How it is linked: at most {limit} characters")
    values = {link.anchor_col: anchor_id, link.content_col: content_id, link.description_col: description}
    if link.creator_col is not None:
        values[link.creator_col] = user_id
    return link.model(**values)
