from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from typing import List

from shared.database import get_db
from shared.dependencies import get_current_user
from gm.worlds.access import scope_world_id
from auth.models import User
from .schemas import (
    CalendarCreate, CalendarUpdate, CalendarResponse,
    SeasonCreate, SeasonUpdate, SeasonResponse,
    MonthCreate, MonthUpdate, MonthResponse,
    EraCreate, EraUpdate, EraVisibilityUpdate, EraResponse,
    WeekdayCreate, WeekdayUpdate, WeekdayResponse,
)
from . import service

router = APIRouter(
    tags=["GM Campaign Tools - Calendar"],
)


# ── Calendar ──────────────────────────────────────────────────────────────────

@router.post("", response_model=CalendarResponse, status_code=status.HTTP_201_CREATED)
def create_calendar(
    data: CalendarCreate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.create_calendar(db, world, data, current_user.id)


@router.get("", response_model=CalendarResponse)
def get_calendar(
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.get_calendar(db, world, current_user.id)


@router.put("", response_model=CalendarResponse)
def update_calendar(
    data: CalendarUpdate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.update_calendar(db, world, data, current_user.id)


# ── Seasons ───────────────────────────────────────────────────────────────────

@router.post("/seasons", response_model=SeasonResponse, status_code=status.HTTP_201_CREATED)
def create_season(
    data: SeasonCreate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.create_season(db, world, data, current_user.id)


@router.put("/seasons/{season_id}", response_model=SeasonResponse)
def update_season(
    season_id: int,
    data: SeasonUpdate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.update_season(db, world, season_id, data, current_user.id)


@router.delete("/seasons/{season_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_season(
    season_id: int,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    service.delete_season(db, world, season_id, current_user.id)


# ── Months ────────────────────────────────────────────────────────────────────

@router.post("/months", response_model=MonthResponse, status_code=status.HTTP_201_CREATED)
def create_month(
    data: MonthCreate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.create_month(db, world, data, current_user.id)


@router.put("/months/{month_id}", response_model=MonthResponse)
def update_month(
    month_id: int,
    data: MonthUpdate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.update_month(db, world, month_id, data, current_user.id)


@router.delete("/months/{month_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_month(
    month_id: int,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    service.delete_month(db, world, month_id, current_user.id)


# ── Eras ──────────────────────────────────────────────────────────────────────

@router.post("/eras", response_model=EraResponse, status_code=status.HTTP_201_CREATED)
def create_era(
    data: EraCreate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.create_era(db, world, data, current_user.id)


@router.put("/eras/{era_id}", response_model=EraResponse)
def update_era(
    era_id: int,
    data: EraUpdate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.update_era(db, world, era_id, data, current_user.id)


@router.delete("/eras/{era_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_era(
    era_id: int,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    service.delete_era(db, world, era_id, current_user.id)


@router.patch("/eras/{era_id}/visibility", response_model=EraResponse)
def update_era_visibility(
    era_id: int,
    data: EraVisibilityUpdate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.update_era_visibility(db, world, era_id, data, current_user.id)


# ── Weekdays ──────────────────────────────────────────────────────────────────

@router.post("/weekdays", response_model=WeekdayResponse, status_code=status.HTTP_201_CREATED)
def create_weekday(
    data: WeekdayCreate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.create_weekday(db, world, data, current_user.id)


@router.put("/weekdays/{weekday_id}", response_model=WeekdayResponse)
def update_weekday(
    weekday_id: int,
    data: WeekdayUpdate,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return service.update_weekday(db, world, weekday_id, data, current_user.id)


@router.delete("/weekdays/{weekday_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_weekday(
    weekday_id: int,
    world: int = Depends(scope_world_id),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    service.delete_weekday(db, world, weekday_id, current_user.id)
