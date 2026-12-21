import enum
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.sql import func
from shared.database import Base


class EraDirection(enum.Enum):
    ascending = "ascending"
    descending = "descending"


class CampaignCalendar(Base):
    __tablename__ = "campaign_calendars"

    id = Column(Integer, primary_key=True, index=True)
    world_id = Column(Integer, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    name = Column(String(200), nullable=False, default="Campaign Calendar")
    days_per_month = Column(Integer, nullable=False, default=30)
    use_weeks = Column(Boolean, nullable=False, default=False)
    days_per_week = Column(Integer, nullable=True)
    # No current date here: each campaign keeps its own "today" on this shared calendar (campaigns.current_*).
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<CampaignCalendar(id={self.id}, world_id={self.world_id}, name='{self.name}')>"


class CalendarSeason(Base):
    __tablename__ = "calendar_seasons"

    id = Column(Integer, primary_key=True, index=True)
    calendar_id = Column(Integer, ForeignKey("campaign_calendars.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    order_index = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<CalendarSeason(id={self.id}, name='{self.name}', order_index={self.order_index})>"


class CalendarMonth(Base):
    __tablename__ = "calendar_months"

    id = Column(Integer, primary_key=True, index=True)
    calendar_id = Column(Integer, ForeignKey("campaign_calendars.id", ondelete="CASCADE"), nullable=False, index=True)
    season_id = Column(Integer, ForeignKey("calendar_seasons.id", ondelete="SET NULL"), nullable=True)
    name = Column(String(200), nullable=True)
    description = Column(Text, nullable=True)  # every member of the world reads it, like the name
    gm_notes = Column(Text, nullable=True)     # GM only: stripped in service._calendar_out
    order_index = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<CalendarMonth(id={self.id}, name='{self.name}', order_index={self.order_index})>"


class CalendarEra(Base):
    __tablename__ = "calendar_eras"

    id = Column(Integer, primary_key=True, index=True)
    calendar_id = Column(Integer, ForeignKey("campaign_calendars.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    abbreviation = Column(String(20), nullable=False)
    description = Column(Text, nullable=True)
    direction = Column(SQLEnum(EraDirection), nullable=False, default=EraDirection.ascending)
    is_primary = Column(Boolean, nullable=False, default=False)
    # Epoch offset: stored for conversion math.
    # Ascending:  absolute = era_year + epoch_offset
    # Descending: absolute = epoch_offset - era_year
    epoch_offset = Column(Integer, nullable=False, default=0)
    # Anchor inputs stored for future editing/reference
    anchor_era_id = Column(Integer, ForeignKey("calendar_eras.id", ondelete="SET NULL"), nullable=True)
    anchor_era_year = Column(Integer, nullable=True)
    anchor_this_year = Column(Integer, nullable=True)  # None = transition anchor for descending eras
    # Absolute year range where this era's label applies to events
    era_start_absolute = Column(Integer, nullable=True)  # null = from the beginning of time
    era_end_absolute = Column(Integer, nullable=True)    # null = no defined end
    is_current = Column(Boolean, nullable=False, default=False)
    # What a player sees of an era is decided by grants (gm/worlds/visibility.py, type 'era').
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<CalendarEra(id={self.id}, name='{self.name}', abbr='{self.abbreviation}')>"


class CalendarWeekday(Base):
    __tablename__ = "calendar_weekdays"

    id = Column(Integer, primary_key=True, index=True)
    calendar_id = Column(Integer, ForeignKey("campaign_calendars.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    order_index = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<CalendarWeekday(id={self.id}, name='{self.name}', order_index={self.order_index})>"
