from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Text, Boolean, UniqueConstraint
from sqlalchemy.sql import func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from shared.database import Base

class Character(Base):
    __tablename__ = "characters"

    id = Column(Integer, primary_key=True, index=True)

    # Basic Info
    name = Column(String, nullable=False)
    race = Column(String, nullable=False)  # V1: Simple string
    char_class = Column(String, nullable=False)  # "class" is reserved keyword
    level = Column(Integer, default=1, nullable=False)
    background = Column(String, nullable=True)
    alignment = Column(String, nullable=True)

    # Core D&D Stats
    strength = Column(Integer, default=10, nullable=False)
    dexterity = Column(Integer, default=10, nullable=False)
    constitution = Column(Integer, default=10, nullable=False)
    intelligence = Column(Integer, default=10, nullable=False)
    wisdom = Column(Integer, default=10, nullable=False)
    charisma = Column(Integer, default=10, nullable=False)

    # Class-Specific Data (flexible JSONB)
    character_data = Column(JSONB, default={}, nullable=False)

    # Ownership & Campaign
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    # Who plays it — read via owner_username (the GM's character cards show it). ORM-only, no column.
    owner = relationship("User", lazy="selectin")
    campaign_id = Column(Integer, ForeignKey("campaigns.id"), nullable=False)

    # Leveling
    experience_points = Column(Integer, default=0, nullable=False)
    level_up_pending = Column(Boolean, default=False, nullable=False)

    # Moving a character COPIES it (Robert, 2026-12-09, T6): the new copy lives in the target campaign and the old one
    # stays where it was, frozen and marked as an older version. Frozen = read-only until the GM unfreezes it.
    is_frozen = Column(Boolean, default=False, server_default="false", nullable=False)
    superseded_by_id = Column(Integer, ForeignKey("characters.id", ondelete="SET NULL"), nullable=True)
    superseded_at = Column(DateTime(timezone=True), nullable=True)

    # Who else may see it: grants (content type 'character', gm/worlds/visibility.py), not a column — World vs
    # campaign T6. The grants belong to the character, so they survive a move to another campaign of the world.

    # Notes
    notes = Column(Text, nullable=True)          # public — visible to all members
    gm_notes = Column(Text, nullable=True)        # GM only — never returned to players or owner

    # Narrative (new fields)
    backstory = Column(Text, nullable=True)
    personal_notes = Column(Text, nullable=True)  # owner + GM only
    # Physical description — free-text, display-only, visible to every campaign member like
    # `backstory`. A single JSONB blob rather than ~20 nullable String columns (the shape NPCs
    # use): nothing computes from any of it, and the field list is meant to GROW as players ask
    # for more ways to describe a character, which would otherwise be a migration each time.
    # Deliberately NOT folded into `character_data`, which is class-specific MECHANICAL state.
    appearance = Column(JSONB, nullable=True)
    image_path = Column(String(500), nullable=True)
    theme_music_url = Column(String(500), nullable=True)

    # Timestamps
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    @property
    def owner_username(self):
        return self.owner.username if self.owner else None

    def __repr__(self):
        return f"<Character(id={self.id}, name='{self.name}', class='{self.char_class}', level={self.level})>"


class CharacterTimelineEvent(Base):
    """Junction: timeline event created from / linked to a character."""
    __tablename__ = "character_timeline_events"

    id = Column(Integer, primary_key=True, index=True)
    character_id = Column(Integer, ForeignKey("characters.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(Integer, ForeignKey("timeline_events.id", ondelete="CASCADE"), nullable=False)
    description = Column(Text, nullable=True)
    # Who made the link (gm/worlds/anchors.py): a player removes only their own. NULL = made before this was recorded.
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("character_id", "event_id", name="uq_character_timeline_event"),
    )


class CharacterNpc(Base):
    """Junction: an NPC made from / linked to a character ("my old mentor") — gm/worlds/anchors.py."""
    __tablename__ = "character_npcs"

    id = Column(Integer, primary_key=True, index=True)
    character_id = Column(Integer, ForeignKey("characters.id", ondelete="CASCADE"), nullable=False, index=True)
    npc_id = Column(Integer, ForeignKey("npcs.id", ondelete="CASCADE"), nullable=False)
    description = Column(Text, nullable=True)
    # Who made the link (gm/worlds/anchors.py): a player removes only their own links (Robert, 2026-12-11).
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("character_id", "npc_id", name="uq_character_npc"),
    )


class CharacterLocation(Base):
    """Junction: a location made from / linked to a character ("the village I was born in") — gm/worlds/anchors.py."""
    __tablename__ = "character_locations"

    id = Column(Integer, primary_key=True, index=True)
    character_id = Column(Integer, ForeignKey("characters.id", ondelete="CASCADE"), nullable=False, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), nullable=False, index=True)
    description = Column(Text, nullable=True)
    # Who made the link (gm/worlds/anchors.py): a player removes only their own links (Robert, 2026-12-11).
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("character_id", "location_id", name="uq_character_location"),
    )
