"""History of editable world content — every save, by anyone, of an NPC, a location or a timeline event
(docs/tickets/player-legend-editing.md). ONE table (`content_revisions`) and ONE helper for every type: a content
type's update calls `record_revision` after applying its changes, in the same transaction.

Players may read the history of a piece they can see (each version redacted exactly like the piece itself); only the
GM restores. History outlives the content (the GM can still read a deleted piece's last text) and goes with its world.
"""
import enum
from typing import List, Optional

from fastapi import HTTPException, status
from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session

from auth.models import User
from gm.worlds.access import require_world_access, require_world_gm
from gm.worlds.models import ContentRevision
from gm.worlds.visibility import ContentView, content_view, get_type

# Columns never written back by a restore.
_NOT_RESTORED = ("id", "world_id", "created_at", "updated_at", "created_by_user_id", "position")
# Bookkeeping: two snapshots differing only here are the same version. `position` is an event's place among others of
# its date — an arrangement of the page, not of what the event says.
_VOLATILE = ("updated_at", "position")


def snapshot(row) -> dict:
    """The whole row, JSON-ready (enums as their value)."""
    data = {}
    for col in row.__table__.columns:
        value = getattr(row, col.name)
        data[col.name] = value.value if isinstance(value, enum.Enum) else value
    return jsonable_encoder(data)


def _same(a: dict, b: dict) -> bool:
    strip = lambda d: {k: v for k, v in d.items() if k not in _VOLATILE}
    return strip(a) == strip(b)


def _require_history_type(content_type: str):
    spec = get_type(content_type)
    if not spec.player_editable:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"A {spec.label} has no history")
    return spec


def record_revision(db: Session, content_type: str, row, editor_user_id: Optional[int],
                    before: Optional[dict] = None) -> None:
    """Record the row as it is now (call after applying the changes; the caller commits). `before` is the row's
    snapshot from before this save: when the piece has no history yet (it predates history), that older version is
    recorded first, so the GM can always go back to it. Nothing is recorded when the save changed nothing."""
    _require_history_type(content_type)
    db.flush()
    after = snapshot(row)
    if before is not None and _same(before, after):
        return
    world_id = row.world_id
    if before is not None and not db.query(ContentRevision.id).filter(
            ContentRevision.content_type == content_type, ContentRevision.content_id == row.id).first():
        db.add(ContentRevision(world_id=world_id, content_type=content_type, content_id=row.id,
                               editor_user_id=None, snapshot=before))
    db.add(ContentRevision(world_id=world_id, content_type=content_type, content_id=row.id,
                           editor_user_id=editor_user_id, snapshot=after))


def edited_by_others(db: Session, content_type: str, content_id: int, creator_user_id: Optional[int]) -> bool:
    """Whether anyone but its creator has saved this piece (Robert, 2026-12-11: a player may delete what they made only
    until someone else — the GM or another player — has edited it). A restore counts: it is the GM's save."""
    return db.query(ContentRevision.id).filter(
        ContentRevision.content_type == content_type, ContentRevision.content_id == content_id,
        ContentRevision.editor_user_id.is_distinct_from(creator_user_id),
    ).first() is not None


def _player_snapshot(view: ContentView, content_id: int, data: dict, ref_views: dict) -> dict:
    out = view.redact(data, content_id)
    for field_name, ref_type in view.spec.references.items():
        ref = out.get(field_name)
        if ref is not None and not ref_views[ref_type].can_see(ref):
            out[field_name] = None
    return out


def list_revisions(db: Session, world_id: int, content_type: str, content_id: int, user_id: int) -> List[dict]:
    """Newest first. The GM sees every version (also of a deleted piece); a player who can see the piece sees each
    version as they would see the piece now — unshared sections, gm_notes and hidden references blanked."""
    spec = _require_history_type(content_type)
    role = require_world_access(db, world_id, user_id)
    view = content_view(db, user_id, world_id, content_type, role)
    if not view.is_gm:
        if spec.world_of(db, content_id) != world_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{spec.label} not found in this world")
        view.require(content_id)
    ref_views = {} if view.is_gm else {
        t: content_view(db, user_id, world_id, t, role) for t in set(spec.references.values())}

    rows = (db.query(ContentRevision)
            .filter(ContentRevision.world_id == world_id, ContentRevision.content_type == content_type,
                    ContentRevision.content_id == content_id)
            .order_by(ContentRevision.id.desc()).all())
    editor_ids = {r.editor_user_id for r in rows if r.editor_user_id is not None}
    names = {u.id: u.username for u in db.query(User).filter(User.id.in_(editor_ids))} if editor_ids else {}
    return [{
        "id": r.id,
        "editor_user_id": r.editor_user_id,
        "editor_name": names.get(r.editor_user_id) if r.editor_user_id is not None else None,
        "created_at": r.created_at,
        "snapshot": r.snapshot if view.is_gm else _player_snapshot(view, content_id, r.snapshot, ref_views),
    } for r in rows]


def restore_revision(db: Session, world_id: int, content_type: str, content_id: int, revision_id: int,
                     user_id: int) -> List[dict]:
    """GM only: write a version back onto the piece (a new revision, so the restore can itself be undone). Uploaded
    files are not restored, and a reference to a row that is gone is cleared. Returns the history."""
    spec = _require_history_type(content_type)
    require_world_gm(db, world_id, user_id)
    rev = db.query(ContentRevision).filter(
        ContentRevision.id == revision_id, ContentRevision.world_id == world_id,
        ContentRevision.content_type == content_type, ContentRevision.content_id == content_id).first()
    if not rev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")
    row = db.query(spec.model).filter(spec.model.id == content_id, spec.model.world_id == world_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"This {spec.label} was deleted; its history can be read but not restored")

    before = snapshot(row)
    skip = set(_NOT_RESTORED) | set(spec.file_fields)
    for col in row.__table__.columns:
        if col.name in skip or col.name not in rev.snapshot:
            continue
        value = rev.snapshot[col.name]
        ref_type = spec.references.get(col.name)
        if value is not None and ref_type is not None and get_type(ref_type).world_of(db, value) != world_id:
            value = None
        enum_class = getattr(col.type, "enum_class", None)
        if value is not None and enum_class is not None:
            value = enum_class(value)
        setattr(row, col.name, value)
    record_revision(db, content_type, row, user_id, before)
    db.commit()
    return list_revisions(db, world_id, content_type, content_id, user_id)
