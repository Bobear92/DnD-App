from typing import List, Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.orm import Session

from auth.models import User
from shared.database import get_db
from shared.dependencies import get_current_user, require_admin

from . import service
from .schemas import (
    FeedbackCreate, FeedbackListItem, FeedbackResponse, FeedbackScreenshots, FeedbackStatus, FeedbackSubmitted,
    FeedbackUpdate,
)

# Sending: any logged-in user. Reading and triage: the admin only (it cannot go to a GM — any user can be one).
router = APIRouter(prefix="/api/feedback", tags=["feedback"])
admin_router = APIRouter(prefix="/api/admin/feedback", tags=["feedback"])


@router.post("", response_model=FeedbackSubmitted, status_code=status.HTTP_201_CREATED)
def submit_feedback(data: FeedbackCreate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Send a bug report or suggestion. Links the sender cannot see are dropped; 429 past 10 an hour."""
    return service.submit_feedback(db, data, current_user)


@router.post("/{feedback_id}/screenshots", response_model=FeedbackScreenshots, status_code=status.HTTP_201_CREATED)
async def add_screenshot(feedback_id: int, file: UploadFile = File(...),
                         current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The sender attaches a screenshot to their own report: JPEG/PNG/WebP, 5 MB, at most 3 (400 past that)."""
    return await service.add_screenshot(db, feedback_id, file, current_user)


@admin_router.get("", response_model=List[FeedbackListItem])
def list_feedback(status_filter: Optional[FeedbackStatus] = Query(None, alias="status"),
                  _: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Every report, newest first; archived ('done') ones only when `?status=done`."""
    return service.list_feedback(db, status_filter)


@admin_router.get("/{feedback_id}", response_model=FeedbackResponse)
def get_feedback(feedback_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    """One report with its snapshot (the list carries only the snapshot's summary)."""
    return service.get_feedback(db, feedback_id)


@admin_router.patch("/{feedback_id}", response_model=FeedbackResponse)
def update_feedback(feedback_id: int, data: FeedbackUpdate,
                    _: User = Depends(require_admin), db: Session = Depends(get_db)):
    return service.update_feedback(db, feedback_id, data)


@admin_router.delete("/{feedback_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_feedback(feedback_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    service.delete_feedback(db, feedback_id)
