from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from gm.campaigns.schemas import CampaignListItem


class WorldCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None


class WorldUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None


# A campaign inside its world is the full campaign list item: entering a campaign stores this object in the frontend's
# CampaignContext, and pages read the rule settings (edition, leveling_type, campaign_mode…) from it.
WorldCampaignItem = CampaignListItem


class WorldResponse(BaseModel):
    id: int
    name: str
    description: Optional[str]
    created_by: int
    created_at: datetime
    updated_at: Optional[datetime]
    campaigns: List[WorldCampaignItem] = []


class WorldListItem(BaseModel):
    id: int
    name: str
    description: Optional[str]
    created_by: int
    created_at: datetime
    campaigns: List[WorldCampaignItem] = []


# ── Grants: what the GM has shared (gm/worlds/visibility.py) ─────────────────

class GrantSet(BaseModel):
    """Replace everything one grantee has been given of one piece: the piece itself and which sections."""
    grantee_type: Literal["campaign", "user"]
    grantee_id: int
    piece: bool = False
    sections: List[str] = []
    # The player may edit the piece (docs/tickets/player-legend-editing.md). Only for a user grantee with `piece`, on
    # a player-editable type; otherwise 400.
    can_edit: bool = False


class SectionInfo(BaseModel):
    key: str
    label: str


class GranteeGrants(BaseModel):
    grantee_type: str
    grantee_id: int
    name: str
    campaign_status: Optional[str] = None  # a campaign grantee's active | ended
    piece: bool
    sections: List[str]
    can_edit: bool = False


class ContentGrantsResponse(BaseModel):
    content_type: str
    content_id: int
    sections: List[SectionInfo]
    grants: List[GranteeGrants]
    # Players can be given edit rights on this type (the picker shows "Can edit" on player rows).
    editable: bool = False


# ── History of editable content (gm/worlds/revisions.py) ─────────────────────

class ContentRevisionResponse(BaseModel):
    id: int
    editor_user_id: Optional[int] = None
    editor_name: Optional[str] = None  # None: the version from before history was kept, or a deleted user
    created_at: datetime
    snapshot: dict  # the whole piece as saved; for a player, redacted like the piece itself


class GranteeCampaign(BaseModel):
    id: int
    name: str
    status: str


class GranteePlayer(BaseModel):
    id: int
    username: str


class GranteesResponse(BaseModel):
    campaigns: List[GranteeCampaign]
    players: List[GranteePlayer]


class WorldDeletePreview(BaseModel):
    """What deleting a world takes with it. `campaigns` > 0 blocks the delete: each campaign is deleted first."""
    name: str
    campaigns: int
    npcs: int
    locations: int
    maps: int
    organizations: int
    timeline_events: int


# ── Starting points (gm/worlds/anchors.py) ────────────────────────────────────

class AnchoredCreate(BaseModel):
    """A quick create from a starting point: only the fields `anchors.CREATABLE` names for the type (a location: its
    name), and how it is linked ("born here"). The rest is filled in on the piece's own page."""
    name: Optional[str] = Field(None, min_length=1, max_length=200)  # a location, an NPC, an organization
    title: Optional[str] = Field(None, min_length=1, max_length=500)  # an event: its title and date
    era_id: Optional[int] = None
    year: Optional[int] = None
    link_description: Optional[str] = None


class AnchoredLinkExisting(BaseModel):
    content_id: int
    link_description: Optional[str] = None


class AnchoredLinkResponse(BaseModel):
    id: int  # the link's id
    content_type: str
    content_id: int
    name: str
    description: Optional[str] = None
    summary: Optional[str] = None  # a line under the name, as this reader may see it (an event: its date)
    can_edit: bool  # this reader may edit the piece
    can_unlink: bool  # this reader may remove the link
    unlink_deletes: bool = False  # removing it deletes the piece (a player's own, untouched by anyone else)
    created_at: Optional[datetime] = None
