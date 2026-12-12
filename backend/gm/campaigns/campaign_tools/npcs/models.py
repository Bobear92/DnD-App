import enum
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from shared.database import Base


class NPCStatus(enum.Enum):
    alive = "alive"
    dead = "dead"
    missing = "missing"
    unknown = "unknown"


class NPC(Base):
    __tablename__ = "npcs"

    id = Column(Integer, primary_key=True, index=True)
    world_id = Column(Integer, ForeignKey('worlds.id', ondelete='CASCADE'), nullable=False, index=True)

    # Core identity
    name = Column(String(200), nullable=False, index=True)
    race = Column(String(100), nullable=False)
    occupation = Column(String(200), nullable=True)
    alignment = Column(String(50), nullable=True)
    status = Column(SQLEnum(NPCStatus), nullable=True, default=NPCStatus.alive)

    # Physical
    age = Column(String(100), nullable=True)
    gender = Column(String(100), nullable=True)
    height = Column(String(100), nullable=True)
    weight = Column(String(100), nullable=True)
    appearance = Column(Text, nullable=True)
    image_path = Column(String(500), nullable=True)

    # Personality & voice
    voice = Column(Text, nullable=True)
    personality_traits = Column(Text, nullable=True)
    ideals = Column(Text, nullable=True)
    bonds = Column(Text, nullable=True)
    flaws = Column(Text, nullable=True)
    languages = Column(JSONB, nullable=True)  # ["Common", "Elvish"]

    # Narrative (player-visible)
    summary = Column(Text, nullable=True)
    description = Column(Text, nullable=True)
    backstory = Column(Text, nullable=True)

    # Location tracking
    last_known_location_id = Column(Integer, ForeignKey('locations.id', ondelete='SET NULL'), nullable=True)
    last_seen_notes = Column(Text, nullable=True)

    # Media
    theme_music_url = Column(String(500), nullable=True)

    # Combat stats (flexible JSONB)
    stats = Column(JSONB, nullable=True)

    # GM only — never returned to players. What players see is decided by grants (gm/worlds/visibility.py, "npc").
    gm_notes = Column(Text, nullable=True)

    # Who made it (docs/tickets/player-legend-editing.md T3): a player who made it from their character or a legend
    # NPC may delete it; the GM always may. NULL = the GM, or made before this was recorded.
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<NPC(id={self.id}, name='{self.name}', world_id={self.world_id})>"


class NPCRelationship(Base):
    """NPC-to-NPC relationship — made or linked from NPC a (gm/worlds/anchors.py). It goes both ways (Robert,
    2026-12-12): both NPCs' pages list it, and B → A is refused while A → B exists."""
    __tablename__ = "npc_relationships"

    id = Column(Integer, primary_key=True, index=True)
    npc_a_id = Column(Integer, ForeignKey('npcs.id', ondelete='CASCADE'), nullable=False, index=True)
    npc_b_id = Column(Integer, ForeignKey('npcs.id', ondelete='CASCADE'), nullable=False)
    # "How it is linked" in the starting-point block ("rival"); "" when none was given.
    relationship_type = Column(String(100), nullable=False)
    # Written by the old GM relationship dialog (gone in T5); no longer shown. Drop in a later release (contract).
    description = Column(Text, nullable=True)
    # Who made the link (gm/worlds/anchors.py): a player removes only their own links (Robert, 2026-12-11).
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint('npc_a_id', 'npc_b_id', name='uq_npc_relationship'),
    )

    def __repr__(self):
        return f"<NPCRelationship(id={self.id}, a={self.npc_a_id}, b={self.npc_b_id}, type='{self.relationship_type}')>"


class NPCPlayerRelationship(Base):
    """NPC-to-player relationship, per world (the NPC's world): it outlives the campaign the player met them in."""
    __tablename__ = "npc_player_relationships"

    id = Column(Integer, primary_key=True, index=True)
    npc_id = Column(Integer, ForeignKey('npcs.id', ondelete='CASCADE'), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    relationship_type = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint('npc_id', 'user_id', name='uq_npc_player_relationship'),
    )

    def __repr__(self):
        return f"<NPCPlayerRelationship(id={self.id}, npc_id={self.npc_id}, user_id={self.user_id})>"
