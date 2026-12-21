"""timeline event start and end sections

Revision ID: 72c7762da20c
Revises: 7b6296ea5560
Create Date: 2026-12-21 15:01:34.081344

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '72c7762da20c'
down_revision: Union[str, Sequence[str], None] = '7b6296ea5560'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# An event's start and end dates used to belong to the piece; they are now two sections (gm/worlds/visibility.py).
# Whoever an event is shared with today sees both, so they get both: nobody's view changes until the GM unticks one.
def upgrade() -> None:
    for section in ("start", "end"):
        op.execute(f"""
            INSERT INTO content_grants
                (world_id, content_type, content_id, section, grantee_type, grantee_id, can_edit, created_at)
            SELECT p.world_id, p.content_type, p.content_id, '{section}', p.grantee_type, p.grantee_id, false, now()
            FROM content_grants p
            WHERE p.content_type = 'timeline_event' AND p.section IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM content_grants s
                WHERE s.content_type = p.content_type AND s.content_id = p.content_id AND s.section = '{section}'
                  AND s.grantee_type = p.grantee_type AND s.grantee_id = p.grantee_id)
        """)


def downgrade() -> None:
    op.execute("DELETE FROM content_grants WHERE content_type = 'timeline_event' AND section IN ('start', 'end')")
