from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, Dict, Any, List

from gm.campaigns.campaign_tools.timeline.schemas import EraDate
from gm.campaigns.schemas import CampaignListItem


class CharacterCreate(BaseModel):
    name: str
    race: str
    char_class: str
    level: int = 1
    background: Optional[str] = None
    alignment: Optional[str] = None

    strength: int = 10
    dexterity: int = 10
    constitution: int = 10
    intelligence: int = 10
    wisdom: int = 10
    charisma: int = 10

    character_data: Dict[str, Any] = {}
    appearance: Optional[Dict[str, Any]] = None
    notes: Optional[str] = None
    backstory: Optional[str] = None
    personal_notes: Optional[str] = None
    theme_music_url: Optional[str] = None
    experience_points: int = 0
    campaign_id: int


class CharacterUpdate(BaseModel):
    """Player update — all character fields the owner may change."""
    name: Optional[str] = None
    race: Optional[str] = None
    char_class: Optional[str] = None
    level: Optional[int] = None
    background: Optional[str] = None
    alignment: Optional[str] = None

    strength: Optional[int] = None
    dexterity: Optional[int] = None
    constitution: Optional[int] = None
    intelligence: Optional[int] = None
    wisdom: Optional[int] = None
    charisma: Optional[int] = None

    # MERGED into the stored blob (top-level keys), never a replacement: a key missing from the
    # request is left as it is. To delete keys, list them in character_data_remove. See
    # update_character and docs/deployment.md › How a deploy can lose data.
    character_data: Optional[Dict[str, Any]] = None
    character_data_remove: Optional[List[str]] = None
    appearance: Optional[Dict[str, Any]] = None
    notes: Optional[str] = None
    backstory: Optional[str] = None
    personal_notes: Optional[str] = None
    theme_music_url: Optional[str] = None
    experience_points: Optional[int] = None
    level_up_pending: Optional[bool] = None


class CharacterGmUpdate(CharacterUpdate):
    """GM update — extends player update with gm_notes and GM-only fields."""
    gm_notes: Optional[str] = None
    is_frozen: Optional[bool] = None  # GM only: freeze / unfreeze (an older version left behind by a move is frozen)


class CharacterResponse(BaseModel):
    id: int
    name: str
    race: str
    char_class: str
    level: int
    background: Optional[str]
    alignment: Optional[str]

    strength: int
    dexterity: int
    constitution: int
    intelligence: int
    wisdom: int
    charisma: int

    character_data: Dict[str, Any]

    user_id: int
    campaign_id: int
    world_id: Optional[int] = None    # the grants' world — <RevealControl> is called with it
    is_shared: Optional[bool] = None  # GM only: shared with anyone (None for players)
    is_frozen: bool = False           # read-only until the GM unfreezes it
    superseded_by_id: Optional[int] = None    # set on the older version a move leaves behind
    superseded_at: Optional[datetime] = None
    experience_points: int
    level_up_pending: bool

    notes: Optional[str]
    gm_notes: Optional[str]
    backstory: Optional[str]
    personal_notes: Optional[str]
    appearance: Optional[Dict[str, Any]] = None
    image_path: Optional[str]
    theme_music_url: Optional[str]

    created_at: datetime
    updated_at: Optional[datetime]

    class Config:
        from_attributes = True


class CharacterListItem(BaseModel):
    id: int
    name: str
    race: str
    char_class: str
    level: int
    background: Optional[str]
    alignment: Optional[str]
    campaign_id: int
    user_id: int
    owner_username: Optional[str] = None  # who plays it (shown on the character cards)
    world_id: Optional[int] = None
    is_shared: Optional[bool] = None  # GM only: shared with anyone (None for players)
    is_frozen: bool = False
    superseded_by_id: Optional[int] = None
    superseded_at: Optional[datetime] = None
    experience_points: int
    level_up_pending: bool

    strength: int
    dexterity: int
    constitution: int
    intelligence: int
    wisdom: int
    charisma: int

    character_data: Dict[str, Any]
    image_path: Optional[str] = None

    class Config:
        from_attributes = True


class WorldCharacters(BaseModel):
    """Every character of a world the caller may read (T7), plus the settings of the campaigns they live in — a sheet
    renders with its own campaign's rules, even for a player who is not in that campaign."""
    characters: List[CharacterListItem]
    campaigns: List[CampaignListItem]


class CharacterMoveRequest(BaseModel):
    """GM moves a character to another campaign of the same world. `dry_run` returns the preview without moving."""
    campaign_id: int
    dry_run: bool = False


class CharacterMovePreview(BaseModel):
    """What a move would do. `blocked` (a reason) refuses it; `warnings` are shown and the GM may move anyway."""
    character_id: int
    from_campaign_id: int
    to_campaign_id: int
    blocked: Optional[str] = None
    warnings: List[str] = []
    moved: bool = False
    new_character_id: Optional[int] = None  # the copy in the target campaign (the original stays, frozen)


# ── Rest ──────────────────────────────────────────────────────────────────────

class RestRequest(BaseModel):
    rest_type: str  # "short" | "long" | "initiative" (see service._REST_TYPES)
    character_ids: List[int]
    # Initiative only: {character_id: [feature names]} the player chose to use. Features with
    # mode 'opt_in' (Monk 2024 Uncanny Metabolism) do nothing unless named here, because they
    # cost a limited charge and the choice is the player's. Keys arrive as JSON strings.
    opt_ins: Optional[Dict[str, List[str]]] = None
    # Compute and return the changes WITHOUT saving them. The GM's rest dialog uses this to show
    # what the rest will do before confirming — the real answer from the same table that applies
    # it, rather than a frontend prediction that can disagree.
    dry_run: bool = False


class InitiativeOption(BaseModel):
    feature: str
    label: str
    description: str = ""
    available: bool = True   # false once its own charge is spent


class InitiativeOptionsItem(BaseModel):
    character_id: int
    name: str
    options: List[InitiativeOption] = []


class RestResultItem(BaseModel):
    character_id: int
    name: str
    changes: List[str]


class RestResponse(BaseModel):
    rest_type: str
    applied_to: List[RestResultItem]


# ── Narrative: Timeline event create + response ───────────────────────────────

class CharacterTimelineEventCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=500)
    description: Optional[str] = None
    era_id: Optional[int] = None
    year: Optional[int] = None
    month_order: Optional[int] = Field(None, ge=1)
    day: Optional[int] = Field(None, ge=1)
    # Share the new event (all of it) with the character's whole campaign. Whoever creates it always sees it.
    share_with_campaign: bool = False
    link_description: Optional[str] = None


class CharacterTimelineEventResponse(BaseModel):
    id: int
    character_id: int
    event_id: int
    event_title: str
    era_dates: List[EraDate] = []
    link_description: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


# ── Narrative: NPC create + response ─────────────────────────────────────────

class CharacterNpcCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    race: Optional[str] = None
    occupation: Optional[str] = None
    alignment: Optional[str] = None
    status: Optional[str] = "alive"
    summary: Optional[str] = None
    # Share the new NPC (every section) with the character's whole campaign. Whoever creates it always sees it.
    share_with_campaign: bool = False
    relationship_description: Optional[str] = None


class CharacterNpcResponse(BaseModel):
    id: int
    character_id: int
    npc_id: int
    npc_name: str
    npc_race: Optional[str]
    npc_occupation: Optional[str]
    npc_image_path: Optional[str]
    relationship_description: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True
