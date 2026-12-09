"""Grants replace the location, map and pin visibility flags

World vs campaign T3 (docs/tickets/world-vs-campaign.md). The three `is_visible_to_players` columns are dropped and
NOTHING is shared in their place: everything starts hidden and the GM shares it again with the Sharing controls
(Robert, 2026-12-08: "the default for everything should be hidden" — an earlier draft shared every visible row with
every campaign of its world, which reached campaigns that never had it).

Not expand → contract: the T1 decision (Robert, 2026-12-08) lets this restructure rebuild in place.

Revision ID: d4f1a7c9e2b6
Revises: c8e2f4a6b1d3
Create Date: 2026-12-08
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'd4f1a7c9e2b6'
down_revision: Union[str, Sequence[str], None] = 'c8e2f4a6b1d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# content type -> table that carried the flag
_TABLES = {'location': 'locations', 'map': 'location_maps', 'pin': 'map_pins'}


def upgrade() -> None:
    for table in _TABLES.values():
        op.drop_column(table, 'is_visible_to_players')


def downgrade() -> None:
    for content_type, table in _TABLES.items():
        op.add_column(table, sa.Column('is_visible_to_players', sa.Boolean(), server_default=sa.false(),
                                       nullable=False))
        op.execute(f"""
            UPDATE {table} SET is_visible_to_players = TRUE
            WHERE id IN (SELECT content_id FROM content_grants
                         WHERE content_type = '{content_type}' AND section IS NULL)
        """)
        op.execute(f"DELETE FROM content_grants WHERE content_type = '{content_type}'")
