from pydantic import BaseModel
from datetime import datetime
from typing import List, Literal, Optional

CampaignMode = Literal["full", "worldbuilding"]
CampaignStatus = Literal["active", "ended"]


class CampaignCreate(BaseModel):
    name: str
    # The world to create it in (you must be its GM). Left out, a new world is started, named after the campaign.
    world_id: Optional[int] = None
    description: Optional[str] = None
    edition: str = "5e"
    use_alignment: bool = True
    ability_score_method: str = "standard_spread"
    allow_reroll_ones: bool = False
    leveling_type: str = "milestone"
    currency_type: str = "standard"
    starting_equipment: str = "equipment"
    asi_feat_mode: str = "asi_or_feat"
    campaign_mode: CampaignMode = "full"


class CampaignUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    edition: Optional[str] = None
    use_alignment: Optional[bool] = None
    ability_score_method: Optional[str] = None
    allow_reroll_ones: Optional[bool] = None
    leveling_type: Optional[str] = None
    currency_type: Optional[str] = None
    starting_equipment: Optional[str] = None
    asi_feat_mode: Optional[str] = None
    campaign_mode: Optional[CampaignMode] = None
    status: Optional[CampaignStatus] = None


class UserInfo(BaseModel):
    # No email: every campaign member receives every other member's UserInfo.
    id: int
    username: str

    class Config:
        from_attributes = True


class CampaignMemberResponse(BaseModel):
    id: int
    user_id: int
    user: UserInfo
    role: str
    joined_at: datetime

    class Config:
        from_attributes = True


class CampaignResponse(BaseModel):
    id: int
    world_id: int
    world_name: Optional[str] = None
    name: str
    description: Optional[str]
    edition: str
    use_alignment: bool
    ability_score_method: str
    allow_reroll_ones: bool
    leveling_type: str
    currency_type: str
    starting_equipment: str
    asi_feat_mode: str
    campaign_mode: str
    status: str = "active"
    created_by: int
    created_at: datetime
    updated_at: Optional[datetime]
    members: List[CampaignMemberResponse] = []

    class Config:
        from_attributes = True


class CampaignListItem(BaseModel):
    id: int
    world_id: int
    world_name: Optional[str] = None
    name: str
    description: Optional[str]
    edition: str
    use_alignment: bool
    ability_score_method: str
    allow_reroll_ones: bool
    leveling_type: str
    currency_type: str
    starting_equipment: str
    asi_feat_mode: str
    campaign_mode: str
    status: str = "active"
    created_by: int
    created_at: datetime

    class Config:
        from_attributes = True


class InvitePlayerRequest(BaseModel):
    user_id: int


class InviteCampaignInfo(BaseModel):
    id: int
    name: str
    description: Optional[str] = None

    class Config:
        from_attributes = True


class CampaignInviteResponse(BaseModel):
    """A pending invite. The GM's list shows `user`; the invitee's list shows `campaign` + `inviter`."""
    id: int
    campaign_id: int
    user: UserInfo
    inviter: UserInfo
    campaign: InviteCampaignInfo
    created_at: datetime

    class Config:
        from_attributes = True


class RemovePlayerRequest(BaseModel):
    user_id: int


class CampaignDeletePreview(BaseModel):
    """What deleting a campaign takes with it (gm/campaigns/teardown.py) — shown before the GM types its name."""
    name: str
    characters: int
    players: int
    session_notes: int
    encounters: int
    homebrew: int
    player_grants: int  # grants to players who would then be in no campaign of the world
