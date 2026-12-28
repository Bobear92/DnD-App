from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

OrganizationStatus = Literal["active", "disbanded", "secret", "unknown"]


class _OrganizationFields(BaseModel):
    org_type: Optional[str] = Field(None, max_length=100, description="Council, Guild, Cult… or anything typed in")
    status: Optional[OrganizationStatus] = None
    summary: Optional[str] = None
    description: Optional[str] = None
    goals: Optional[str] = None
    beliefs: Optional[str] = None
    methods: Optional[str] = None
    gm_notes: Optional[str] = None  # GM only: a player's write is refused, and it is stripped from what they read


def _named(value: Optional[str]) -> str:
    """A name is never blank, nor null (an update leaves it out to keep it)."""
    if value is None or not value.strip():
        raise ValueError("An organization needs a name")
    return value.strip()


class OrganizationCreate(_OrganizationFields):
    name: str = Field(..., max_length=200)

    _name = field_validator("name")(_named)


class OrganizationUpdate(_OrganizationFields):
    name: Optional[str] = Field(None, max_length=200)

    _name = field_validator("name")(_named)  # runs only when the name is sent


class OrganizationResponse(BaseModel):
    """What a reader gets, in the list and on the page alike. For a player, the fields of every section the GM has not
    shared are null (gm/worlds/visibility.py redact)."""
    id: int
    world_id: int
    name: str
    org_type: Optional[str] = None
    status: Optional[str] = None
    image_path: Optional[str] = None
    summary: Optional[str] = None
    description: Optional[str] = None
    goals: Optional[str] = None
    beliefs: Optional[str] = None
    methods: Optional[str] = None
    gm_notes: Optional[str] = None

    # The sections this reader may see (all of them for the GM).
    revealed_sections: List[str] = []
    # GM only: shared with at least one campaign or player. None for a player.
    is_shared: Optional[bool] = None
    # GM only (visibility.GmMarks): the sections shared with anyone, and each section's fields, for Player View.
    shared_sections: Optional[List[str]] = None
    section_fields: Optional[Dict[str, List[str]]] = None
    # The GM always; a player the GM gave edit rights to. `editable_fields` lists what a player may change (None: the GM).
    can_edit: bool = False
    editable_fields: Optional[List[str]] = None
    # The GM; or the player who made it, until someone else has changed it.
    can_delete: bool = False

    created_at: datetime
    updated_at: Optional[datetime] = None


# ── Members ───────────────────────────────────────────────────────────────────

PersonType = Literal["npc", "character"]


class _MemberFields(BaseModel):
    role: Optional[str] = Field(None, max_length=200)
    gm_note: Optional[str] = None

    @field_validator("role", "gm_note")
    @classmethod
    def _blank_is_none(cls, value):
        return (value or "").strip() or None


class MemberCreate(_MemberFields):
    person_type: PersonType
    person_id: int
    is_secret: bool = False


class MemberUpdate(_MemberFields):
    is_secret: Optional[bool] = None

    @model_validator(mode="after")
    def _secret_is_yes_or_no(self):
        if "is_secret" in self.model_fields_set and self.is_secret is None:
            raise ValueError("is_secret is true or false")
        return self


class MemberOrder(BaseModel):
    member_ids: List[int] = Field(..., description="Every listed member, in the new order")


class MemberOrganization(BaseModel):
    id: int
    name: str
    org_type: Optional[str] = None    # null for a player without its Details
    image_path: Optional[str] = None  # the same


class MemberPerson(BaseModel):
    type: PersonType
    id: int
    name: str
    image_path: Optional[str] = None   # null for a player without an NPC's Appearance
    campaign_id: Optional[int] = None  # a character's campaign (where its sheet is); null for an NPC


class MemberResponse(BaseModel):
    """One membership, the same from both ends (an organization's members, a person's organizations)."""
    id: int
    role: Optional[str] = None
    # True for a player only on their own character's membership.
    is_secret: bool
    gm_note: Optional[str] = None  # GM only
    organization: MemberOrganization
    person: MemberPerson


# ── Places and events (links.py) ──────────────────────────────────────────────

LinkedType = Literal["location", "timeline_event"]


class LinkedOrganizationResponse(BaseModel):
    """An organization as a location's or an event's page lists it."""
    id: int  # the link's
    description: Optional[str] = None  # how it is linked: "Headquarters"
    is_shared: Optional[bool] = None  # GM only: the organization is shared with anyone
    organization: MemberOrganization
