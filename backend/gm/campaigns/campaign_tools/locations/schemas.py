from pydantic import BaseModel, Field
from typing import Dict, Literal, Optional, List
from datetime import datetime
from enum import Enum


class RelationshipDirection(str, Enum):
    a_above_b = "a_above_b"
    b_above_a = "b_above_a"
    same_level = "same_level"


# ── Location ──────────────────────────────────────────────────────────────────

class LocationCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    gm_notes: Optional[str] = None
    location_type: Optional[str] = Field(None, max_length=100)
    status: Optional[str] = Field(None, max_length=100)
    # Hierarchy
    parent_location_id: Optional[int] = None
    is_top_level: bool = Field(default=False)
    is_unknown: bool = Field(default=False)
    # Environment
    weather: Optional[str] = None
    plant_life: Optional[str] = None
    animal_life: Optional[str] = None
    terrain: Optional[str] = None
    climate: Optional[str] = None
    # Lore & Culture
    history: Optional[str] = None
    rumors: Optional[str] = None
    government: Optional[str] = None
    religion: Optional[str] = None
    economy: Optional[str] = None
    # Adventure
    threats: Optional[str] = None
    available_services: Optional[str] = None
    points_of_interest: Optional[str] = None
    # Share the new location (all of it) with this campaign of the world — the session link card's "visible to
    # players" box. Otherwise it starts unshared; the GM shares it on its Sharing tab.
    share_with_campaign_id: Optional[int] = None


class LocationUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    gm_notes: Optional[str] = None
    location_type: Optional[str] = Field(None, max_length=100)
    status: Optional[str] = Field(None, max_length=100)
    # Hierarchy
    parent_location_id: Optional[int] = None
    is_top_level: Optional[bool] = None
    is_unknown: Optional[bool] = None
    # Environment
    weather: Optional[str] = None
    plant_life: Optional[str] = None
    animal_life: Optional[str] = None
    terrain: Optional[str] = None
    climate: Optional[str] = None
    # Lore & Culture
    history: Optional[str] = None
    rumors: Optional[str] = None
    government: Optional[str] = None
    religion: Optional[str] = None
    economy: Optional[str] = None
    # Adventure
    threats: Optional[str] = None
    available_services: Optional[str] = None
    points_of_interest: Optional[str] = None


class LocationResponse(BaseModel):
    id: int
    world_id: int
    name: str
    description: Optional[str] = None
    gm_notes: Optional[str] = None
    location_type: Optional[str] = None
    status: Optional[str] = None
    # Hierarchy
    parent_location_id: Optional[int] = None
    is_top_level: bool = False
    is_unknown: bool = False
    # Environment
    weather: Optional[str] = None
    plant_life: Optional[str] = None
    animal_life: Optional[str] = None
    terrain: Optional[str] = None
    climate: Optional[str] = None
    # Lore & Culture
    history: Optional[str] = None
    rumors: Optional[str] = None
    government: Optional[str] = None
    religion: Optional[str] = None
    economy: Optional[str] = None
    # Adventure
    threats: Optional[str] = None
    available_services: Optional[str] = None
    points_of_interest: Optional[str] = None
    # Visibility (gm/worlds/visibility.py): a player gets only the shared sections' fields; GM gets is_shared.
    revealed_sections: List[str] = []
    is_shared: Optional[bool] = None
    # GM only (visibility.GmMarks): the sections shared with anyone, and each section's fields, for Player View.
    shared_sections: Optional[List[str]] = None
    section_fields: Optional[Dict[str, List[str]]] = None
    # Player editing (docs/tickets/player-legend-editing.md): may this reader edit it, which fields (players only; the
    # GM gets None = all), and may they delete it (the GM, or the player who made it).
    can_edit: bool = False
    editable_fields: Optional[List[str]] = None
    can_delete: bool = False
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class LocationListItem(BaseModel):
    id: int
    world_id: int
    name: str
    description: Optional[str] = None
    location_type: Optional[str] = None
    status: Optional[str] = None
    # Hierarchy
    parent_location_id: Optional[int] = None
    is_top_level: bool = False
    is_unknown: bool = False
    pin_child_ids: List[int] = []
    # Not placed anywhere yet: no parent, not top level, not Unknown, on no map (read from the whole world, so a player
    # learns only "placed somewhere" — never where). The GM lists it under Unsorted, a player under Unknown Locations.
    is_unplaced: bool = False
    revealed_sections: List[str] = []
    is_shared: Optional[bool] = None  # GM only: shared with someone
    # GM only (visibility.GmMarks): the sections shared with anyone, and each section's fields, for Player View.
    shared_sections: Optional[List[str]] = None
    section_fields: Optional[Dict[str, List[str]]] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ── LocationNPC ───────────────────────────────────────────────────────────────

class LocationNPCAdd(BaseModel):
    npc_id: int
    description: Optional[str] = Field(None, description="This NPC's role at this location")


class LocationNPCResponse(BaseModel):
    id: Optional[int] = None  # None for last_seen NPCs (no junction row)
    npc_id: int
    name: str
    # Null for a player when the NPC's section holding it is not shared (gm/worlds/visibility.py).
    race: Optional[str] = None
    occupation: Optional[str] = None
    summary: Optional[str] = None
    description: Optional[str] = None  # junction role description or last_seen_notes
    image_path: Optional[str] = None
    is_shared: Optional[bool] = None  # GM only: the NPC is shared with someone
    # GM only, for Player View (visibility.GmMarks): the NPC's shared sections, and each section's fields.
    shared_sections: Optional[List[str]] = None
    section_fields: Optional[Dict[str, List[str]]] = None
    source: str = "linked"  # "linked" (manual junction) or "last_seen" (last_known_location_id)

    class Config:
        from_attributes = True


# ── LocationRelationship ──────────────────────────────────────────────────────

class LocationRelationshipCreate(BaseModel):
    location_b_id: int = Field(..., description="The other location to link to")
    label: Optional[str] = Field(None, max_length=200)
    direction: RelationshipDirection


class LocationRelationshipResponse(BaseModel):
    id: int
    world_id: int
    location_a_id: int
    location_b_id: int
    label: Optional[str] = None
    direction: RelationshipDirection
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ── LocationMap ───────────────────────────────────────────────────────────────

class LocationMapResponse(BaseModel):
    id: int
    location_id: int
    name: str
    image_path: str
    is_shared: Optional[bool] = None  # GM only: shared with someone
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ── MapPin ────────────────────────────────────────────────────────────────────

class MapPinCreate(BaseModel):
    x_percent: float = Field(..., ge=0.0, le=100.0)
    y_percent: float = Field(..., ge=0.0, le=100.0)
    label: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = None
    linked_location_id: Optional[int] = None


class MapPinUpdate(BaseModel):
    x_percent: Optional[float] = Field(None, ge=0.0, le=100.0)
    y_percent: Optional[float] = Field(None, ge=0.0, le=100.0)
    label: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = None
    linked_location_id: Optional[int] = None


class MapPinResponse(BaseModel):
    id: int
    map_id: int
    x_percent: float
    y_percent: float
    label: Optional[str] = None
    description: Optional[str] = None
    linked_location_id: Optional[int] = None  # None for a player who cannot see the linked location
    revealed_sections: List[str] = []
    is_shared: Optional[bool] = None  # GM only: shared with someone
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ── LocationLink ──────────────────────────────────────────────────────────────

LinkContentType = Literal[
    "npc", "loot_table", "creature", "weapon", "armor", "adventuring_gear", "potion", "magic_item", "food_drink",
]


class LocationLinkCreate(BaseModel):
    # Each type names exactly one table (locations/links.py LINKABLE_TYPES, which a test keeps equal to this list); an
    # unknown type is 422. The old ambiguous "item" is gone: say which item table.
    content_type: LinkContentType
    content_id: int
    notes: Optional[str] = None


class LocationLinkResponse(BaseModel):
    id: int
    location_id: int
    content_type: str
    content_id: int
    notes: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True
