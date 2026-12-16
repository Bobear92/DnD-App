from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func

from shared.database import Base


class Feedback(Base):
    """A bug report or suggestion sent from the app's Feedback button to the admin (docs/tickets/feedback-button.md).

    Deletion elsewhere stays hard, so a report must outlive what it is about: its world / campaign / character links are
    `SET NULL`, and the names it was sent with are kept as TEXT (`*_name`), so it still reads correctly after a delete.
    `context` is what the client captured (route, ids, version, viewport); `snapshot` is the on-screen record, built on
    the server (feedback T5). Archived = `status='done'`; Delete removes the row.
    """
    __tablename__ = "feedback"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    world_id = Column(Integer, ForeignKey("worlds.id", ondelete="SET NULL"), nullable=True, index=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True, index=True)
    character_id = Column(Integer, ForeignKey("characters.id", ondelete="SET NULL"), nullable=True, index=True)
    user_name = Column(String(200), nullable=False)
    world_name = Column(String(200), nullable=True)
    campaign_name = Column(String(200), nullable=True)
    character_name = Column(String(200), nullable=True)
    kind = Column(String(20), nullable=False)  # 'bug' | 'suggestion'
    message = Column(Text, nullable=False)
    context = Column(JSONB, nullable=False, server_default="{}")
    snapshot = Column(JSONB, nullable=True)  # {type, id, name, data} — see service.build_snapshot
    screenshots = Column(JSONB, nullable=False, server_default="[]")  # upload keys, uploads/feedback/<id>/ (≤ 3)
    status = Column(String(20), nullable=False, server_default="new", index=True)  # 'new' | 'seen' | 'done'
    admin_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    @property
    def snapshot_summary(self) -> dict | None:
        """What the snapshot is of, for the list (the data itself can be large: GET /api/admin/feedback/{id})."""
        if not self.snapshot:
            return None
        return {k: self.snapshot.get(k) for k in ("type", "id", "name")}

    def __repr__(self):
        return f"<Feedback(id={self.id}, kind='{self.kind}', status='{self.status}', user='{self.user_name}')>"
