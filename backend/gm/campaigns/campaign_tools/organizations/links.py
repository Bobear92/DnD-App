"""The organizations linked to a location or an event, for that piece's own page (docs/systems/organizations.md).
Links are made and removed only from the organization, through gm/worlds/anchors.py."""
from typing import List

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

# A module, not names: visibility.py imports this package's models.
from gm.worlds import visibility as vis
from gm.worlds.access import require_world_access

from .models import Organization, OrganizationLocation, OrganizationTimelineEvent

# content type → the link's column naming the piece (the same tables as the "organization" row of anchors.ANCHORS)
LINK_COLUMNS = {"location": OrganizationLocation.location_id, "timeline_event": OrganizationTimelineEvent.event_id}


def list_linked_organizations(db: Session, world_id: int, content_type: str, content_id: int,
                              user_id: int) -> List[dict]:
    """By name, only the organizations this reader can see. 403 when they cannot see the piece itself."""
    role = require_world_access(db, world_id, user_id)
    spec = vis.get_type(content_type)
    if spec.world_of(db, content_id) != world_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{spec.label} not found in this world")
    vis.content_view(db, user_id, world_id, content_type, role).require(content_id)
    view = vis.content_view(db, user_id, world_id, "organization", role)
    column = LINK_COLUMNS[content_type]
    rows = (db.query(column.class_, Organization)
            .join(Organization, Organization.id == column.class_.organization_id)
            .filter(column == content_id, Organization.world_id == world_id)
            .order_by(Organization.name, Organization.id).all())
    shared = vis.shared_ids(db, world_id, "organization") if view.is_gm else set()
    out = []
    for row, org in rows:
        if not view.can_see(org.id):
            continue
        seen = view.redact({"org_type": org.org_type, "image_path": org.image_path}, org.id)
        out.append({
            "id": row.id, "description": row.description,
            "is_shared": (org.id in shared) if view.is_gm else None,
            "organization": {"id": org.id, "name": org.name, "org_type": seen["org_type"],
                             "image_path": seen["image_path"]},
        })
    return out
