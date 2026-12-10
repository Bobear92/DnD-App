"""Grants replace the character visibility flag

World vs campaign T6 (docs/tickets/world-vs-campaign.md).

`characters.is_visible_to_players` is dropped and NOTHING is shared in its place (Robert, 2026-12-08: everything
starts hidden; the GM shares again with the Visibility control). A character's sharing belongs to the character
(content type 'character'), so it travels with it when the GM moves it to another campaign of the world.

Not expand → contract: the T1 decision (Robert, 2026-12-08) lets this restructure rebuild in place.

Revision ID: a2c4e6f8b0d1
Revises: f1b3c5d7e9a2
Create Date: 2026-12-09
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'a2c4e6f8b0d1'
down_revision: Union[str, Sequence[str], None] = 'f1b3c5d7e9a2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column('characters', 'is_visible_to_players')


def downgrade() -> None:
    op.add_column('characters', sa.Column('is_visible_to_players', sa.Boolean(), server_default=sa.false(),
                                          nullable=False))
    op.execute("""
        UPDATE characters SET is_visible_to_players = TRUE
        WHERE id IN (SELECT content_id FROM content_grants WHERE content_type = 'character' AND section IS NULL)
    """)
