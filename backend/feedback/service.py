"""Feedback-button reports: any logged-in user sends one; only the admin reads, triages and deletes them.

A report names the world / campaign / character the sender was looking at, but only what the SENDER may see: each id
goes through that content's own access rule, and one that fails is dropped (the report is still accepted). The names
are copied as text, so the report reads correctly after its world or campaign is deleted (the FKs are SET NULL).

The SNAPSHOT is the record the page showed (T5), built here from ids the client names — never sent by the client — by
running the sender through that record's own GET service, so their permissions and that module's redaction apply. Then
`gm_notes` and `personal_notes` are stripped at any depth, whoever sent it. Screenshots (T4) are uploads under
uploads/feedback/<id>/, attached by the sender after the report is created; Delete removes them.
"""
import logging
import re

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from auth import rate_limit
from auth.models import User
from gm.campaigns.models import Campaign, CampaignMember
from gm.worlds.access import world_role
from gm.worlds.models import World
from gm.campaigns.campaign_tools.locations import service as locations_service
from gm.campaigns.campaign_tools.locations.schemas import LocationResponse
from gm.campaigns.campaign_tools.npcs import service as npcs_service
from gm.campaigns.campaign_tools.npcs.schemas import NPCResponse
from gm.campaigns.campaign_tools.organizations import service as organizations_service
from gm.campaigns.campaign_tools.organizations.schemas import OrganizationResponse
from gm.campaigns.campaign_tools.session_notes import service as sessions_service
from gm.campaigns.campaign_tools.session_notes.schemas import SessionNoteResponse
from players.characters import service as characters_service
from players.characters.schemas import CharacterResponse
from players.characters.service import readable_character
from shared.file_storage import FEEDBACK_IMAGE, delete_upload_folder, save_upload

from .models import Feedback
from .schemas import (
    MAX_MESSAGE, MAX_SCREENSHOTS, FeedbackCreate, FeedbackUpdate, HelperFailedRequest, HelperNames, HelperReport, HelperScriptError,
)

log = logging.getLogger(__name__)

# Never in a snapshot, whoever sent the report (the GM's own notes included): the admin is not the GM or the owner.
PRIVATE_KEYS = frozenset({"gm_notes", "personal_notes"})

THROTTLE_DETAIL = "You've sent a lot of feedback in the last hour — please try again later"


def _readable_campaign(db: Session, campaign_id: int, user_id: int) -> Campaign | None:
    """The campaign when the sender is in it (or GMs its world), else None."""
    campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if campaign is None:
        return None
    member = db.query(CampaignMember.id).filter(
        CampaignMember.campaign_id == campaign_id, CampaignMember.user_id == user_id).first()
    if member or world_role(db, campaign.world_id, user_id) == "gm":
        return campaign
    return None


def _readable_world(db: Session, world_id: int, user_id: int) -> World | None:
    if world_role(db, world_id, user_id) is None:
        return None
    return db.query(World).filter(World.id == world_id).first()


def strip_private(value):
    """`value` with every PRIVATE_KEYS key removed, at any depth."""
    if isinstance(value, dict):
        return {k: strip_private(v) for k, v in value.items() if k not in PRIVATE_KEYS}
    if isinstance(value, list):
        return [strip_private(v) for v in value]
    return value


def build_snapshot(db: Session, data: FeedbackCreate, user: User, world: World | None,
                   campaign: Campaign | None) -> dict | None:
    """The one record the page showed, as `user` reads it: {type, id, name, data}; None when there is none or they may
    not read it. Most specific first — an NPC, location, organization or session page also names its campaign / world in the URL.
    A location or organization is read in the report's resolved world and a session in its resolved campaign, never a client-sent one."""
    readers = []
    if data.npc_id:
        readers.append(("npc", data.npc_id, NPCResponse, "name",
                        lambda: npcs_service.get_npc_by_id(db, data.npc_id, user.id)))
    if data.location_id and world is not None:
        readers.append(("location", data.location_id, LocationResponse, "name",
                        lambda: locations_service.get_location_by_id(db, world.id, data.location_id, user.id)))
    if data.organization_id and world is not None:
        readers.append(("organization", data.organization_id, OrganizationResponse, "name",
                        lambda: organizations_service.get_organization(db, world.id, data.organization_id, user.id)))
    if data.session_id and campaign is not None:
        readers.append(("session", data.session_id, SessionNoteResponse, "title",
                        lambda: sessions_service.get_session(db, campaign.id, data.session_id, user.id)))
    if data.character_id:
        readers.append(("character", data.character_id, CharacterResponse, "name",
                        lambda: characters_service.get_character_by_id(data.character_id, user.id, False, db)))

    for kind, record_id, schema, name_field, read in readers:
        try:
            record = schema.model_validate(read()).model_dump(mode="json")
        except HTTPException:
            continue  # not theirs to see (or gone): no snapshot of it
        except Exception:  # a snapshot bug must never lose the report itself
            log.exception("feedback snapshot of %s %s failed", kind, record_id)
            db.rollback()
            continue
        return {"type": kind, "id": record_id, "name": record.get(name_field), "data": strip_private(record)}
    return None


def submit_feedback(db: Session, data: FeedbackCreate, user: User) -> Feedback:
    wait = rate_limit.FEEDBACK.retry_after(user.id)
    if wait:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=THROTTLE_DETAIL,
                            headers={"Retry-After": str(wait)})

    character = readable_character(db, data.character_id, user.id) if data.character_id else None
    campaign = _readable_campaign(db, data.campaign_id, user.id) if data.campaign_id else None
    if campaign is None and character is not None and not data.campaign_id:
        campaign = db.query(Campaign).filter(Campaign.id == character.campaign_id).first()
    if campaign is not None:
        world = db.query(World).filter(World.id == campaign.world_id).first()  # the campaign's world, whatever was sent
    else:
        world = _readable_world(db, data.world_id, user.id) if data.world_id else None

    report = Feedback(
        user_id=user.id, user_name=user.username,
        world_id=world.id if world else None, world_name=world.name if world else None,
        campaign_id=campaign.id if campaign else None, campaign_name=campaign.name if campaign else None,
        character_id=character.id if character else None, character_name=character.name if character else None,
        kind=data.kind, message=data.message, context=data.context, status="new",
        snapshot=build_snapshot(db, data, user, world, campaign), screenshots=[],
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    rate_limit.FEEDBACK.record(user.id)
    return report


def list_feedback(db: Session, status_filter: str | None = None) -> list[Feedback]:
    """Newest first. Archived ('done') reports are hidden unless asked for by status."""
    query = db.query(Feedback)
    if status_filter:
        query = query.filter(Feedback.status == status_filter)
    else:
        query = query.filter(Feedback.status != "done")
    return query.order_by(Feedback.created_at.desc(), Feedback.id.desc()).all()


def _get_or_404(db: Session, feedback_id: int) -> Feedback:
    report = db.query(Feedback).filter(Feedback.id == feedback_id).first()
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback not found")
    return report


def update_feedback(db: Session, feedback_id: int, data: FeedbackUpdate) -> Feedback:
    report = _get_or_404(db, feedback_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        if field == "status" and value is None:
            continue
        setattr(report, field, value)
    db.commit()
    db.refresh(report)
    return report


def mark_seen(db: Session, feedback_id: int, issue_number: int) -> Feedback:
    """The feedback helper's one write: `new` becomes `seen`, and the issue number goes on a line of its own at the end
    of the admin's note. An archived ('done') report is refused unchanged; the same number twice adds nothing."""
    # Locked, so two calls at once cannot each add a line to the same old note.
    report = db.query(Feedback).filter(Feedback.id == feedback_id).with_for_update().first()
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback not found")
    if report.status == "done":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This report is archived")
    line = f"GitHub issue #{issue_number}"
    note = report.admin_note or ""
    if line not in note.splitlines():
        note = f"{note}\n{line}" if note else line
        if len(note) > MAX_MESSAGE:  # the admin page's own limit: past it the note could no longer be edited there
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The note on this report is full")
        report.admin_note = note
    report.status = "seen"
    db.commit()
    db.refresh(report)
    return report


def get_feedback(db: Session, feedback_id: int) -> Feedback:
    return _get_or_404(db, feedback_id)


async def add_screenshot(db: Session, feedback_id: int, file: UploadFile, user: User) -> Feedback:
    """The SENDER attaches a screenshot to their own report (another user's is a 404), at most MAX_SCREENSHOTS."""
    report = db.query(Feedback).filter(Feedback.id == feedback_id, Feedback.user_id == user.id) \
        .with_for_update().first()
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback not found")
    if len(report.screenshots or []) >= MAX_SCREENSHOTS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"A report can have at most {MAX_SCREENSHOTS} screenshots")
    key = await save_upload(file, FEEDBACK_IMAGE, report.id)
    report.screenshots = [*(report.screenshots or []), key]  # a new list: JSONB is not mutation-tracked
    db.commit()
    db.refresh(report)
    return report


def delete_feedback(db: Session, feedback_id: int) -> None:
    report = _get_or_404(db, feedback_id)
    db.delete(report)
    db.commit()
    delete_upload_folder(FEEDBACK_IMAGE, feedback_id)  # after the commit: a failed delete keeps its files


# ── The feedback helper's view of a report ───────────────────────────────────────────────────────────────────────────
# `context` is whatever the sender's browser sent (any JSON up to 20 KB), so nothing in it is passed on as it is: known
# fields are picked out one by one, text is clipped, and a value of the wrong type becomes null.

MAX_CONTEXT_TEXT = 500
USER_ID_IN_PATH = re.compile(r"(/players/)[^/]+")
MAX_RECENT = 10  # what the app's own error log keeps (frontend lib/recentErrors.js)


def _text(value) -> str | None:
    return value[:MAX_CONTEXT_TEXT] if isinstance(value, str) else None


def _path(value) -> str | None:
    """An address without its query or fragment, and with the user id in it masked (DELETE …/players/{user_id})."""
    if not isinstance(value, str):
        return None
    return _text(USER_ID_IN_PATH.sub(r"\1{id}", re.split(r"[?#]", value, maxsplit=1)[0]))


def _dict(value) -> dict:
    return value if isinstance(value, dict) else {}


def _entries(value) -> list[dict]:
    return [e for e in value if isinstance(e, dict)][-MAX_RECENT:] if isinstance(value, list) else []


def helper_report(report: Feedback) -> HelperReport:
    context = _dict(report.context)
    recent = _dict(context.get("recent"))
    snapshot = _dict(report.snapshot)
    return HelperReport(
        id=report.id, kind=report.kind, message=report.message, status=report.status, created_at=report.created_at,
        page=_path(context.get("route")),
        app_version=_text(context.get("app_version")),
        screen_size=_text(context.get("screen")),
        window_size=_text(context.get("viewport")),
        browser=_text(context.get("user_agent")),
        failed_requests=[
            HelperFailedRequest(
                method=_text(e.get("method")), path=_path(e.get("path")), code=_text(e.get("code")), at=_text(e.get("at")),
                status=e["status"] if type(e.get("status")) is int else None)
            for e in _entries(recent.get("failed_requests"))
        ],
        script_errors=[
            HelperScriptError(source=_text(e.get("source")), message=_text(e.get("message")),
                              where=_text(e.get("where")), at=_text(e.get("at")))
            for e in _entries(recent.get("errors"))
        ],
        record_type=snapshot.get("type"),
        screenshot_count=len(report.screenshots or []),
        names=HelperNames(sender=report.user_name, world=report.world_name, campaign=report.campaign_name,
                          character=report.character_name, record=snapshot.get("name")),
    )
