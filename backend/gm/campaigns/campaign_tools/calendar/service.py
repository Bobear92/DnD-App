from sqlalchemy.orm import Session
from sqlalchemy import text
from fastapi import HTTPException, status
from typing import List, Optional

from .models import CampaignCalendar, CalendarSeason, CalendarMonth, CalendarEra, CalendarWeekday, EraDirection
from .schemas import (
    CalendarCreate, CalendarUpdate,
    SeasonCreate, SeasonUpdate,
    MonthCreate, MonthUpdate,
    EraCreate, EraUpdate,
    WeekdayCreate, WeekdayUpdate,
    CalendarResponse,
)
from gm.campaigns.models import Campaign
from gm.worlds.access import is_campaign_member, require_world_access, require_world_gm
from gm.worlds import visibility as vis  # a module import: visibility imports this package's models


# ── Auth helpers ──────────────────────────────────────────────────────────────

def _require_gm(db: Session, world_id: int, user_id: int) -> None:
    require_world_gm(db, world_id, user_id)


def _require_member(db: Session, world_id: int, user_id: int) -> str:
    """The caller's role in the world ('gm' | 'player'); 403 when they have none."""
    return require_world_access(db, world_id, user_id)


# ── Era math ──────────────────────────────────────────────────────────────────

def era_to_absolute(era: CalendarEra, era_year: int) -> int:
    """Convert an era year to the absolute internal year."""
    if era.direction == EraDirection.ascending:
        return era_year + era.epoch_offset
    return era.epoch_offset - era_year


def absolute_to_era(era: CalendarEra, absolute_year: int) -> int:
    """Convert an absolute internal year to this era's year."""
    if era.direction == EraDirection.ascending:
        return absolute_year - era.epoch_offset
    return era.epoch_offset - absolute_year


def _compute_epoch_offset(
    db: Session,
    direction: EraDirection,
    anchor_era_id: Optional[int],
    anchor_era_year: Optional[int],
    anchor_this_year: Optional[int],
) -> int:
    """Compute epoch_offset from GM-provided anchor inputs.

    Ascending era:
      anchor = "anchor_era_year in ref era = anchor_this_year in this era"
      epoch_offset = ref_absolute(anchor_era_year) - anchor_this_year

    Descending era, same-year anchor (anchor_this_year provided):
      anchor = "anchor_era_year in ref era = anchor_this_year in this era"
      epoch_offset = ref_absolute(anchor_era_year) + anchor_this_year

    Descending era, transition anchor (anchor_this_year is None):
      year 1 of this era is the year immediately BEFORE anchor_era_year in the ref era.
      epoch_offset = ref_absolute(anchor_era_year)
      → era year 1 = epoch_offset - 1 = ref_absolute - 1 (one year before the transition)
    """
    if anchor_era_id is None:
        return 0  # primary era

    ref_era = db.query(CalendarEra).filter(CalendarEra.id == anchor_era_id).first()
    if not ref_era:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anchor era not found")

    ref_absolute = era_to_absolute(ref_era, anchor_era_year)

    if direction == EraDirection.ascending:
        if anchor_this_year is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="anchor_this_year is required for ascending eras",
            )
        return ref_absolute - anchor_this_year

    # Descending
    if anchor_this_year is None:
        # Transition anchor: year 1 of this era is the year before anchor_era_year
        return ref_absolute
    # Same-year anchor
    return ref_absolute + anchor_this_year


def _compute_era_range(
    direction: EraDirection,
    epoch_offset: int,
    era_oldest_year: Optional[int],
) -> tuple[Optional[int], Optional[int]]:
    """Return (era_start_absolute, era_end_absolute).

    Ascending: starts at year 1 (auto), ends at era_oldest_year if provided.
    Descending: starts at era_oldest_year if provided, ends at year 1 (auto).
    """
    if direction == EraDirection.ascending:
        start = epoch_offset + 1
        end = (epoch_offset + era_oldest_year) if era_oldest_year else None
        return start, end

    # Descending: year 1 is the newest (closest to transition), largest year is oldest
    end = epoch_offset - 1          # absolute year of era year 1
    start = (epoch_offset - era_oldest_year) if era_oldest_year else None
    return start, end


# ── Calendar CRUD ─────────────────────────────────────────────────────────────

_DATE_FIELDS = ("current_era_id", "current_year", "current_month_order", "current_day")


def get_calendar(db: Session, world_id: int, user_id: int, campaign_id: Optional[int] = None) -> CalendarResponse:
    role = _require_member(db, world_id, user_id)
    cal = _get_calendar_or_404(db, world_id)
    return _calendar_out(db, cal, user_id, role, campaign_id)


def _calendar_out(db: Session, cal: CampaignCalendar, user_id: int, role: str,
                  campaign_id: Optional[int]) -> CalendarResponse:
    """The calendar as this caller may see it, with the campaign's own date when read through a campaign address.

    A player gets only the eras shared with them, any era id pointing at a hidden one is cleared, and no gm_notes. Built on a
    response copy, never by mutating the ORM object — a mutated ORM row would be flushed back to the database by the
    next autoflush (security review, deploy T10).
    """
    resp = CalendarResponse.model_validate(_load_calendar(db, cal))
    update = {}
    campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first() if campaign_id is not None else None
    # A campaign's date is its own: a player of another campaign in the world does not learn it.
    if campaign is not None and (role == "gm" or is_campaign_member(db, campaign.id, user_id)):
        update.update({f: getattr(campaign, f) for f in _DATE_FIELDS})
    if role == "gm":
        shared = vis.shared_ids(db, cal.world_id, "era")
        update["eras"] = [e.model_copy(update={"is_shared": e.id in shared}) for e in resp.eras]
        return resp.model_copy(update=update)

    update["months"] = [m.model_copy(update={"gm_notes": None}) for m in resp.months]
    view = vis.content_view(db, user_id, cal.world_id, "era", role)
    visible = [e for e in resp.eras if view.can_see(e.id)]
    update["eras"] = [e if e.anchor_era_id is None or view.can_see(e.anchor_era_id)
                      else e.model_copy(update={"anchor_era_id": None}) for e in visible]
    if update.get("current_era_id") is not None and not view.can_see(update["current_era_id"]):
        update["current_era_id"] = None
    return resp.model_copy(update=update)


def create_calendar(db: Session, world_id: int, data: CalendarCreate, user_id: int,
                    campaign_id: Optional[int] = None) -> CalendarResponse:
    _require_gm(db, world_id, user_id)
    existing = db.query(CampaignCalendar).filter(CampaignCalendar.world_id == world_id).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A calendar already exists for this world")
    cal = CampaignCalendar(
        world_id=world_id,
        name=data.name,
        days_per_month=data.days_per_month,
        use_weeks=data.use_weeks,
        days_per_week=data.days_per_week,
    )
    db.add(cal)
    db.flush()  # get cal.id before creating children

    # Seed 4 default seasons
    season_names = ["Spring", "Summer", "Fall", "Winter"]
    seasons = []
    for i, name in enumerate(season_names, 1):
        s = CalendarSeason(calendar_id=cal.id, name=name, order_index=i)
        db.add(s)
        seasons.append(s)
    db.flush()  # get season IDs

    # Seed 12 default months (3 per season, no names)
    for i in range(1, 13):
        season_idx = (i - 1) // 3
        db.add(CalendarMonth(
            calendar_id=cal.id,
            name=None,
            order_index=i,
            season_id=seasons[season_idx].id,
        ))

    db.commit()
    db.refresh(cal)
    return _calendar_out(db, cal, user_id, "gm", campaign_id)


def update_calendar(db: Session, world_id: int, data: CalendarUpdate, user_id: int,
                    campaign_id: Optional[int] = None) -> CalendarResponse:
    _require_gm(db, world_id, user_id)
    cal = _get_calendar_or_404(db, world_id)
    raw = data.model_dump(exclude_unset=True)
    date = {f: raw.pop(f) for f in _DATE_FIELDS if f in raw}
    if date:
        if campaign_id is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                detail="A world has no current date — each campaign keeps its own. Set it inside a campaign.")
        era_id = date.get("current_era_id")
        if era_id is not None and not db.query(CalendarEra.id).filter(
                CalendarEra.id == era_id, CalendarEra.calendar_id == cal.id).first():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Era not found")
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        for field, value in date.items():
            setattr(campaign, field, value)
    for field, value in raw.items():
        setattr(cal, field, value)
    db.commit()
    db.refresh(cal)
    return _calendar_out(db, cal, user_id, "gm", campaign_id)


def _load_calendar(db: Session, cal: CampaignCalendar):
    """Attach seasons, months, and eras onto a calendar instance for response serialization."""
    cal.seasons = (
        db.query(CalendarSeason)
        .filter(CalendarSeason.calendar_id == cal.id)
        .order_by(CalendarSeason.order_index)
        .all()
    )
    cal.months = (
        db.query(CalendarMonth)
        .filter(CalendarMonth.calendar_id == cal.id)
        .order_by(CalendarMonth.order_index)
        .all()
    )
    cal.eras = (
        db.query(CalendarEra)
        .filter(CalendarEra.calendar_id == cal.id)
        .order_by(CalendarEra.id)
        .all()
    )
    cal.weekdays = (
        db.query(CalendarWeekday)
        .filter(CalendarWeekday.calendar_id == cal.id)
        .order_by(CalendarWeekday.order_index)
        .all()
    )
    return cal


# ── Season CRUD ───────────────────────────────────────────────────────────────

def create_season(db: Session, world_id: int, data: SeasonCreate, user_id: int) -> CalendarSeason:
    _require_gm(db, world_id, user_id)
    cal = _get_calendar_or_404(db, world_id)
    season = CalendarSeason(calendar_id=cal.id, name=data.name, order_index=data.order_index)
    db.add(season)
    db.commit()
    db.refresh(season)
    return season


def update_season(db: Session, world_id: int, season_id: int, data: SeasonUpdate, user_id: int) -> CalendarSeason:
    _require_gm(db, world_id, user_id)
    season = _get_season_or_404(db, world_id, season_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(season, field, value)
    db.commit()
    db.refresh(season)
    return season


def delete_season(db: Session, world_id: int, season_id: int, user_id: int) -> None:
    _require_gm(db, world_id, user_id)
    season = _get_season_or_404(db, world_id, season_id)
    db.delete(season)
    db.commit()


# ── Month CRUD ────────────────────────────────────────────────────────────────

def create_month(db: Session, world_id: int, data: MonthCreate, user_id: int) -> CalendarMonth:
    _require_gm(db, world_id, user_id)
    cal = _get_calendar_or_404(db, world_id)
    if data.season_id:
        _get_season_or_404(db, world_id, data.season_id)
    month = CalendarMonth(
        calendar_id=cal.id,
        season_id=data.season_id,
        name=data.name,
        description=data.description,
        gm_notes=data.gm_notes,
        order_index=data.order_index,
    )
    db.add(month)
    db.commit()
    db.refresh(month)
    return month


def update_month(db: Session, world_id: int, month_id: int, data: MonthUpdate, user_id: int) -> CalendarMonth:
    _require_gm(db, world_id, user_id)
    month = _get_month_or_404(db, world_id, month_id)
    if data.season_id:
        _get_season_or_404(db, world_id, data.season_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(month, field, value)
    db.commit()
    db.refresh(month)
    return month


def delete_month(db: Session, world_id: int, month_id: int, user_id: int) -> None:
    _require_gm(db, world_id, user_id)
    month = _get_month_or_404(db, world_id, month_id)
    db.delete(month)
    db.commit()


# ── Era CRUD ──────────────────────────────────────────────────────────────────

def create_era(db: Session, world_id: int, data: EraCreate, user_id: int) -> CalendarEra:
    _require_gm(db, world_id, user_id)
    cal = _get_calendar_or_404(db, world_id)

    existing_eras = db.query(CalendarEra).filter(CalendarEra.calendar_id == cal.id).count()
    is_primary = existing_eras == 0  # first era becomes primary

    if is_primary:
        if data.direction != "ascending" and data.direction.value != "ascending":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The primary (first) era must be ascending",
            )
        epoch_offset = 0
        anchor_era_id = None
        anchor_era_year = None
        anchor_this_year = None
    else:
        if data.anchor_era_id is None or data.anchor_era_year is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="anchor_era_id and anchor_era_year are required for non-primary eras",
            )
        # Verify anchor era belongs to this calendar
        anchor_era = db.query(CalendarEra).filter(
            CalendarEra.id == data.anchor_era_id,
            CalendarEra.calendar_id == cal.id,
        ).first()
        if not anchor_era:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anchor era not found in this calendar")

        epoch_offset = _compute_epoch_offset(
            db,
            data.direction if isinstance(data.direction, EraDirection) else EraDirection(data.direction),
            data.anchor_era_id,
            data.anchor_era_year,
            data.anchor_this_year,
        )
        anchor_era_id = data.anchor_era_id
        anchor_era_year = data.anchor_era_year
        anchor_this_year = data.anchor_this_year

    direction = data.direction if isinstance(data.direction, EraDirection) else EraDirection(data.direction)
    era_start_absolute, era_end_absolute = _compute_era_range(direction, epoch_offset, data.era_oldest_year)

    if data.is_current:
        # Clear is_current on all other eras in this calendar
        db.query(CalendarEra).filter(CalendarEra.calendar_id == cal.id).update({"is_current": False})

    era = CalendarEra(
        calendar_id=cal.id,
        name=data.name,
        abbreviation=data.abbreviation,
        description=data.description,
        direction=direction,
        is_primary=is_primary,
        epoch_offset=epoch_offset,
        anchor_era_id=anchor_era_id,
        anchor_era_year=anchor_era_year,
        anchor_this_year=anchor_this_year,
        era_start_absolute=era_start_absolute,
        era_end_absolute=era_end_absolute,
        is_current=data.is_current,
    )
    db.add(era)
    db.commit()
    db.refresh(era)
    return era


def update_era(db: Session, world_id: int, era_id: int, data: EraUpdate, user_id: int) -> CalendarEra:
    _require_gm(db, world_id, user_id)
    era = _get_era_or_404(db, world_id, era_id)

    if data.is_current is True:
        db.query(CalendarEra).filter(
            CalendarEra.calendar_id == era.calendar_id,
            CalendarEra.id != era_id,
        ).update({"is_current": False})

    raw = data.model_dump(exclude_unset=True)
    for field, value in {k: v for k, v in raw.items() if k != "era_oldest_year"}.items():
        setattr(era, field, value)

    if "era_oldest_year" in raw:
        start, end = _compute_era_range(era.direction, era.epoch_offset, raw["era_oldest_year"])
        era.era_start_absolute = start
        era.era_end_absolute = end

    db.commit()
    db.refresh(era)
    return era


def delete_era(db: Session, world_id: int, era_id: int, user_id: int) -> None:
    _require_gm(db, world_id, user_id)
    era = _get_era_or_404(db, world_id, era_id)
    if era.is_primary:
        other_count = db.query(CalendarEra).filter(
            CalendarEra.calendar_id == era.calendar_id,
            CalendarEra.id != era_id,
        ).count()
        if other_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete the primary era while other eras exist. Delete other eras first.",
            )
    db.execute(text("UPDATE timeline_events SET absolute_year = NULL WHERE era_id = :era_id"), {"era_id": era_id})
    vis.delete_grants(db, "era", era_id)
    db.delete(era)
    db.commit()


# ── Internal fetchers ─────────────────────────────────────────────────────────

def _get_calendar_or_404(db: Session, world_id: int) -> CampaignCalendar:
    cal = db.query(CampaignCalendar).filter(CampaignCalendar.world_id == world_id).first()
    if not cal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No calendar found for this world")
    return cal


def _get_season_or_404(db: Session, world_id: int, season_id: int) -> CalendarSeason:
    cal = _get_calendar_or_404(db, world_id)
    season = db.query(CalendarSeason).filter(
        CalendarSeason.id == season_id,
        CalendarSeason.calendar_id == cal.id,
    ).first()
    if not season:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Season {season_id} not found")
    return season


def _get_month_or_404(db: Session, world_id: int, month_id: int) -> CalendarMonth:
    cal = _get_calendar_or_404(db, world_id)
    month = db.query(CalendarMonth).filter(
        CalendarMonth.id == month_id,
        CalendarMonth.calendar_id == cal.id,
    ).first()
    if not month:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Month {month_id} not found")
    return month


def _get_era_or_404(db: Session, world_id: int, era_id: int) -> CalendarEra:
    cal = _get_calendar_or_404(db, world_id)
    era = db.query(CalendarEra).filter(
        CalendarEra.id == era_id,
        CalendarEra.calendar_id == cal.id,
    ).first()
    if not era:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Era {era_id} not found")
    return era


def _get_weekday_or_404(db: Session, world_id: int, weekday_id: int) -> CalendarWeekday:
    cal = _get_calendar_or_404(db, world_id)
    weekday = db.query(CalendarWeekday).filter(
        CalendarWeekday.id == weekday_id,
        CalendarWeekday.calendar_id == cal.id,
    ).first()
    if not weekday:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Weekday {weekday_id} not found")
    return weekday


# ── Weekday CRUD ──────────────────────────────────────────────────────────────

def create_weekday(db: Session, world_id: int, data: WeekdayCreate, user_id: int) -> CalendarWeekday:
    _require_gm(db, world_id, user_id)
    cal = _get_calendar_or_404(db, world_id)
    weekday = CalendarWeekday(calendar_id=cal.id, name=data.name, order_index=data.order_index)
    db.add(weekday)
    db.commit()
    db.refresh(weekday)
    return weekday


def update_weekday(db: Session, world_id: int, weekday_id: int, data: WeekdayUpdate, user_id: int) -> CalendarWeekday:
    _require_gm(db, world_id, user_id)
    weekday = _get_weekday_or_404(db, world_id, weekday_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(weekday, field, value)
    db.commit()
    db.refresh(weekday)
    return weekday


def delete_weekday(db: Session, world_id: int, weekday_id: int, user_id: int) -> None:
    _require_gm(db, world_id, user_id)
    weekday = _get_weekday_or_404(db, world_id, weekday_id)
    db.delete(weekday)
    db.commit()
