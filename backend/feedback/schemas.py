from datetime import datetime
from typing import Any, Literal, Optional

import json

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_MESSAGE = 5000
MAX_CONTEXT_BYTES = 20_000  # route, ids, version, viewport, recent errors (T5) — never a payload
MAX_SCREENSHOTS = 3

FeedbackKind = Literal["bug", "suggestion"]
FeedbackStatus = Literal["new", "seen", "done"]


class FeedbackCreate(BaseModel):
    """What the Feedback dialog sends. The ids are checked against the sender's access and the names resolved on the
    server — a link the sender cannot see is dropped, never trusted."""
    kind: FeedbackKind
    message: str = Field(..., min_length=1, max_length=MAX_MESSAGE)
    world_id: Optional[int] = None
    campaign_id: Optional[int] = None
    character_id: Optional[int] = None
    # The record the page shows, for the server-built snapshot (only one is used: npc, location,
    # organization, session, character).
    npc_id: Optional[int] = None
    location_id: Optional[int] = None
    organization_id: Optional[int] = None
    session_id: Optional[int] = None
    context: dict[str, Any] = Field(default_factory=dict)

    @field_validator("context")
    @classmethod
    def _context_is_small(cls, value: dict) -> dict:
        if len(json.dumps(value, default=str)) > MAX_CONTEXT_BYTES:
            raise ValueError(f"context is larger than {MAX_CONTEXT_BYTES} bytes")
        return value


class FeedbackUpdate(BaseModel):
    """Admin triage: the status and a private note."""
    status: Optional[FeedbackStatus] = None
    admin_note: Optional[str] = Field(None, max_length=MAX_MESSAGE)


class FeedbackSubmitted(BaseModel):
    """The sender's receipt — never the admin's fields."""
    id: int
    kind: str
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class FeedbackListItem(BaseModel):
    id: int
    user_id: int
    user_name: str
    world_id: Optional[int] = None
    world_name: Optional[str] = None
    campaign_id: Optional[int] = None
    campaign_name: Optional[str] = None
    character_id: Optional[int] = None
    character_name: Optional[str] = None
    kind: str
    message: str
    context: dict[str, Any] = Field(default_factory=dict)
    screenshots: list[str] = Field(default_factory=list)
    snapshot_summary: Optional[dict[str, Any]] = None  # {type, id, name}; the data is on GET /{id}
    status: str
    admin_note: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class FeedbackScreenshots(BaseModel):
    """The sender's receipt for an attached screenshot."""
    id: int
    screenshots: list[str]

    model_config = ConfigDict(from_attributes=True)


class FeedbackResponse(FeedbackListItem):
    snapshot: Optional[dict[str, Any]] = None


# ── What the feedback helper gets (helper_routes.py) ─────────────────────────────────────────────────────────────────
# Its own shape, not a subclass of the admin's: a field added for the admin must never reach the helper by accident.
# Never here: snapshot.data, admin_note, user ids, screenshot links.

class HelperFailedRequest(BaseModel):
    method: Optional[str] = None
    path: Optional[str] = None
    status: Optional[int] = None
    code: Optional[str] = None
    at: Optional[str] = None


class HelperScriptError(BaseModel):
    source: Optional[str] = None
    message: Optional[str] = None
    where: Optional[str] = None
    at: Optional[str] = None


class HelperNames(BaseModel):
    """The names stored on the report. The helper needs them to keep them OUT of GitHub issues."""
    sender: str
    world: Optional[str] = None
    campaign: Optional[str] = None
    character: Optional[str] = None
    record: Optional[str] = None


class HelperSeen(BaseModel):
    """All the helper may say when it marks a report seen. The app writes the note itself, so no text comes in."""
    issue_number: int = Field(..., strict=True, ge=1, le=2**31 - 1)

    model_config = ConfigDict(extra="forbid")


class HelperSeenResult(BaseModel):
    id: int
    status: str

    model_config = ConfigDict(from_attributes=True)


class HelperReport(BaseModel):
    id: int
    kind: str
    message: str
    status: str
    created_at: Optional[datetime] = None
    page: Optional[str] = None  # the address without its query
    app_version: Optional[str] = None
    screen_size: Optional[str] = None
    window_size: Optional[str] = None
    browser: Optional[str] = None
    failed_requests: list[HelperFailedRequest]
    script_errors: list[HelperScriptError]
    record_type: Optional[str] = None
    screenshot_count: int
    names: HelperNames
