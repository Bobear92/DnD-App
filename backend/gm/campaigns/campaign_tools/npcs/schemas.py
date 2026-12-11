from pydantic import BaseModel, Field, HttpUrl, model_validator
from typing import Optional, Dict, Any, List
from datetime import datetime


class NPCBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    race: str = Field(..., min_length=1, max_length=100)
    occupation: Optional[str] = Field(None, max_length=200)
    alignment: Optional[str] = Field(None, max_length=50)
    status: Optional[str] = Field(None, description="alive / dead / missing / unknown")

    # Physical
    age: Optional[str] = Field(None, max_length=100)
    gender: Optional[str] = Field(None, max_length=100)
    height: Optional[str] = Field(None, max_length=100)
    weight: Optional[str] = Field(None, max_length=100)
    appearance: Optional[str] = None

    # Personality
    voice: Optional[str] = None
    personality_traits: Optional[str] = None
    ideals: Optional[str] = None
    bonds: Optional[str] = None
    flaws: Optional[str] = None
    languages: Optional[List[str]] = Field(None, description='e.g. ["Common", "Elvish"]')

    # Narrative
    summary: Optional[str] = None
    description: Optional[str] = None
    backstory: Optional[str] = None

    # Location tracking
    last_known_location_id: Optional[int] = None
    last_seen_notes: Optional[str] = None

    # Media
    theme_music_url: Optional[str] = Field(None, max_length=500)

    # Combat
    stats: Optional[Dict[str, Any]] = None

    # GM only — stripped from player responses in service
    gm_notes: Optional[str] = None


class NPCCreate(NPCBase):
    # Where it goes: straight into a world (the GM building it before any campaign), or through a campaign (stored on
    # that campaign's world). Exactly one of the two.
    world_id: Optional[int] = None
    campaign_id: Optional[int] = None
    # Share the new NPC (piece + every section) with `campaign_id`'s campaign. Only with campaign_id.
    share_with_campaign: bool = False

    @model_validator(mode="after")
    def _one_scope(self):
        if (self.world_id is None) == (self.campaign_id is None):
            raise ValueError("Give exactly one of world_id or campaign_id")
        if self.share_with_campaign and self.campaign_id is None:
            raise ValueError("share_with_campaign needs campaign_id")
        return self


class NPCUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    race: Optional[str] = Field(None, min_length=1, max_length=100)
    occupation: Optional[str] = Field(None, max_length=200)
    alignment: Optional[str] = Field(None, max_length=50)
    status: Optional[str] = None

    age: Optional[str] = Field(None, max_length=100)
    gender: Optional[str] = Field(None, max_length=100)
    height: Optional[str] = Field(None, max_length=100)
    weight: Optional[str] = Field(None, max_length=100)
    appearance: Optional[str] = None

    voice: Optional[str] = None
    personality_traits: Optional[str] = None
    ideals: Optional[str] = None
    bonds: Optional[str] = None
    flaws: Optional[str] = None
    languages: Optional[List[str]] = None

    summary: Optional[str] = None
    description: Optional[str] = None
    backstory: Optional[str] = None

    last_known_location_id: Optional[int] = None
    last_seen_notes: Optional[str] = None
    theme_music_url: Optional[str] = Field(None, max_length=500)
    stats: Optional[Dict[str, Any]] = None
    gm_notes: Optional[str] = None




class NPCResponse(BaseModel):
    """What a reader gets. For a player, the fields of every section the GM has not shared are null
    (gm/worlds/visibility.py redact), so everything but the piece itself is optional here."""
    id: int
    world_id: int
    name: str

    race: Optional[str] = None
    occupation: Optional[str] = None
    alignment: Optional[str] = None
    status: Optional[str] = None
    age: Optional[str] = None
    gender: Optional[str] = None
    height: Optional[str] = None
    weight: Optional[str] = None
    appearance: Optional[str] = None
    image_path: Optional[str] = None
    voice: Optional[str] = None
    personality_traits: Optional[str] = None
    ideals: Optional[str] = None
    bonds: Optional[str] = None
    flaws: Optional[str] = None
    languages: Optional[List[str]] = None
    summary: Optional[str] = None
    description: Optional[str] = None
    backstory: Optional[str] = None
    last_known_location_id: Optional[int] = None
    last_seen_notes: Optional[str] = None
    theme_music_url: Optional[str] = None
    stats: Optional[Dict[str, Any]] = None
    gm_notes: Optional[str] = None

    # The sections this reader may see (all of them for the GM). The frontend renders only these.
    revealed_sections: List[str] = []
    # GM only: shared with at least one campaign or player. None for a player.
    is_shared: Optional[bool] = None
    # This reader may edit it (the GM always; a player with edit rights on it). For a player, the fields they may
    # change (docs/tickets/player-legend-editing.md); None for the GM (everything).
    can_edit: bool = False
    editable_fields: Optional[List[str]] = None

    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ── NPC Relationships ──────────────────────────────────────────────────────────

class NPCRelationshipCreate(BaseModel):
    npc_b_id: int = Field(..., description="The related NPC")
    relationship_type: str = Field(..., min_length=1, max_length=100,
                                   description="ally / enemy / family / rival / employer / etc.")
    description: Optional[str] = None


class NPCRelationshipResponse(BaseModel):
    id: int
    npc_a_id: int
    npc_b_id: int
    npc_b_name: str
    relationship_type: str
    description: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ── NPC–Player Relationships ───────────────────────────────────────────────────

class NPCPlayerRelationshipCreate(BaseModel):
    user_id: int = Field(..., description="The player")
    relationship_type: str = Field(..., min_length=1, max_length=100,
                                   description="friendly / hostile / indifferent / owes a debt / etc.")
    description: Optional[str] = None


class NPCPlayerRelationshipResponse(BaseModel):
    id: int
    npc_id: int
    user_id: int
    username: str
    relationship_type: str
    description: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True
