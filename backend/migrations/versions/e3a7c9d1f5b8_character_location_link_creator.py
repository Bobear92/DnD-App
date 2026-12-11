"""who made a character's location link

Robert, 2026-12-11: a player removes a link only when it is their own AND the location is purely theirs (and then the
location is deleted). `character_locations.created_by_user_id` records who made the link, as `location_npcs` already
does (gm/worlds/anchors.py).

Additive only (a nullable column). Rollback-safe: the previous release ignores it. Existing rows stay NULL (made before
this was recorded), which a player cannot remove; the GM can.

Revision ID: e3a7c9d1f5b8
Revises: d8f2b4c6e1a3
Create Date: 2026-12-11 17:30:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'e3a7c9d1f5b8'
down_revision: Union[str, Sequence[str], None] = 'd8f2b4c6e1a3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("character_locations", sa.Column("created_by_user_id", sa.Integer(), nullable=True))
    op.create_foreign_key("fk_character_locations_created_by_user_id", "character_locations", "users",
                          ["created_by_user_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    op.drop_constraint("fk_character_locations_created_by_user_id", "character_locations", type_="foreignkey")
    op.drop_column("character_locations", "created_by_user_id")
