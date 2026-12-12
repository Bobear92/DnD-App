"""who made a character's or an NPC's timeline-event link

Player legends T4 (docs/tickets/player-legend-editing.md): timeline events join the shared create path
(gm/worlds/anchors.py). A player removes a link only when it is their own AND the event is purely theirs, so both link
tables of a timeline event record who made the link, as `character_locations` and `location_npcs` already do.

Additive only (nullable columns). Rollback-safe: the previous release ignores them. Existing rows stay NULL (made before
this was recorded), which a player cannot remove; the GM can.

Revision ID: f4b8d2a6c9e1
Revises: e3a7c9d1f5b8
Create Date: 2026-12-11 19:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'f4b8d2a6c9e1'
down_revision: Union[str, Sequence[str], None] = 'e3a7c9d1f5b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLES = ("character_timeline_events", "timeline_event_npcs")


def upgrade() -> None:
    for table in _TABLES:
        op.add_column(table, sa.Column("created_by_user_id", sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_{table}_created_by_user_id", table, "users",
                              ["created_by_user_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    for table in _TABLES:
        op.drop_constraint(f"fk_{table}_created_by_user_id", table, type_="foreignkey")
        op.drop_column(table, "created_by_user_id")
