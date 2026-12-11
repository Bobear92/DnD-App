"""who made a piece of world content; character location links

Player legends T3 (docs/tickets/player-legend-editing.md): a player creates world content from a starting point — their
own character or an NPC they can edit (gm/worlds/anchors.py). `created_by_user_id` on npcs, locations and
timeline_events says who made it (its creator or the GM may delete it); on `location_npcs` it says who made the link
(on an NPC starting point a player removes only their own links). `character_locations` links a location to a
character, as `character_npcs` / `character_timeline_events` already do for NPCs and events.

Additive only (nullable columns + a new table). Rollback-safe: the previous release ignores all of them. Production
holds no player data (Robert, 2026-12-11), so nothing is backfilled.

Revision ID: d8f2b4c6e1a3
Revises: c7e1a9d3f5b2
Create Date: 2026-12-11 14:30:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'd8f2b4c6e1a3'
down_revision: Union[str, Sequence[str], None] = 'c7e1a9d3f5b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_CREATOR_TABLES = ("npcs", "locations", "timeline_events", "location_npcs")


def upgrade() -> None:
    for table in _CREATOR_TABLES:
        op.add_column(table, sa.Column("created_by_user_id", sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_{table}_created_by_user_id", table, "users",
                              ["created_by_user_id"], ["id"], ondelete="SET NULL")
    op.create_table(
        "character_locations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("character_id", sa.Integer(), nullable=False),
        sa.Column("location_id", sa.Integer(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.ForeignKeyConstraint(["character_id"], ["characters.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["location_id"], ["locations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("character_id", "location_id", name="uq_character_location"),
    )
    op.create_index(op.f("ix_character_locations_id"), "character_locations", ["id"], unique=False)
    op.create_index(op.f("ix_character_locations_character_id"), "character_locations", ["character_id"],
                    unique=False)
    op.create_index(op.f("ix_character_locations_location_id"), "character_locations", ["location_id"],
                    unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_character_locations_location_id"), table_name="character_locations")
    op.drop_index(op.f("ix_character_locations_character_id"), table_name="character_locations")
    op.drop_index(op.f("ix_character_locations_id"), table_name="character_locations")
    op.drop_table("character_locations")
    for table in reversed(_CREATOR_TABLES):
        op.drop_constraint(f"fk_{table}_created_by_user_id", table, type_="foreignkey")
        op.drop_column(table, "created_by_user_id")
