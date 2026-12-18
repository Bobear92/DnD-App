from sqlalchemy import (
    Boolean, CheckConstraint, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.sql import func

from shared.database import Base


class Organization(Base):
    """A group of people — a council, a resistance, a guild, a cult. World content, like NPCs and locations: what
    players see of it is decided by grants (gm/worlds/visibility.py, "organization")."""
    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True, index=True)
    world_id = Column(Integer, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False, index=True)

    # Details
    org_type = Column(String(100), nullable=True)  # free text; the form suggests Council, Guild, Cult…
    status = Column(String(20), nullable=True)  # active | disbanded | secret | unknown (schemas.OrganizationStatus)
    image_path = Column(String(500), nullable=True)  # the emblem
    summary = Column(Text, nullable=True)
    description = Column(Text, nullable=True)

    # Goals & Beliefs
    goals = Column(Text, nullable=True)
    beliefs = Column(Text, nullable=True)
    methods = Column(Text, nullable=True)

    # GM only — never returned to players.
    gm_notes = Column(Text, nullable=True)

    # The player who made it from their character sheet (gm/worlds/anchors.py) may delete it until someone else has
    # changed it. NULL = made by the GM on the Organizations page.
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<Organization(id={self.id}, name='{self.name}', world_id={self.world_id})>"


class OrganizationMember(Base):
    """One person in one organization: an NPC or a character, exactly one of them. Who may read a row is decided ONLY in
    members.py (`_visible_rows`): is_secret, the "members" section, and whether the reader can see the person."""
    __tablename__ = "organization_members"

    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    npc_id = Column(Integer, ForeignKey("npcs.id", ondelete="CASCADE"), nullable=True, index=True)
    character_id = Column(Integer, ForeignKey("characters.id", ondelete="CASCADE"), nullable=True, index=True)

    role = Column(String(200), nullable=True)  # free text: "Leader", "Former spy"
    is_secret = Column(Boolean, default=False, server_default="false", nullable=False)
    gm_note = Column(Text, nullable=True)  # GM only — never returned to players
    # The GM's order. Never returned to players: a gap would give a hidden member away.
    position = Column(Integer, default=0, server_default="0", nullable=False)
    # Who added it: the GM, or the player whose character founded the organization. NULL = before this was recorded.
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (
        CheckConstraint("(npc_id IS NULL) <> (character_id IS NULL)", name="ck_organization_member_one_person"),
        UniqueConstraint("organization_id", "npc_id", name="uq_organization_member_npc"),
        UniqueConstraint("organization_id", "character_id", name="uq_organization_member_character"),
    )


class OrganizationLocation(Base):
    """A place of the organization, its headquarters for one. Made from the organization's page (gm/worlds/anchors.py)."""
    __tablename__ = "organization_locations"

    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), nullable=False, index=True)
    description = Column(Text, nullable=True)  # how it is linked: "Headquarters"
    # Who made the link: a player removes only their own. NULL = that user is gone.
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("organization_id", "location_id", name="uq_organization_location"),)


class OrganizationTimelineEvent(Base):
    """An event the organization was part of, made from its page like OrganizationLocation."""
    __tablename__ = "organization_timeline_events"

    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    event_id = Column(Integer, ForeignKey("timeline_events.id", ondelete="CASCADE"), nullable=False, index=True)
    description = Column(Text, nullable=True)  # how it is linked: "Founded here"
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("organization_id", "event_id", name="uq_organization_timeline_event"),)
