from datetime import datetime
from typing import List, Optional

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
