from pydantic import BaseModel, Field
from typing import Literal, Optional, List
from datetime import datetime


# ── Era date display ──────────────────────────────────────────────────────────

class EraDate(BaseModel):
    """One era's representation of an event date."""
    era_id: int
    era_name: str
    abbreviation: str
    year: int
    month_name: Optional[str] = None
    day: Optional[int] = None
    # GM only: is this era shared with anyone (gm/worlds/visibility.py). None for a player, who only ever gets the
    # eras shared with them.
    is_shared: Optional[bool] = None


# ── TimelineEvent ─────────────────────────────────────────────────────────────

# How an event's start date reads (models.TimelineEvent.date_qualifier).
DateQualifier = Literal["on", "before", "after", "around"]

class EventCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=500)
    description: Optional[str] = None
    gm_notes: Optional[str] = None
    era_id: Optional[int] = None
    year: Optional[int] = None
    month_order: Optional[int] = Field(None, ge=1)
    day: Optional[int] = Field(None, ge=1)
    date_qualifier: DateQualifier = "on"
    end_era_id: Optional[int] = None
    end_year: Optional[int] = None
    end_month_order: Optional[int] = Field(None, ge=1)
    end_day: Optional[int] = Field(None, ge=1)
    end_description: Optional[str] = None
    # Share the new event (all of it) with this campaign of the world. Left out = shared with no one.
    share_with_campaign_id: Optional[int] = None


class EventUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=500)
    description: Optional[str] = None
    gm_notes: Optional[str] = None
    era_id: Optional[int] = None
    year: Optional[int] = None
    month_order: Optional[int] = Field(None, ge=1)
    day: Optional[int] = Field(None, ge=1)
    date_qualifier: Optional[DateQualifier] = None
    end_era_id: Optional[int] = None
    end_year: Optional[int] = None
    end_month_order: Optional[int] = Field(None, ge=1)
    end_day: Optional[int] = Field(None, ge=1)
    end_description: Optional[str] = None


class EventOrder(BaseModel):
    event_ids: List[int] = Field(..., min_length=1, description="Every event of one date, in the new order")


class EventResponse(BaseModel):
    id: int
    world_id: int
    title: str
    description: Optional[str] = None
    gm_notes: Optional[str] = None
    era_id: Optional[int] = None
    year: Optional[int] = None
    month_order: Optional[int] = None
    day: Optional[int] = None
    absolute_year: Optional[int] = None
    date_qualifier: str = "on"
    end_era_id: Optional[int] = None
    end_year: Optional[int] = None
    end_month_order: Optional[int] = None
    end_day: Optional[int] = None
    end_absolute_year: Optional[int] = None
    end_description: Optional[str] = None
    # Computed: this event's date expressed in every applicable era
    era_dates: List[EraDate] = []
    # Sections this reader may see (gm/worlds/visibility.py); GM: all. is_shared: GM only, shared with anyone.
    revealed_sections: List[str] = []
    is_shared: Optional[bool] = None
    # Player editing (T4): may this reader edit / delete it; a player's editable fields (None for the GM: all).
    can_edit: bool = False
    editable_fields: Optional[List[str]] = None
    can_delete: bool = False
    npc_links: List["EventNPCResponse"] = []
    location_links: List["EventLocationResponse"] = []
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class EventListItem(BaseModel):
    id: int
    world_id: int
    title: str
    description: Optional[str] = None
    gm_notes: Optional[str] = None
    era_id: Optional[int] = None
    year: Optional[int] = None
    month_order: Optional[int] = None
    day: Optional[int] = None
    absolute_year: Optional[int] = None
    date_qualifier: str = "on"
    end_era_id: Optional[int] = None
    end_year: Optional[int] = None
    end_month_order: Optional[int] = None
    end_day: Optional[int] = None
    end_absolute_year: Optional[int] = None
    end_description: Optional[str] = None
    era_dates: List[EraDate] = []
    revealed_sections: List[str] = []
    is_shared: Optional[bool] = None
    # GM only: the sections (description, start, end) shared with anyone — for the page's markers and its player view.
    shared_sections: Optional[List[str]] = None
    # The Timeline page's Edit / Delete for a player come from the list (tests/test_timeline.py round-trip).
    can_edit: bool = False
    editable_fields: Optional[List[str]] = None
    can_delete: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


# ── Event NPC link ────────────────────────────────────────────────────────────

class EventNPCAdd(BaseModel):
    npc_id: int
    description: Optional[str] = None


class EventNPCResponse(BaseModel):
    id: int
    event_id: int
    npc_id: int
    npc_name: str
    description: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ── Event Location link ───────────────────────────────────────────────────────

class EventLocationAdd(BaseModel):
    location_id: int
    description: Optional[str] = None


class EventLocationResponse(BaseModel):
    id: int
    event_id: int
    location_id: int
    location_name: str
    description: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


EventResponse.model_rebuild()
