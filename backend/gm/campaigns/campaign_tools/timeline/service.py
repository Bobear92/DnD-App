from sqlalchemy import case
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from typing import Dict, List, Optional

from .models import TimelineEvent, TimelineEventNPC, TimelineEventLocation
from .schemas import (
    EventCreate, EventUpdate,
    EventNPCAdd, EventLocationAdd,
    EraDate, EventNPCResponse, EventLocationResponse,
)
from gm.campaigns.models import Campaign
from gm.worlds.access import require_world_access, require_world_gm
from gm.campaigns.campaign_tools.calendar.models import CampaignCalendar, CalendarEra, CalendarMonth
from gm.campaigns.campaign_tools.calendar.service import era_to_absolute, absolute_to_era
from gm.campaigns.campaign_tools.npcs.models import NPC
from gm.worlds import visibility as vis  # a module import: visibility imports this package's models
from gm.worlds import revisions
from gm.campaigns.campaign_tools.locations.models import Location


# ── Auth helpers ──────────────────────────────────────────────────────────────

def _require_gm(db: Session, world_id: int, user_id: int) -> None:
    require_world_gm(db, world_id, user_id)


def _require_member(db: Session, world_id: int, user_id: int) -> str:
    """The caller's role in the world ('gm' | 'player'); 403 when they have none."""
    return require_world_access(db, world_id, user_id)


# ── Era date computation ──────────────────────────────────────────────────────

class EraDating:
    """A date (an absolute year + month + day) expressed in every era the reader may see — THE one place an event's,
    a session's or a character event's `era_dates` come from. Built once per request: one calendar load and one grant
    query, however many dates it formats.

    `user_id=None` (or role 'gm') formats for the GM: every era, each marked `is_shared`. A player gets only the eras
    shared with them (gm/worlds/visibility.py, type 'era').
    """

    def __init__(self, db: Session, world_id: int, user_id: Optional[int] = None, role: Optional[str] = "gm"):
        self.is_gm = user_id is None or role == "gm"
        cal = db.query(CampaignCalendar).filter(CampaignCalendar.world_id == world_id).first()
        self.eras: List[CalendarEra] = (
            db.query(CalendarEra).filter(CalendarEra.calendar_id == cal.id).order_by(CalendarEra.id).all()
            if cal else []
        )
        self.month_names: Dict[int, Optional[str]] = {
            m.order_index: m.name
            for m in (db.query(CalendarMonth).filter(CalendarMonth.calendar_id == cal.id).all() if cal else [])
        }
        self._shared = vis.shared_ids(db, world_id, "era") if self.is_gm else set()
        self._view: Optional["vis.ContentView"] = None if self.is_gm else vis.content_view(db, user_id, world_id, "era", role)

    def can_see(self, era_id: Optional[int]) -> bool:
        return era_id is not None and (self._view is None or self._view.can_see(era_id))

    def era_id(self, era_id: Optional[int]) -> Optional[int]:
        """An era id as the reader may see it: a hidden era is never named."""
        return era_id if self.can_see(era_id) else None

    def dates(self, absolute_year: Optional[int], month_order: Optional[int], day: Optional[int]) -> List[EraDate]:
        if absolute_year is None:
            return []
        month_name = self.month_names.get(month_order) if month_order is not None else None
        result = []
        for era in self.eras:
            if not self.can_see(era.id):
                continue
            # Only eras whose applicable range covers this year label it
            if era.era_start_absolute is not None and absolute_year < era.era_start_absolute:
                continue
            if era.era_end_absolute is not None and absolute_year > era.era_end_absolute:
                continue
            era_year = absolute_to_era(era, absolute_year)
            if era_year <= 0:
                continue  # no year 0 or negative years displayed
            result.append(EraDate(
                era_id=era.id,
                era_name=era.name,
                abbreviation=era.abbreviation,
                year=era_year,
                month_name=month_name,
                day=day,
                is_shared=(era.id in self._shared) if self.is_gm else None,
            ))
        return result


def _event_dict(event: TimelineEvent, dating: EraDating, view: "vis.ContentView", shared: Optional[set]) -> dict:
    """An event's fields as this reader may see them: unrevealed sections and gm_notes blanked (view.redact), a hidden
    era never named, and the GM's shared marker."""
    data = {c.name: getattr(event, c.name) for c in TimelineEvent.__table__.columns}
    data = view.redact(data, event.id)
    # Everything below reads the REDACTED dates: the start and the end are each a section a player may not have
    data["era_id"] = dating.era_id(data["era_id"])
    data["end_era_id"] = dating.era_id(data["end_era_id"])
    data["era_dates"] = dating.dates(data["absolute_year"], data["month_order"], data["day"])
    data["date_qualifier"] = data["date_qualifier"] or "on"
    data["is_shared"] = (event.id in shared) if shared is not None else None
    # Player editing (docs/tickets/player-legend-editing.md T4): whether this reader may edit it and — for a player —
    # exactly which fields (derived from the registry; update_event enforces the same set). Its creator may delete it
    # until someone else has changed it; the GM always may.
    data["can_edit"] = view.can_edit(event.id)
    data["editable_fields"] = None if view.is_gm else sorted(view.editable_fields(event.id))
    data["can_delete"] = view.is_gm or (
        event.created_by_user_id == view.user_id and view.can_see(event.id)
        and player_delete_refusal(view.db, event, view.user_id) is None)
    return data


def player_delete_refusal(db: Session, event: TimelineEvent, user_id: int) -> Optional[str]:
    """Why this player may not delete the event, or None: only its creator, and only until someone else — the GM or
    another player — has changed it (Robert, 2026-12-11; the same rule as a location)."""
    if event.created_by_user_id != user_id:
        return "Only the GM or the player who made this event can delete it"
    if revisions.edited_by_others(db, "timeline_event", event.id, user_id):
        return "Someone else has changed this event since you made it; ask the GM to delete it"
    return None


def quick_create_values(db: Session, world_id: int, values: dict, user_id: int, is_gm: bool) -> dict:
    """The quick-create hook for gm/worlds/anchors.py: an event made from a starting point is dated, and a player dates
    it only in an era shared with them (403 otherwise). Adds the computed absolute year."""
    if not is_gm:
        vis.content_view(db, user_id, world_id, "era", "player").require(values["era_id"])
    return {**values, "absolute_year": _resolve_absolute_year(db, world_id, values["era_id"], values["year"])}


def link_summary(db: Session, event: TimelineEvent, user_id: int, role: str) -> Optional[str]:
    """The event's date in the eras this reader may see ("12 AR · 1,412 DR"), for a starting point's list; None when
    its beginning is not shared with them."""
    if "start" not in vis.content_view(db, user_id, event.world_id, "timeline_event", role).sections(event.id):
        return None
    dates = EraDating(db, event.world_id, user_id, role).dates(event.absolute_year, event.month_order, event.day)
    text = " · ".join(f"{d.year:,} {d.abbreviation or d.era_name}" for d in dates)
    return f"{_QUALIFIER_PREFIX[event.date_qualifier]}{text}" if text else None


_START_DATE = ("era_id", "year", "month_order", "day", "date_qualifier")


def link_sort_key(event: TimelineEvent, view) -> tuple:
    """Where an event sits in a starting point's list: timeline order, as on the Timeline page (Robert, 2026-12-21 —
    not the order they were linked or their names). An undated event, or one whose beginning this reader may not see,
    comes after the dated ones by title, so its place never gives the hidden date away."""
    if event.absolute_year is None or "start" not in view.sections(event.id):
        return (1, event.title.lower(), event.id)
    rank = {"before": 0, "after": 2}.get(event.date_qualifier, 1)
    return (0, event.absolute_year, rank, event.month_order or 0, event.day or 0, event.position or 0, event.id)


# "Before 30,000 BBF" sorts ahead of every other event in 30,000 BBF, "After" behind them; "c." with "on".
_QUALIFIER_RANK = case((TimelineEvent.date_qualifier == "before", 0),
                       (TimelineEvent.date_qualifier == "after", 2), else_=1)
_QUALIFIER_PREFIX = {"on": "", "before": "Before ", "after": "After ", "around": "c. "}
_END_DATE = ("end_era_id", "end_year", "end_month_order", "end_day")


def _require_player_dating(db: Session, event: TimelineEvent, changes: dict, user_id: int, role: str) -> None:
    """A player never re-dates an event inside an era hidden from them: when they change any part of a date, its era
    (as it stands after the change) must be shared with them. require_editable has already refused naming a hidden
    era; this catches changing the year of an event whose era they cannot see."""
    era_view = vis.content_view(db, user_id, event.world_id, "era", role)
    for fields, era_field in ((_START_DATE, "era_id"), (_END_DATE, "end_era_id")):
        era_id = changes.get(era_field, getattr(event, era_field))
        if set(changes) & set(fields) and era_id is not None and not era_view.can_see(era_id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                detail="This event is dated in an era not shared with you; ask the GM to change it")


def _event_to_response(db: Session, event: TimelineEvent, user_id: int, role: str) -> dict:
    """An event with its era dates and the NPC / location links this reader may see."""
    view = vis.content_view(db, user_id, event.world_id, "timeline_event", role)
    dating = EraDating(db, event.world_id, user_id, role)
    shared = vis.shared_ids(db, event.world_id, "timeline_event", [event.id]) if view.is_gm else None
    data = _event_dict(event, dating, view, shared)
    data["npc_links"] = _npc_links(db, event.world_id, event.id, user_id, role)
    data["location_links"] = _location_links(db, event.world_id, event.id, user_id, role)
    return data


def _npc_links(db: Session, world_id: int, event_id: int, user_id: int, role: str) -> List[EventNPCResponse]:
    npc_view = vis.content_view(db, user_id, world_id, "npc", role)
    result = []
    for link in db.query(TimelineEventNPC).filter(TimelineEventNPC.event_id == event_id).all():
        npc = db.query(NPC).filter(NPC.id == link.npc_id).first()
        if npc and npc_view.can_see(npc.id):
            result.append(EventNPCResponse(
                id=link.id, event_id=link.event_id, npc_id=link.npc_id,
                npc_name=npc.name, description=link.description, created_at=link.created_at,
            ))
    return result


def _location_links(db: Session, world_id: int, event_id: int, user_id: int,
                    role: str) -> List[EventLocationResponse]:
    location_view = vis.content_view(db, user_id, world_id, "location", role)
    result = []
    for link in db.query(TimelineEventLocation).filter(TimelineEventLocation.event_id == event_id).all():
        loc = db.query(Location).filter(Location.id == link.location_id).first()
        if loc and location_view.can_see(loc.id):
            result.append(EventLocationResponse(
                id=link.id, event_id=link.event_id, location_id=link.location_id,
                location_name=loc.name, description=link.description, created_at=link.created_at,
            ))
    return result


# ── Timeline event CRUD ───────────────────────────────────────────────────────

def list_events(db: Session, world_id: int, user_id: int, location_id: Optional[int] = None,
                npc_id: Optional[int] = None) -> List[dict]:
    role = _require_member(db, world_id, user_id)
    view = vis.content_view(db, user_id, world_id, "timeline_event", role)

    # Filtering by an NPC or location the player cannot see would tell them which events link it (the filter is an
    # oracle for a hidden id), so it finds nothing (T2/T3 security reviews).
    if npc_id is not None and not vis.content_view(db, user_id, world_id, "npc", role).can_see(npc_id):
        return []
    if location_id is not None and not vis.content_view(db, user_id, world_id, "location", role).can_see(location_id):
        return []

    query = db.query(TimelineEvent).filter(TimelineEvent.world_id == world_id)
    visible = view.visible_ids()
    if visible is not None:
        query = query.filter(TimelineEvent.id.in_(visible))
    if location_id is not None:
        query = query.join(
            TimelineEventLocation,
            (TimelineEventLocation.event_id == TimelineEvent.id) &
            (TimelineEventLocation.location_id == location_id),
        )
    if npc_id is not None:
        query = query.join(
            TimelineEventNPC,
            (TimelineEventNPC.event_id == TimelineEvent.id) &
            (TimelineEventNPC.npc_id == npc_id),
        )
    events = query.order_by(
        TimelineEvent.absolute_year.asc().nullsfirst(),
        _QUALIFIER_RANK,
        TimelineEvent.month_order.asc().nullsfirst(),
        TimelineEvent.day.asc().nullsfirst(),
        TimelineEvent.position,
        TimelineEvent.id,
    ).all()

    dating = EraDating(db, world_id, user_id, role)
    shared = vis.shared_ids(db, world_id, "timeline_event") if view.is_gm else None
    result = [_event_dict(e, dating, view, shared) for e in events]
    if view.is_gm:
        sections = vis.shared_sections(db, world_id, "timeline_event")
        for data in result:
            data["shared_sections"] = sections.get(data["id"], [])
        return result
    # An event whose beginning is hidden must not give it away by its place in the list: those come first, by id.
    return sorted(result, key=lambda d: (1, 0) if d["absolute_year"] is not None else (0, d["id"]))


def get_event(db: Session, world_id: int, event_id: int, user_id: int) -> dict:
    role = _require_member(db, world_id, user_id)
    event = _get_event_or_404(db, world_id, event_id)
    vis.content_view(db, user_id, world_id, "timeline_event", role).require(event.id)
    return _event_to_response(db, event, user_id, role)


def _require_campaign_in_world(db: Session, world_id: int, campaign_id: int) -> None:
    if not db.query(Campaign.id).filter(Campaign.id == campaign_id, Campaign.world_id == world_id).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That campaign is not in this world")


def create_event(db: Session, world_id: int, data: EventCreate, user_id: int) -> dict:
    _require_gm(db, world_id, user_id)
    share_with = data.share_with_campaign_id
    if share_with is not None:
        _require_campaign_in_world(db, world_id, share_with)

    absolute_year = _resolve_absolute_year(db, world_id, data.era_id, data.year)
    end_absolute_year = _resolve_absolute_year(db, world_id, data.end_era_id, data.end_year)

    event = TimelineEvent(
        world_id=world_id,
        title=data.title,
        description=data.description,
        gm_notes=data.gm_notes,
        era_id=data.era_id,
        year=data.year,
        month_order=data.month_order,
        day=data.day,
        date_qualifier=data.date_qualifier,
        absolute_year=absolute_year,
        end_era_id=data.end_era_id,
        end_year=data.end_year,
        end_month_order=data.end_month_order,
        end_day=data.end_day,
        end_absolute_year=end_absolute_year,
        end_description=data.end_description,
    )
    db.add(event)
    db.flush()
    if share_with is not None:
        # Created from a link card with "share with this campaign" ticked: shared, all of it, with that campaign.
        vis.grant_everything(db, world_id, "timeline_event", event.id, "campaign", share_with)
    revisions.record_revision(db, "timeline_event", event, user_id)  # every save of world content is history
    db.commit()
    db.refresh(event)
    return _event_to_response(db, event, user_id, "gm")


def update_event(db: Session, world_id: int, event_id: int, data: EventUpdate, user_id: int) -> dict:
    """The GM, or a player the GM gave edit rights to (one they made from their character or legend gets them): they
    change only the title, the date and the sections they can see (visibility.require_editable), dating it only in eras
    shared with them. Every save is a revision."""
    role = _require_member(db, world_id, user_id)
    event = _get_event_or_404(db, world_id, event_id)
    view = vis.content_view(db, user_id, world_id, "timeline_event", role)
    seen = None if view.is_gm else _event_dict(event, EraDating(db, world_id, user_id, role), view, None)
    fields = vis.require_editable(view, event_id, data.model_dump(exclude_unset=True), seen)
    if not view.is_gm:
        _require_player_dating(db, event, fields, user_id, role)

    before = revisions.snapshot(event)
    for field, value in fields.items():
        setattr(event, field, value)

    # Recompute both absolute years in case era or year fields changed
    event.absolute_year = _resolve_absolute_year(db, world_id, event.era_id, event.year)
    event.end_absolute_year = _resolve_absolute_year(db, world_id, event.end_era_id, event.end_year)

    revisions.record_revision(db, "timeline_event", event, user_id, before)
    db.commit()
    db.refresh(event)
    return _event_to_response(db, event, user_id, role)


def reorder_events(db: Session, world_id: int, event_ids: List[int], user_id: int) -> List[dict]:
    """The GM orders the events of ONE date: all of them, in the new order (409 when the list is out of date, like
    organization members). Not a change to the events themselves, so it leaves no history."""
    _require_gm(db, world_id, user_id)
    first = _get_event_or_404(db, world_id, event_ids[0])
    if first.absolute_year is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="An event without a date has no order")
    same_date = {e.id: e for e in db.query(TimelineEvent).filter(
        TimelineEvent.world_id == world_id,
        TimelineEvent.absolute_year == first.absolute_year,
        TimelineEvent.date_qualifier == first.date_qualifier,
        TimelineEvent.month_order.is_not_distinct_from(first.month_order),
        TimelineEvent.day.is_not_distinct_from(first.day),
    ).all()}
    if sorted(event_ids) != sorted(same_date):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="The events of this date have changed: reload the page and try again")
    for position, event_id in enumerate(event_ids):
        same_date[event_id].position = position
    db.commit()
    return list_events(db, world_id, user_id)


def delete_event(db: Session, world_id: int, event_id: int, user_id: int) -> None:
    """The GM, or the player who made it while nobody else has changed it (a real delete: its history keeps the last
    text, readable by the GM)."""
    role = _require_member(db, world_id, user_id)
    event = _get_event_or_404(db, world_id, event_id)
    if role != "gm":
        vis.content_view(db, user_id, world_id, "timeline_event", role).require(event_id)
        refusal = player_delete_refusal(db, event, user_id)
        if refusal:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=refusal)
    vis.delete_grants(db, "timeline_event", event.id)
    db.delete(event)
    db.commit()


# ── NPC links ─────────────────────────────────────────────────────────────────

def add_npc_link(db: Session, world_id: int, event_id: int, data: EventNPCAdd, user_id: int) -> EventNPCResponse:
    _require_gm(db, world_id, user_id)
    event = _get_event_or_404(db, world_id, event_id)

    npc = db.query(NPC).filter(NPC.id == data.npc_id, NPC.world_id == world_id).first()
    if not npc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="NPC not found in this world")

    existing = db.query(TimelineEventNPC).filter(
        TimelineEventNPC.event_id == event.id,
        TimelineEventNPC.npc_id == data.npc_id,
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="NPC already linked to this event")

    link = TimelineEventNPC(event_id=event.id, npc_id=data.npc_id, description=data.description)
    db.add(link)
    db.commit()
    db.refresh(link)
    return EventNPCResponse(
        id=link.id, event_id=link.event_id, npc_id=link.npc_id,
        npc_name=npc.name, description=link.description, created_at=link.created_at,
    )


def remove_npc_link(db: Session, world_id: int, event_id: int, link_id: int, user_id: int) -> None:
    _require_gm(db, world_id, user_id)
    _get_event_or_404(db, world_id, event_id)
    link = db.query(TimelineEventNPC).filter(
        TimelineEventNPC.id == link_id,
        TimelineEventNPC.event_id == event_id,
    ).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="NPC link not found")
    db.delete(link)
    db.commit()


def list_npc_links(db: Session, world_id: int, event_id: int, user_id: int) -> List[EventNPCResponse]:
    role = _require_member(db, world_id, user_id)
    event = _get_event_or_404(db, world_id, event_id)
    vis.content_view(db, user_id, world_id, "timeline_event", role).require(event.id)
    return _npc_links(db, world_id, event.id, user_id, role)


# ── Location links ────────────────────────────────────────────────────────────

def add_location_link(
    db: Session, world_id: int, event_id: int, data: EventLocationAdd, user_id: int
) -> EventLocationResponse:
    _require_gm(db, world_id, user_id)
    event = _get_event_or_404(db, world_id, event_id)

    loc = db.query(Location).filter(Location.id == data.location_id, Location.world_id == world_id).first()
    if not loc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Location not found in this world")

    existing = db.query(TimelineEventLocation).filter(
        TimelineEventLocation.event_id == event.id,
        TimelineEventLocation.location_id == data.location_id,
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Location already linked to this event")

    link = TimelineEventLocation(event_id=event.id, location_id=data.location_id, description=data.description)
    db.add(link)
    db.commit()
    db.refresh(link)
    return EventLocationResponse(
        id=link.id, event_id=link.event_id, location_id=link.location_id,
        location_name=loc.name, description=link.description, created_at=link.created_at,
    )


def remove_location_link(db: Session, world_id: int, event_id: int, link_id: int, user_id: int) -> None:
    _require_gm(db, world_id, user_id)
    _get_event_or_404(db, world_id, event_id)
    link = db.query(TimelineEventLocation).filter(
        TimelineEventLocation.id == link_id,
        TimelineEventLocation.event_id == event_id,
    ).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Location link not found")
    db.delete(link)
    db.commit()


def list_location_links(
    db: Session, world_id: int, event_id: int, user_id: int
) -> List[EventLocationResponse]:
    role = _require_member(db, world_id, user_id)
    event = _get_event_or_404(db, world_id, event_id)
    vis.content_view(db, user_id, world_id, "timeline_event", role).require(event.id)
    return _location_links(db, world_id, event.id, user_id, role)


# ── Internal helpers ──────────────────────────────────────────────────────────

def _resolve_absolute_year(db: Session, world_id: int, era_id: Optional[int], year: Optional[int]) -> Optional[int]:
    """Compute absolute_year from era + year (None if either is absent).

    Any era id given must belong to THIS world's calendar, even when no year is set — an id from another world
    used to be accepted and stored (security follow-up, post-deploy T2).
    """
    if era_id is None:
        return None
    era = (
        db.query(CalendarEra)
        .join(CampaignCalendar, CalendarEra.calendar_id == CampaignCalendar.id)
        .filter(CalendarEra.id == era_id, CampaignCalendar.world_id == world_id)
        .first()
    )
    if not era:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Era not found")
    if year is None:
        return None
    return era_to_absolute(era, year)


def _get_event_or_404(db: Session, world_id: int, event_id: int) -> TimelineEvent:
    event = db.query(TimelineEvent).filter(
        TimelineEvent.id == event_id,
        TimelineEvent.world_id == world_id,
    ).first()
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Event {event_id} not found")
    return event
