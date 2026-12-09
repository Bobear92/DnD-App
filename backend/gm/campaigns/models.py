from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Text, Boolean, UniqueConstraint
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from shared.database import Base
from gm.worlds.models import World  # noqa: F401 — registers the World mapper for the relationship below

class Campaign(Base):
    __tablename__ = "campaigns"

    id = Column(Integer, primary_key=True, index=True)
    # Every campaign lives in a world; the world owns the shared content (docs/tickets/world-vs-campaign.md).
    # No ON DELETE: a world can only be deleted once it has no campaigns (gm/worlds/service.py delete_world).
    world_id = Column(Integer, ForeignKey("worlds.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    edition = Column(String(10), default="5e", nullable=False)
    use_alignment = Column(Boolean, default=True, nullable=False)
    ability_score_method = Column(String(20), default="standard_spread", nullable=False)
    allow_reroll_ones = Column(Boolean, default=False, nullable=False)
    leveling_type = Column(String(20), default="milestone", nullable=False)
    currency_type = Column(String(20), default="standard", nullable=False)  # "standard" (cp/sp/gp/pp) | "full" (+ ep)
    starting_equipment = Column(String(20), default="equipment", nullable=False)  # "equipment" | "equipment_or_gold" | "none"
    asi_feat_mode = Column(String(20), default="asi_or_feat", nullable=False)  # "asi_only" | "asi_or_feat" | "asi_and_feat" — what an ASI level grants
    campaign_mode = Column(String(20), default="full", server_default="full", nullable=False)  # "full" | "worldbuilding" - worldbuilding hides the rules features (frontend-only gate)
    # "active" | "ended". An ended campaign is read-only (no invites, no character changes) but keeps its members, so
    # what was shared with it stays visible to them (docs/systems/worlds-and-visibility.md). The GM can reopen it.
    status = Column(String(20), default="active", server_default="active", nullable=False)
    # This campaign's "today" on its world's one shared calendar — two campaigns in a world can be at different points
    # in its history (docs/systems/calendar.md). Era ids are the world calendar's.
    current_era_id = Column(Integer, ForeignKey("calendar_eras.id", ondelete="SET NULL", name="fk_campaign_current_era"), nullable=True)
    current_year = Column(Integer, nullable=True)
    current_month_order = Column(Integer, nullable=True)
    current_day = Column(Integer, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
    
    # Relationships
    members = relationship("CampaignMember", back_populates="campaign")
    world = relationship("World", back_populates="campaigns")

    @property
    def world_name(self):
        return self.world.name if self.world else None

    def __repr__(self):
        return f"<Campaign(id={self.id}, name='{self.name}')>"


class CampaignMember(Base):
    __tablename__ = "campaign_members"
    
    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    role = Column(String(20), nullable=False)  # 'gm' or 'player'
    joined_at = Column(DateTime(timezone=True), server_default=func.now())
    
    # Relationships
    campaign = relationship("Campaign", back_populates="members")
    user = relationship("User")
    
    def __repr__(self):
        return f"<CampaignMember(campaign_id={self.campaign_id}, user_id={self.user_id}, role='{self.role}')>"


class CampaignInvite(Base):
    """A pending invitation. The user becomes a CampaignMember only when THEY accept (consent step, post-deploy T2).

    Kept out of campaign_members on purpose: every membership check in the app queries that table, so an invitee
    living there with a status flag would be one missed filter away from access.
    """
    __tablename__ = "campaign_invites"

    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    invited_by = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    campaign = relationship("Campaign")
    user = relationship("User", foreign_keys=[user_id])
    inviter = relationship("User", foreign_keys=[invited_by])

    __table_args__ = (UniqueConstraint("campaign_id", "user_id", name="uq_campaign_invite"),)

    def __repr__(self):
        return f"<CampaignInvite(campaign_id={self.campaign_id}, user_id={self.user_id})>"
