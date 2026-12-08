from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime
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
