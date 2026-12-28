"""What a player may SEE of a world's content — the ONE place this is decided (docs/systems/worlds-and-visibility.md).

The GM shares world content through grants (`ContentGrant`): a piece (`section` NULL) or one named section of it,
granted to a campaign or to one player. A player sees a piece when a grant for it exists to them, or to any campaign
of this world they are a member of (ended campaigns included). A section shows only when its piece is visible.
The GM sees everything. `gm_notes` is never a section and is never revealed.

Adding a revealable type = an entry in `REVEALABLE_TYPES` (model, sections, field → section) and a leak test in
tests/test_security_leaks.py (`test_content_grants.py` fails without one). If it needs more than that, stop: the
abstraction is not finished.

Player editing (docs/tickets/player-legend-editing.md): a piece granted to a player with `can_edit` may be changed by
them — its `player_piece_fields` plus the fields of the sections they can see, minus `player_never_edits`. That set is
DERIVED here (`ContentView.editable_fields`) and enforced by `require_editable`; no service lists fields of its own.
A file field (`file_fields`) in that set is changed only through its upload route, guarded by `require_upload`.
"""
from dataclasses import dataclass, field
from typing import Callable, Dict, Iterable, List, Optional, Set, Tuple

from fastapi import HTTPException, status
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from gm.campaigns.campaign_tools.calendar.models import CalendarEra, CampaignCalendar
from gm.campaigns.campaign_tools.locations.models import Location, LocationMap, MapPin
from gm.campaigns.campaign_tools.npcs.models import NPC
from gm.campaigns.campaign_tools.organizations.models import Organization
from gm.campaigns.campaign_tools.session_notes.models import SessionNote
from gm.campaigns.campaign_tools.timeline.models import TimelineEvent
from gm.campaigns.models import Campaign, CampaignMember
from gm.worlds.access import world_role
from gm.worlds.models import ContentGrant
from players.characters.models import Character

GRANTEE_TYPES = ("campaign", "user")

# Fields no grant can reveal.
NEVER_REVEALED = ("gm_notes",)


@dataclass(frozen=True)
class RevealableType:
    model: type
    label: str
    # section key -> (label shown in the "Shared with" picker, the fields it reveals). Every field NOT listed here
    # (and not in NEVER_REVEALED) belongs to the piece itself: id, name, timestamps.
    sections: Dict[str, Tuple[str, Tuple[str, ...]]]
    # How to find the world a row belongs to, for a type with no `world_id` column of its own (a map, a pin): a query
    # of the world id given the content id. None = the model's own `world_id`.
    world_query: Optional[Callable[[Session, int], object]] = None
    # For content that belongs to ONE campaign (a session note): a query of its campaign id given the content id. Its
    # grantees are that campaign and that campaign's players only (gm/worlds/service.py). None = world content, which
    # may be shared with any campaign or player of the world.
    campaign_query: Optional[Callable[[Session, int], object]] = None
    # ── Player editing. A type is player-editable when it names `player_piece_fields` (the piece's own fields a
    # `can_edit` player may change — its name or title). Besides those they may change the fields of the sections they
    # can see, never `player_never_edits` (nor NEVER_REVEALED).
    player_piece_fields: Tuple[str, ...] = ()
    player_never_edits: Tuple[str, ...] = ()
    # field -> the content type it names. A player may point it only at one they can see; a restore drops a pointer
    # to a row that is gone; a player's history never names one they cannot see.
    references: Dict[str, str] = field(default_factory=dict)
    # Fields holding an uploaded file's key: never restored from history (the file may be gone), and never written by
    # a player through an update — only through the upload route (`require_upload`), when it is in their editable set.
    file_fields: Tuple[str, ...] = ()

    @property
    def player_editable(self) -> bool:
        return bool(self.player_piece_fields)

    def campaign_of(self, db: Session, content_id: int) -> Optional[int]:
        """The campaign a campaign-scoped piece belongs to; None for world content (or a missing row)."""
        if self.campaign_query is None:
            return None
        row = self.campaign_query(db, content_id).first()
        return row[0] if row else None

    def world_of(self, db: Session, content_id: int) -> Optional[int]:
        """The world this piece belongs to, or None when it does not exist."""
        if self.world_query is None:
            row = db.query(self.model.world_id).filter(self.model.id == content_id).first()
        else:
            row = self.world_query(db, content_id).first()
        return row[0] if row else None

    @property
    def section_keys(self) -> List[str]:
        return list(self.sections)


REVEALABLE_TYPES: Dict[str, RevealableType] = {
    "npc": RevealableType(
        model=NPC,
        label="NPC",
        sections={
            "identity": ("Identity", ("race", "occupation", "alignment", "status", "summary")),
            "appearance": ("Appearance", ("age", "gender", "height", "weight", "appearance", "image_path")),
            "personality": ("Personality", ("voice", "personality_traits", "ideals", "bonds", "flaws", "languages",
                                            "theme_music_url")),
            "backstory": ("Backstory", ("description", "backstory")),
            "whereabouts": ("Whereabouts", ("last_known_location_id", "last_seen_notes")),
            "stats": ("Combat stats", ("stats",)),
        },
        # A player's legend (Robert, 2026-12-10): never the GM's notes, combat stats or theme music. The portrait is
        # theirs when they can see Appearance — through its upload only, never by writing the key (file_fields).
        player_piece_fields=("name",),
        player_never_edits=("stats", "theme_music_url"),
        references={"last_known_location_id": "location"},
        file_fields=("image_path", "theme_music_url"),
    ),
    # A location's sections are its Info cards. Its place in the tree (parent, top level) belongs to the piece, but a
    # parent the player cannot see is never named (locations service).
    "location": RevealableType(
        model=Location,
        label="location",
        sections={
            "details": ("Details", ("location_type", "status", "description")),
            "lore": ("Lore & Culture", ("history", "rumors", "government", "religion", "economy")),
            "environment": ("Environment", ("weather", "climate", "terrain", "plant_life", "animal_life")),
            "adventure": ("Adventure", ("threats", "available_services", "points_of_interest")),
        },
        # Its place in the tree (parent, top level, unknown) is the GM's: piece fields other than the name.
        player_piece_fields=("name",),
        references={"parent_location_id": "location"},
    ),
    # A council, resistance, guild, cult (docs/systems/organizations.md). The emblem is part of Details.
    "organization": RevealableType(
        model=Organization,
        label="organization",
        sections={
            "details": ("Details", ("org_type", "status", "image_path", "summary", "description")),
            "beliefs": ("Goals & Beliefs", ("goals", "beliefs", "methods")),
            # No columns of its own: the rows of organization_members, read only through organizations/members.py.
            "members": ("Members", ()),
        },
        player_piece_fields=("name",),
        file_fields=("image_path",),
    ),
    # A map is all-or-nothing (its name and image), and shows only while its location is visible.
    "map": RevealableType(
        model=LocationMap,
        label="map",
        sections={},
        world_query=lambda db, map_id: (
            db.query(Location.world_id).join(LocationMap, LocationMap.location_id == Location.id)
            .filter(LocationMap.id == map_id)
        ),
    ),
    # A pin is its label and place on the map; its notes are a section. It shows only while its map is visible, and a
    # linked location the player cannot see is never named.
    "pin": RevealableType(
        model=MapPin,
        label="pin",
        sections={
            "description": ("Description", ("description",)),
        },
        world_query=lambda db, pin_id: (
            db.query(Location.world_id)
            .join(LocationMap, LocationMap.location_id == Location.id)
            .join(MapPin, MapPin.map_id == LocationMap.id)
            .filter(MapPin.id == pin_id)
        ),
    ),
    # An era is all-or-nothing: its name and numbering. A player sees dates only in the eras shared with them (an
    # event's date in a hidden era is not shown, and its era id is never named).
    "era": RevealableType(
        model=CalendarEra,
        label="era",
        sections={},
        world_query=lambda db, era_id: (
            db.query(CampaignCalendar.world_id).join(CalendarEra, CalendarEra.calendar_id == CampaignCalendar.id)
            .filter(CalendarEra.id == era_id)
        ),
    ),
    # An event is its title and place on the timeline; what happened is a section. Its NPC / location links show
    # only those the player can see.
    "timeline_event": RevealableType(
        model=TimelineEvent,
        label="event",
        sections={
            "description": ("What happened", ("description",)),
            # Apart, so players can know that an age began and not when — or how — it ends (Robert, 2026-12-21).
            "start": ("When it began", ("era_id", "year", "month_order", "day", "date_qualifier", "absolute_year")),
            "end": ("When and how it ended", ("end_era_id", "end_year", "end_month_order", "end_day",
                                              "end_absolute_year", "end_description")),
        },
        # A player with can_edit dates it (the dates they can see), but only in eras shared with them — the
        # `references` check refuses a hidden era, and timeline/service.py refuses re-dating inside one (T4).
        # absolute_year / end_absolute_year are computed, never written.
        player_piece_fields=("title",),
        player_never_edits=("absolute_year", "end_absolute_year"),
        references={"era_id": "era", "end_era_id": "era"},
    ),
    # A session note belongs to one campaign: it is shared with that campaign or its players, never another campaign.
    # It is all-or-nothing — the notes are what happened, so whoever may see the session sees all of it (Robert,
    # 2026-12-09). Its NPC / location / event links still show only what the player can see; gm_notes never.
    "session": RevealableType(
        model=SessionNote,
        label="session",
        sections={},
        world_query=lambda db, session_id: (
            db.query(Campaign.world_id).join(SessionNote, SessionNote.campaign_id == Campaign.id)
            .filter(SessionNote.id == session_id)
        ),
        campaign_query=lambda db, session_id: db.query(SessionNote.campaign_id).filter(SessionNote.id == session_id),
    ),
    # A character is all-or-nothing: whoever may see it sees the whole sheet (gm_notes never; personal_notes only its
    # owner — the characters service strips that, it is not a grant). Its sharing belongs to the CHARACTER, not its
    # campaign (Robert, 2026-12-09, T6): a character moved from campaign A to B keeps what it had in A plus whatever the
    # GM adds in B, so — unlike a session — any campaign or player of the world can be a grantee.
    "character": RevealableType(
        model=Character,
        label="character",
        sections={},
        world_query=lambda db, character_id: (
            db.query(Campaign.world_id).join(Character, Character.campaign_id == Campaign.id)
            .filter(Character.id == character_id)
        ),
    ),
}


def get_type(content_type: str) -> RevealableType:
    spec = REVEALABLE_TYPES.get(content_type)
    if spec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown content type '{content_type}'")
    return spec


def _player_grant_filter(db: Session, world_id: int, user_id: int):
    """Grants that reach this user: to them, or to any campaign of the world they are a member of (ended included)."""
    my_campaigns = (
        db.query(CampaignMember.campaign_id)
        .join(Campaign, Campaign.id == CampaignMember.campaign_id)
        .filter(Campaign.world_id == world_id, CampaignMember.user_id == user_id)
    )
    return or_(
        and_(ContentGrant.grantee_type == "user", ContentGrant.grantee_id == user_id),
        and_(ContentGrant.grantee_type == "campaign", ContentGrant.grantee_id.in_(my_campaigns)),
    )


class ContentView:
    """What one user may see of one content type in one world. One query, built once per request."""

    def __init__(self, db: Session, user_id: int, world_id: int, content_type: str, role: Optional[str] = None):
        self.spec = get_type(content_type)
        self.content_type = content_type
        self.role = role if role is not None else world_role(db, world_id, user_id)
        self.is_gm = self.role == "gm"
        self.db, self.user_id, self.world_id = db, user_id, world_id
        self._pieces: Set[int] = set()
        self._sections: Dict[int, Set[str]] = {}
        self._editable: Set[int] = set()
        if self.is_gm or self.role is None:
            return
        rows = (
            db.query(ContentGrant.content_id, ContentGrant.section, ContentGrant.grantee_type, ContentGrant.can_edit)
            .filter(ContentGrant.world_id == world_id, ContentGrant.content_type == content_type,
                    _player_grant_filter(db, world_id, user_id))
            .all()
        )
        for content_id, section, grantee_type, can_edit in rows:
            if section is None:
                self._pieces.add(content_id)
                # Only the player's own grant carries edit rights (set_grant refuses it on a campaign).
                if can_edit and grantee_type == "user":
                    self._editable.add(content_id)
            else:
                self._sections.setdefault(content_id, set()).add(section)

    def can_see(self, content_id: int) -> bool:
        return self.is_gm or content_id in self._pieces

    def visible_ids(self) -> Optional[Set[int]]:
        """The ids this user may see, or None for the GM (everything). Use it to filter a query."""
        return None if self.is_gm else set(self._pieces)

    def sections(self, content_id: int) -> List[str]:
        """Revealed sections, in registry order. Empty when the piece itself is hidden."""
        if self.is_gm:
            return self.spec.section_keys
        if content_id not in self._pieces:
            return []
        granted = self._sections.get(content_id, set())
        return [k for k in self.spec.section_keys if k in granted]

    def can_edit(self, content_id: int) -> bool:
        """The GM edits everything; a player what was granted to them with `can_edit` (and that they can see)."""
        return self.is_gm or (self.spec.player_editable and content_id in self._editable and self.can_see(content_id))

    def editable_fields(self, content_id: int) -> Set[str]:
        """What a `can_edit` player may change: the piece's own fields + the fields of the sections they can see,
        minus what players never edit. Empty when they cannot edit it. (The GM: see `can_edit`, everything.)"""
        if not self.can_edit(content_id) or self.is_gm:
            return set()
        fields = set(self.spec.player_piece_fields)
        for key in self.sections(content_id):
            fields.update(self.spec.sections[key][1])
        return fields - set(self.spec.player_never_edits) - set(NEVER_REVEALED)

    def require(self, content_id: int) -> None:
        if not self.can_see(content_id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                detail=f"This {self.spec.label} is not visible to you")

    def redact(self, data: dict, content_id: int) -> dict:
        """THE serializer helper: blank every field of an unrevealed section (and the never-revealed fields), and say
        which sections are revealed. The GM gets the data unchanged."""
        out = dict(data)
        revealed = self.sections(content_id)
        out["revealed_sections"] = revealed
        if self.is_gm:
            return out
        for field in NEVER_REVEALED:
            if field in out:
                out[field] = None
        for key, (_, fields) in self.spec.sections.items():
            if key not in revealed:
                for field in fields:
                    if field in out:
                        out[field] = None
        return out


def require_editable(view: ContentView, content_id: int, payload: dict, seen: Optional[dict]) -> dict:
    """THE edit guard for world content: the changes this writer may make, or 403.

    The GM may change anything (`payload` is returned as is). A player needs `can_edit` on the piece. A field whose
    value equals what the player was shown (`seen`, their redacted view) is not a change and is dropped — that is what
    stops a form from writing a hidden section's blanked fields back as empty. Every remaining field must be in
    `view.editable_fields`, and a reference may point only at content the player can see."""
    view.require(content_id)
    if view.is_gm:
        return dict(payload)
    if not view.can_edit(content_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"You cannot edit this {view.spec.label}")
    seen = seen or {}
    changes = {k: v for k, v in payload.items() if seen.get(k) != v}
    refused = sorted((set(changes) - view.editable_fields(content_id)) | (set(changes) & set(view.spec.file_fields)))
    if refused:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail=f"You cannot change: {', '.join(refused)}")
    for field_name, ref_type in view.spec.references.items():
        if changes.get(field_name) is not None:
            content_view(view.db, view.user_id, view.world_id, ref_type, view.role).require(changes[field_name])
    return changes


def require_upload(view: ContentView, content_id: int, file_field: str) -> None:
    """THE upload guard for world content (a portrait, theme music): the GM always; a player only when the file's
    field is in their `editable_fields` (can_edit + its section shared + not `player_never_edits`), else 403."""
    view.require(content_id)
    if view.is_gm:
        return
    if file_field not in view.spec.file_fields or file_field not in view.editable_fields(content_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail=f"You cannot change this {view.spec.label}'s {file_field.replace('_', ' ')}")


def content_view(db: Session, user_id: int, world_id: int, content_type: str,
                 role: Optional[str] = None) -> ContentView:
    return ContentView(db, user_id, world_id, content_type, role)


def visible_ids(db: Session, user_id: int, world_id: int, content_type: str) -> Optional[Set[int]]:
    return content_view(db, user_id, world_id, content_type).visible_ids()


def visible_sections(db: Session, user_id: int, world_id: int, content_type: str, content_id: int) -> List[str]:
    return content_view(db, user_id, world_id, content_type).sections(content_id)


def require_visible(db: Session, user_id: int, world_id: int, content_type: str, content_id: int) -> None:
    content_view(db, user_id, world_id, content_type).require(content_id)


def shared_ids(db: Session, world_id: int, content_type: str, content_ids: Optional[Iterable[int]] = None) -> Set[int]:
    """For the GM's "shared / not shared" marker: the pieces granted to anyone."""
    query = db.query(ContentGrant.content_id).filter(
        ContentGrant.world_id == world_id, ContentGrant.content_type == content_type, ContentGrant.section.is_(None))
    if content_ids is not None:
        query = query.filter(ContentGrant.content_id.in_(list(content_ids)))
    return {cid for (cid,) in query.distinct().all()}


def shared_sections(db: Session, world_id: int, content_type: str,
                    content_ids: Optional[Iterable[int]] = None) -> Dict[int, List[str]]:
    """For the GM: which sections of each piece are shared with anyone, in registry order."""
    found: Dict[int, Set[str]] = {}
    query = db.query(ContentGrant.content_id, ContentGrant.section).filter(
        ContentGrant.world_id == world_id, ContentGrant.content_type == content_type, ContentGrant.section.isnot(None))
    if content_ids is not None:
        query = query.filter(ContentGrant.content_id.in_(list(content_ids)))
    for content_id, section in query.distinct():
        found.setdefault(content_id, set()).add(section)
    return {i: [k for k in get_type(content_type).section_keys if k in keys] for i, keys in found.items()}


class GmMarks:
    """What only the GM is told about each piece's sharing: whether it is shared with anyone, which sections are, and
    which fields each section holds — so the GM's Player View cuts a page exactly as `redact` cuts it for a player
    (frontend shared/playerPreview.js). Build once per request; for a player every mark is None."""

    def __init__(self, db: Session, view: ContentView, content_ids: Optional[List[int]] = None):
        self.view = view
        self.pieces: Set[int] = set()
        self.sections: Dict[int, List[str]] = {}
        if view.is_gm:
            self.pieces = shared_ids(db, view.world_id, view.content_type, content_ids)
            self.sections = shared_sections(db, view.world_id, view.content_type, content_ids)

    def of(self, content_id: int) -> dict:
        if not self.view.is_gm:
            return {"is_shared": None, "shared_sections": None, "section_fields": None}
        return {
            "is_shared": content_id in self.pieces,
            "shared_sections": self.sections.get(content_id, []),
            "section_fields": {key: list(fields) for key, (_, fields) in self.view.spec.sections.items()},
        }


def grant_everything(db: Session, world_id: int, content_type: str, content_id: int,
                     grantee_type: str, grantee_id: int, can_edit: bool = False) -> None:
    """Share a piece and all its sections with one grantee (added to the session; the caller commits). For content
    created already shared: what a player makes from a starting point (gm/worlds/anchors.py — `can_edit` for its
    creator), or one created 'shared with this campaign'."""
    for section in [None, *get_type(content_type).section_keys]:
        db.add(ContentGrant(world_id=world_id, content_type=content_type, content_id=content_id, section=section,
                            grantee_type=grantee_type, grantee_id=grantee_id,
                            can_edit=can_edit and section is None and grantee_type == "user"))


def piece_grantees(db: Session, world_id: int, content_type: str, content_id: int) -> Set[Tuple[str, int]]:
    """Everyone a piece is shared with (campaigns and players), as (grantee_type, grantee_id)."""
    rows = db.query(ContentGrant.grantee_type, ContentGrant.grantee_id).filter(
        ContentGrant.world_id == world_id, ContentGrant.content_type == content_type,
        ContentGrant.content_id == content_id, ContentGrant.section.is_(None))
    return {(t, i) for t, i in rows}


def drop_grants_of_departed_players(db: Session, world_id: int, user_ids: Iterable[int]) -> None:
    """A player's own grants in a world go once they belong to NO campaign of it (Robert, 2026-12-10). Call it after
    their membership is gone (a campaign deleted, the player removed). Such grants could never be seen — no campaign,
    no way in — and the GM could not revoke them either (the picker lists only current players), yet a later invite
    would silently switch every one of them back on."""
    ids = set(user_ids)
    if not ids:
        return
    still_in = {uid for (uid,) in db.query(CampaignMember.user_id).join(Campaign, Campaign.id == CampaignMember.campaign_id)
                .filter(Campaign.world_id == world_id, CampaignMember.user_id.in_(ids))}
    departed = ids - still_in
    if departed:
        db.query(ContentGrant).filter(
            ContentGrant.world_id == world_id, ContentGrant.grantee_type == "user", ContentGrant.grantee_id.in_(departed)
        ).delete(synchronize_session=False)


def delete_grants(db: Session, content_type: str, content_id) -> None:
    """Called by a content type's delete: grants carry no FK to the content (it is polymorphic). `content_id` may be
    one id or a list of ids (a location's delete takes its maps' and pins' grants with it)."""
    ids = list(content_id) if isinstance(content_id, (list, tuple, set)) else [content_id]
    if not ids:
        return
    db.query(ContentGrant).filter(
        ContentGrant.content_type == content_type, ContentGrant.content_id.in_(ids)
    ).delete(synchronize_session=False)
