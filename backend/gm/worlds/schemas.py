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


class ContentGrantsResponse(BaseModel):
    content_type: str
    content_id: int
    sections: List[SectionInfo]
    grants: List[GranteeGrants]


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
    timeline_events: int
