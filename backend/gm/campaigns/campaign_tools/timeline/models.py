from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.sql import func
from shared.database import Base


class TimelineEvent(Base):
    __tablename__ = "timeline_events"

    id = Column(Integer, primary_key=True, index=True)
    world_id = Column(Integer, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)
    # Date — stored in the GM's chosen era; absolute_year is computed for sorting
    era_id = Column(Integer, ForeignKey("calendar_eras.id", ondelete="SET NULL"), nullable=True)
    year = Column(Integer, nullable=True)
    month_order = Column(Integer, nullable=True)  # 1-based order_index of the calendar month
    day = Column(Integer, nullable=True)
    absolute_year = Column(Integer, nullable=True)  # computed from era + year for ORDER BY
    # How the start date reads: 'on' (that date), 'before' / 'after' it ("Before 30,000 BBF") or 'around' it
    # ("c. 25,783 BBF") — for lore dated only loosely (Robert, 2026-12-17). Sorts before / after its year's events.
    date_qualifier = Column(String(8), nullable=False, server_default="on", default="on")
    # The GM's order among events of exactly the same date (service.reorder_events); ties keep the order they were made.
    position = Column(Integer, nullable=False, server_default="0", default=0)
    # End date — null means point-in-time event; can span multiple eras via absolute_year math
    end_era_id = Column(Integer, ForeignKey("calendar_eras.id", ondelete="SET NULL"), nullable=True)
    end_year = Column(Integer, nullable=True)
    end_month_order = Column(Integer, nullable=True)
    end_day = Column(Integer, nullable=True)
    end_absolute_year = Column(Integer, nullable=True)  # computed from end_era + end_year
    end_description = Column(Text, nullable=True)  # how it ended; shared with the end date (section 'end')
    gm_notes = Column(Text, nullable=True)
    # Who made it (docs/tickets/player-legend-editing.md T3): a player who made it from their character or a legend
    # NPC may delete it; the GM always may. NULL = the GM, or made before this was recorded.
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    # What a player sees of an event is decided by grants (gm/worlds/visibility.py, type 'timeline_event').
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<TimelineEvent(id={self.id}, title='{self.title}', world_id={self.world_id})>"


class TimelineEventNPC(Base):
    __tablename__ = "timeline_event_npcs"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("timeline_events.id", ondelete="CASCADE"), nullable=False, index=True)
    npc_id = Column(Integer, ForeignKey("npcs.id", ondelete="CASCADE"), nullable=False)
    description = Column(Text, nullable=True)
    # Who made the link (gm/worlds/anchors.py): on a legend a player removes only their own. NULL = the GM's route, or
    # made before this was recorded.
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("event_id", "npc_id", name="uq_timeline_event_npc"),
    )

    def __repr__(self):
        return f"<TimelineEventNPC(event_id={self.event_id}, npc_id={self.npc_id})>"


class TimelineEventLocation(Base):
    __tablename__ = "timeline_event_locations"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("timeline_events.id", ondelete="CASCADE"), nullable=False, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), nullable=False)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("event_id", "location_id", name="uq_timeline_event_location"),
    )

    def __repr__(self):
        return f"<TimelineEventLocation(event_id={self.event_id}, location_id={self.location_id})>"
