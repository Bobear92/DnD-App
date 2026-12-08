from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime, Index, text
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from shared.database import Base


class World(Base):
    """A GM's world (e.g. "Yaara"). It owns the shared content — locations, NPCs, the calendar and the timeline — and
    holds any number of campaigns, each a group of players with its own table rules.

    The creator is the GM of the world and of every campaign in it (there are no co-GMs). A player belongs to a world
    by being a member of any campaign in it (docs/tickets/world-vs-campaign.md).
    """
    __tablename__ = "worlds"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    campaigns = relationship("Campaign", back_populates="world", order_by="Campaign.id")

    def __repr__(self):
        return f"<World(id={self.id}, name='{self.name}')>"


class ContentGrant(Base):
    """One thing the GM has shared: a piece of world content (`section` NULL) or one named section of it, shared with a
    whole campaign or with one player. The registry of content types and their sections is gm/worlds/visibility.py.

    A player sees what is granted to them OR to any campaign they are or ever were a member of (ended ones included):
    a union, so revoking a campaign grant never takes away a player's own grant. `content_id` is polymorphic (no FK);
    the content's service deletes its grants when the content is deleted (`visibility.delete_grants`).
    """
    __tablename__ = "content_grants"

    id = Column(Integer, primary_key=True, index=True)
    world_id = Column(Integer, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False)
    content_type = Column(String(40), nullable=False)
    content_id = Column(Integer, nullable=False)
    section = Column(String(40), nullable=True)  # NULL = the piece itself
    grantee_type = Column(String(20), nullable=False)  # 'campaign' | 'user'
    grantee_id = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("ix_content_grants_lookup", "world_id", "content_type", "content_id"),
        Index("ix_content_grants_grantee", "grantee_type", "grantee_id"),
        # One row per (content, section, grantee). Two partial indexes, because NULLs are distinct in a plain unique
        # index (NULLS NOT DISTINCT needs Postgres 15+, and production's version is not pinned).
        Index("uq_content_grant_piece", "content_type", "content_id", "grantee_type", "grantee_id",
              unique=True, postgresql_where=text("section IS NULL")),
        Index("uq_content_grant_section", "content_type", "content_id", "section", "grantee_type", "grantee_id",
              unique=True, postgresql_where=text("section IS NOT NULL")),
    )

    def __repr__(self):
        return (f"<ContentGrant({self.content_type}:{self.content_id} section={self.section} "
                f"-> {self.grantee_type}:{self.grantee_id})>")
