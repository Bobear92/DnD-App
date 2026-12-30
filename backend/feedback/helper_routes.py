"""Routes for the feedback helper (docs/tickets/feedback-mcp.md), opened only by its key (helper_key.py).

Two read reports. The third marks one seen, which is the only thing the key can change.

Separate from the admin routes so a mistake here cannot weaken the admin login, and an admin login does not work here.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from shared.database import get_db

from . import service
from .helper_key import require_feedback_key
from .schemas import FeedbackStatus, HelperReport, HelperSeen, HelperSeenResult

# The key check is on the ROUTER, so a route added here cannot forget it.
helper_router = APIRouter(prefix="/api/feedback-helper", tags=["feedback"], dependencies=[Depends(require_feedback_key)])

MAX_ID = 2**31 - 1  # the column's integer type; a larger id would be a database error


@helper_router.get("/reports", response_model=List[HelperReport])
def list_reports(status_filter: Optional[FeedbackStatus] = Query(None, alias="status"), db: Session = Depends(get_db)):
    """Newest first; archived ('done') reports only when `?status=done`."""
    return [service.helper_report(r) for r in service.list_feedback(db, status_filter)]


@helper_router.get("/reports/{report_id}", response_model=HelperReport)
def get_report(report_id: int = Path(ge=1, le=MAX_ID), db: Session = Depends(get_db)):
    return service.helper_report(service.get_feedback(db, report_id))


@helper_router.post("/reports/{report_id}/seen", response_model=HelperSeenResult)
def mark_seen(data: HelperSeen, report_id: int = Path(ge=1, le=MAX_ID), db: Session = Depends(get_db)):
    """`new` -> `seen`, with the issue number added to the note. 409 for an archived report."""
    return service.mark_seen(db, report_id, data.issue_number)
