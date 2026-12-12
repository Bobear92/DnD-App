"""who made a character's NPC link or an NPC-to-NPC relationship

Player legends T5 (docs/tickets/player-legend-editing.md): NPCs join the shared create path (gm/worlds/anchors.py). A
player removes a link only when it is their own AND the NPC is purely theirs, so both link tables of an NPC record who
made the link, as the location and timeline-event link tables already do.

Additive only (nullable columns). Rollback-safe: the previous release ignores them. Existing rows stay NULL (made before
this was recorded), which a player cannot remove; the GM can.

Revision ID: a5c9e3b7d1f4
Revises: f4b8d2a6c9e1
Create Date: 2026-12-12 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'a5c9e3b7d1f4'
down_revision: Union[str, Sequence[str], None] = 'f4b8d2a6c9e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLES = ("character_npcs", "npc_relationships")


def upgrade() -> None:
    for table in _TABLES:
        op.add_column(table, sa.Column("created_by_user_id", sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_{table}_created_by_user_id", table, "users",
                              ["created_by_user_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    for table in _TABLES:
        op.drop_constraint(f"fk_{table}_created_by_user_id", table, type_="foreignkey")
        op.drop_column(table, "created_by_user_id")
