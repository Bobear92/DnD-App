from sqlalchemy.orm import Session
from fastapi import HTTPException, UploadFile, status
from typing import List, Optional, Tuple

from .models import (
    SessionNote, SessionNoteNPC, SessionNoteLocation,
    SessionNoteTimelineEvent, SessionNoteCharacter,
)
from .schemas import (
    SessionNoteCreate, SessionNoteUpdate,
    SessionNoteNPCAdd, SessionNoteNPCResponse,
    SessionNoteLocationAdd, SessionNoteLocationResponse,
    SessionNoteEventAdd, SessionNoteEventResponse,
    SessionNoteCharacterAdd, SessionNoteCharacterResponse,
    SessionImageResponse,
)
from shared.file_storage import (
    save_upload, delete_upload, delete_owned_upload, delete_upload_file, delete_upload_folder, SESSION_IMAGE, MUSIC,
)
from gm.campaigns.models import CampaignMember
from gm.campaigns.campaign_tools.timeline.service import EraDating, _resolve_absolute_year
from gm.worlds.access import world_of_campaign
from gm.campaigns.campaign_tools.npcs.models import NPC
# A module import, not names: visibility.py imports this package's models, so names would be a circular import.
from gm.worlds import visibility as vis
from gm.campaigns.campaign_tools.locations.models import Location
from gm.campaigns.campaign_tools.timeline.models import TimelineEvent
from players.characters.models import Character


# ── Auth helpers ──────────────────────────────────────────────────────────────

def _require_gm(db: Session, campaign_id: int, user_id: int) -> None:
    member = db.query(CampaignMember).filter(
        CampaignMember.campaign_id == campaign_id,
        CampaignMember.user_id == user_id,
        CampaignMember.role == "gm",
    ).first()
    if not member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the GM can perform this action")


def _require_member(db: Session, campaign_id: int, user_id: int) -> CampaignMember:
    member = db.query(CampaignMember).filter(
        CampaignMember.campaign_id == campaign_id,
        CampaignMember.user_id == user_id,
    ).first()
    if not member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You must be a member of this campaign")
    return member


def _reader_role(db: Session, campaign_id: int, user_id: int) -> str:
    """'gm' or 'player' for a member of this campaign (403 otherwise)."""
    return "gm" if _require_member(db, campaign_id, user_id).role == "gm" else "player"


def _require_readable(db: Session, campaign_id: int, session_id: int, user_id: int) -> Tuple[SessionNote, str]:
    """The session and the reader's role; 403 for a player it is not shared with (gm/worlds/visibility.py)."""
    role = _reader_role(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    vis.content_view(db, user_id, world_of_campaign(db, campaign_id), "session", role).require(session.id)
    return session, role


# ── Response builder ──────────────────────────────────────────────────────────

def _session_dict(session: SessionNote, world_id: int, view, dating: EraDating, shared: Optional[set]) -> dict:
    """A session's own fields as this reader may see them: unrevealed sections and gm_notes blanked (view.redact), a
    hidden era never named, and the GM's shared marker. Built from the row — the row itself is never changed."""
    data = {c.name: getattr(session, c.name) for c in SessionNote.__table__.columns}
    data = view.redact(data, session.id)
    data["world_id"] = world_id
    data["era_id"] = dating.era_id(session.era_id)
    data["era_dates"] = dating.dates(session.absolute_year, session.month_order, session.day)
    data["is_shared"] = (session.id in shared) if shared is not None else None
    return data


def _session_to_response(db: Session, session: SessionNote, user_id: int, role: str) -> dict:
    """A session with its era dates and the NPC / location / event / character links this reader may see."""
    world_id = world_of_campaign(db, session.campaign_id)
    view = vis.content_view(db, user_id, world_id, "session", role)
    dating = EraDating(db, world_id, user_id, role)
    shared = vis.shared_ids(db, world_id, "session", [session.id]) if view.is_gm else None
    data = _session_dict(session, world_id, view, dating, shared)
    data["npc_links"] = _npc_links(db, world_id, session.id, user_id, role)
    data["location_links"] = _location_links(db, world_id, session.id, user_id, role)
    data["event_links"] = _event_links(db, world_id, session.id, user_id, role)
    data["character_links"] = _character_links(db, world_id, session.id, user_id, role)
    return data


def _npc_links(db: Session, world_id: int, session_id: int, user_id: int, role: str) -> List[SessionNoteNPCResponse]:
    npc_view = vis.content_view(db, user_id, world_id, "npc", role)
    result = []
    for link in db.query(SessionNoteNPC).filter(SessionNoteNPC.session_id == session_id).all():
        npc = db.query(NPC).filter(NPC.id == link.npc_id).first()
        if npc and npc_view.can_see(npc.id):
            result.append(SessionNoteNPCResponse(
                id=link.id, session_id=link.session_id, npc_id=link.npc_id,
                npc_name=npc.name, description=link.description, created_at=link.created_at,
            ))
    return result


def _location_links(db: Session, world_id: int, session_id: int, user_id: int,
                    role: str) -> List[SessionNoteLocationResponse]:
    location_view = vis.content_view(db, user_id, world_id, "location", role)
    result = []
    for link in db.query(SessionNoteLocation).filter(SessionNoteLocation.session_id == session_id).all():
        loc = db.query(Location).filter(Location.id == link.location_id).first()
        if loc and location_view.can_see(loc.id):
            result.append(SessionNoteLocationResponse(
                id=link.id, session_id=link.session_id, location_id=link.location_id,
                location_name=loc.name, description=link.description, created_at=link.created_at,
            ))
    return result


def _event_links(db: Session, world_id: int, session_id: int, user_id: int, role: str) -> List[SessionNoteEventResponse]:
    event_view = vis.content_view(db, user_id, world_id, "timeline_event", role)
    result = []
    for link in db.query(SessionNoteTimelineEvent).filter(SessionNoteTimelineEvent.session_id == session_id).all():
        event = db.query(TimelineEvent).filter(TimelineEvent.id == link.event_id).first()
        if event and event_view.can_see(event.id):
            result.append(SessionNoteEventResponse(
                id=link.id, session_id=link.session_id, event_id=link.event_id,
                event_title=event.title, description=link.description, created_at=link.created_at,
            ))
    return result


def _character_links(db: Session, world_id: int, session_id: int, user_id: int,
                     role: str) -> List[SessionNoteCharacterResponse]:
    # A character shows when the player may see it: their own, or shared with them (grants, T6).
    char_view = vis.content_view(db, user_id, world_id, "character", role)
    result = []
    for link in db.query(SessionNoteCharacter).filter(SessionNoteCharacter.session_id == session_id).all():
        char = db.query(Character).filter(Character.id == link.character_id).first()
        if char and (char_view.can_see(char.id) or char.user_id == user_id):
            result.append(SessionNoteCharacterResponse(
                id=link.id, session_id=link.session_id, character_id=link.character_id,
                character_name=char.name, description=link.description, created_at=link.created_at,
            ))
    return result


# ── Session CRUD ──────────────────────────────────────────────────────────────

def list_sessions(
    db: Session, campaign_id: int, user_id: int,
    npc_id: Optional[int] = None,
    location_id: Optional[int] = None,
    event_id: Optional[int] = None,
) -> List[dict]:
    role = _reader_role(db, campaign_id, user_id)
    world_id = world_of_campaign(db, campaign_id)
    view = vis.content_view(db, user_id, world_id, "session", role)

    # Filtering by an NPC / location / event the player cannot see would tell them which sessions link it (an oracle
    # for a hidden id), so it finds nothing.
    for filter_id, content_type in ((npc_id, "npc"), (location_id, "location"), (event_id, "timeline_event")):
        if filter_id is not None and not vis.content_view(db, user_id, world_id, content_type, role).can_see(filter_id):
            return []

    query = db.query(SessionNote).filter(SessionNote.campaign_id == campaign_id)
    visible = view.visible_ids()
    if visible is not None:
        query = query.filter(SessionNote.id.in_(visible))
    if npc_id is not None:
        query = query.join(
            SessionNoteNPC,
            (SessionNoteNPC.session_id == SessionNote.id) &
            (SessionNoteNPC.npc_id == npc_id),
        )
    if location_id is not None:
        query = query.join(
            SessionNoteLocation,
            (SessionNoteLocation.session_id == SessionNote.id) &
            (SessionNoteLocation.location_id == location_id),
        )
    if event_id is not None:
        query = query.join(
            SessionNoteTimelineEvent,
            (SessionNoteTimelineEvent.session_id == SessionNote.id) &
            (SessionNoteTimelineEvent.event_id == event_id),
        )

    sessions = query.order_by(
        SessionNote.session_number.asc().nullslast(),
        SessionNote.real_world_date.asc().nullslast(),
        SessionNote.id.asc(),
    ).all()

    dating = EraDating(db, world_id, user_id, role)
    shared = vis.shared_ids(db, world_id, "session", [s.id for s in sessions]) if view.is_gm else None
    return [_session_dict(s, world_id, view, dating, shared) for s in sessions]


def get_session(db: Session, campaign_id: int, session_id: int, user_id: int) -> dict:
    session, role = _require_readable(db, campaign_id, session_id, user_id)
    return _session_to_response(db, session, user_id, role)


def create_session(db: Session, campaign_id: int, data: SessionNoteCreate, user_id: int) -> dict:
    _require_gm(db, campaign_id, user_id)
    world_id = world_of_campaign(db, campaign_id)
    absolute_year = _resolve_absolute_year(db, world_id, data.era_id, data.year)
    session = SessionNote(
        campaign_id=campaign_id,
        session_number=data.session_number,
        title=data.title,
        real_world_date=data.real_world_date,
        era_id=data.era_id,
        year=data.year,
        month_order=data.month_order,
        day=data.day,
        end_year=data.end_year,
        end_month_order=data.end_month_order,
        end_day=data.end_day,
        absolute_year=absolute_year,
        summary=data.summary,
        content=data.content,
        gm_notes=data.gm_notes,
        music_url=data.music_url,
        music_description=data.music_description,
    )
    db.add(session)
    db.flush()
    if data.share_with_campaign:
        vis.grant_everything(db, world_id, "session", session.id, "campaign", campaign_id)
    db.commit()
    db.refresh(session)
    return _session_to_response(db, session, user_id, "gm")


def update_session(db: Session, campaign_id: int, session_id: int, data: SessionNoteUpdate, user_id: int) -> dict:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)

    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(session, field, value)

    session.absolute_year = _resolve_absolute_year(db, world_of_campaign(db, campaign_id), session.era_id, session.year)

    db.commit()
    db.refresh(session)
    return _session_to_response(db, session, user_id, "gm")


def delete_session(db: Session, campaign_id: int, session_id: int, user_id: int) -> None:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    vis.delete_grants(db, "session", session_id)
    db.delete(session)
    db.commit()
    delete_upload_folder(SESSION_IMAGE, campaign_id, session_id)
    delete_upload_folder(MUSIC, "sessions", campaign_id, session_id)


# ── Image upload ──────────────────────────────────────────────────────────────

async def upload_image(
    db: Session, campaign_id: int, session_id: int, file: UploadFile, user_id: int
) -> SessionImageResponse:
    _require_gm(db, campaign_id, user_id)
    _get_session_or_404(db, campaign_id, session_id)
    image_path = await save_upload(file, SESSION_IMAGE, campaign_id, session_id)
    return SessionImageResponse(image_url=image_path)


def delete_image(
    db: Session, campaign_id: int, session_id: int, filename: str, user_id: int
) -> None:
    _require_gm(db, campaign_id, user_id)
    _get_session_or_404(db, campaign_id, session_id)
    if not delete_upload_file(SESSION_IMAGE, campaign_id, session_id, filename=filename):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")


# ── Music upload ──────────────────────────────────────────────────────────────

async def upload_music(
    db: Session, campaign_id: int, session_id: int, file: UploadFile, user_id: int
) -> SessionNote:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    delete_owned_upload(session.music_url, MUSIC, "sessions", campaign_id, session_id)
    session.music_url = await save_upload(file, MUSIC, "sessions", campaign_id, session_id)
    db.commit()
    db.refresh(session)
    return _session_to_response(db, session, user_id, "gm")


def delete_music(
    db: Session, campaign_id: int, session_id: int, user_id: int
) -> SessionNote:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    if session.music_url:
        delete_owned_upload(session.music_url, MUSIC, "sessions", campaign_id, session_id)
        session.music_url = None
        db.commit()
        db.refresh(session)
    return _session_to_response(db, session, user_id, "gm")


# ── NPC links ─────────────────────────────────────────────────────────────────

def list_npc_links(db: Session, campaign_id: int, session_id: int, user_id: int) -> List[SessionNoteNPCResponse]:
    _, role = _require_readable(db, campaign_id, session_id, user_id)
    return _npc_links(db, world_of_campaign(db, campaign_id), session_id, user_id, role)


def add_npc_link(db: Session, campaign_id: int, session_id: int, data: SessionNoteNPCAdd, user_id: int) -> SessionNoteNPCResponse:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    npc = db.query(NPC).filter(NPC.id == data.npc_id, NPC.world_id == world_of_campaign(db, campaign_id)).first()
    if not npc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="NPC not found in this world")
    existing = db.query(SessionNoteNPC).filter(
        SessionNoteNPC.session_id == session.id, SessionNoteNPC.npc_id == data.npc_id
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="NPC already linked to this session")
    link = SessionNoteNPC(session_id=session.id, npc_id=data.npc_id, description=data.description)
    db.add(link)
    db.commit()
    db.refresh(link)
    return SessionNoteNPCResponse(
        id=link.id, session_id=link.session_id, npc_id=link.npc_id,
        npc_name=npc.name, description=link.description, created_at=link.created_at,
    )


def remove_npc_link(db: Session, campaign_id: int, session_id: int, link_id: int, user_id: int) -> None:
    _require_gm(db, campaign_id, user_id)
    _get_session_or_404(db, campaign_id, session_id)
    link = db.query(SessionNoteNPC).filter(
        SessionNoteNPC.id == link_id, SessionNoteNPC.session_id == session_id
    ).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="NPC link not found")
    db.delete(link)
    db.commit()


# ── Location links ────────────────────────────────────────────────────────────

def list_location_links(db: Session, campaign_id: int, session_id: int, user_id: int) -> List[SessionNoteLocationResponse]:
    _, role = _require_readable(db, campaign_id, session_id, user_id)
    return _location_links(db, world_of_campaign(db, campaign_id), session_id, user_id, role)


def add_location_link(db: Session, campaign_id: int, session_id: int, data: SessionNoteLocationAdd, user_id: int) -> SessionNoteLocationResponse:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    loc = db.query(Location).filter(Location.id == data.location_id, Location.world_id == world_of_campaign(db, campaign_id)).first()
    if not loc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Location not found in this world")
    existing = db.query(SessionNoteLocation).filter(
        SessionNoteLocation.session_id == session.id, SessionNoteLocation.location_id == data.location_id
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Location already linked to this session")
    link = SessionNoteLocation(session_id=session.id, location_id=data.location_id, description=data.description)
    db.add(link)
    db.commit()
    db.refresh(link)
    return SessionNoteLocationResponse(
        id=link.id, session_id=link.session_id, location_id=link.location_id,
        location_name=loc.name, description=link.description, created_at=link.created_at,
    )


def remove_location_link(db: Session, campaign_id: int, session_id: int, link_id: int, user_id: int) -> None:
    _require_gm(db, campaign_id, user_id)
    _get_session_or_404(db, campaign_id, session_id)
    link = db.query(SessionNoteLocation).filter(
        SessionNoteLocation.id == link_id, SessionNoteLocation.session_id == session_id
    ).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Location link not found")
    db.delete(link)
    db.commit()


# ── Timeline event links ──────────────────────────────────────────────────────

def list_event_links(db: Session, campaign_id: int, session_id: int, user_id: int) -> List[SessionNoteEventResponse]:
    _, role = _require_readable(db, campaign_id, session_id, user_id)
    return _event_links(db, world_of_campaign(db, campaign_id), session_id, user_id, role)


def add_event_link(db: Session, campaign_id: int, session_id: int, data: SessionNoteEventAdd, user_id: int) -> SessionNoteEventResponse:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    event = db.query(TimelineEvent).filter(TimelineEvent.id == data.event_id, TimelineEvent.world_id == world_of_campaign(db, campaign_id)).first()
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Timeline event not found in this world")
    existing = db.query(SessionNoteTimelineEvent).filter(
        SessionNoteTimelineEvent.session_id == session.id, SessionNoteTimelineEvent.event_id == data.event_id
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Event already linked to this session")
    link = SessionNoteTimelineEvent(session_id=session.id, event_id=data.event_id, description=data.description)
    db.add(link)
    db.commit()
    db.refresh(link)
    return SessionNoteEventResponse(
        id=link.id, session_id=link.session_id, event_id=link.event_id,
        event_title=event.title, description=link.description, created_at=link.created_at,
    )


def remove_event_link(db: Session, campaign_id: int, session_id: int, link_id: int, user_id: int) -> None:
    _require_gm(db, campaign_id, user_id)
    _get_session_or_404(db, campaign_id, session_id)
    link = db.query(SessionNoteTimelineEvent).filter(
        SessionNoteTimelineEvent.id == link_id, SessionNoteTimelineEvent.session_id == session_id
    ).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event link not found")
    db.delete(link)
    db.commit()


# ── Character links ───────────────────────────────────────────────────────────

def list_character_links(db: Session, campaign_id: int, session_id: int, user_id: int) -> List[SessionNoteCharacterResponse]:
    _, role = _require_readable(db, campaign_id, session_id, user_id)
    return _character_links(db, world_of_campaign(db, campaign_id), session_id, user_id, role)


def add_character_link(db: Session, campaign_id: int, session_id: int, data: SessionNoteCharacterAdd, user_id: int) -> SessionNoteCharacterResponse:
    _require_gm(db, campaign_id, user_id)
    session = _get_session_or_404(db, campaign_id, session_id)
    char = db.query(Character).filter(Character.id == data.character_id, Character.campaign_id == campaign_id).first()
    if not char:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character not found in this campaign")
    existing = db.query(SessionNoteCharacter).filter(
        SessionNoteCharacter.session_id == session.id, SessionNoteCharacter.character_id == data.character_id
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Character already linked to this session")
    link = SessionNoteCharacter(session_id=session.id, character_id=data.character_id, description=data.description)
    db.add(link)
    db.commit()
    db.refresh(link)
    return SessionNoteCharacterResponse(
        id=link.id, session_id=link.session_id, character_id=link.character_id,
        character_name=char.name, description=link.description, created_at=link.created_at,
    )


def remove_character_link(db: Session, campaign_id: int, session_id: int, link_id: int, user_id: int) -> None:
    _require_gm(db, campaign_id, user_id)
    _get_session_or_404(db, campaign_id, session_id)
    link = db.query(SessionNoteCharacter).filter(
        SessionNoteCharacter.id == link_id, SessionNoteCharacter.session_id == session_id
    ).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Character link not found")
    db.delete(link)
    db.commit()


# ── Internal helpers ──────────────────────────────────────────────────────────

def _get_session_or_404(db: Session, campaign_id: int, session_id: int) -> SessionNote:
    session = db.query(SessionNote).filter(
        SessionNote.id == session_id,
        SessionNote.campaign_id == campaign_id,
    ).first()
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Session {session_id} not found")
    return session
