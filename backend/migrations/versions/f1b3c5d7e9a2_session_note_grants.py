"""Grants replace the session-note visibility flag

World vs campaign T5 (docs/tickets/world-vs-campaign.md).

`session_notes.is_visible_to_players` is dropped and NOTHING is shared in its place (Robert, 2026-12-08: everything
starts hidden; the GM shares again with the Sharing controls). A session note is shared with its own campaign or that
campaign's players only (content type 'session').

Not expand → contract: the T1 decision (Robert, 2026-12-08) lets this restructure rebuild in place.

Revision ID: f1b3c5d7e9a2
Revises: e5a2b8c1d9f3
Create Date: 2026-12-09
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'f1b3c5d7e9a2'
down_revision: Union[str, Sequence[str], None] = 'e5a2b8c1d9f3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column('session_notes', 'is_visible_to_players')


def downgrade() -> None:
    op.add_column('session_notes', sa.Column('is_visible_to_players', sa.Boolean(), server_default=sa.false(),
                                             nullable=False))
    op.execute("""
        UPDATE session_notes SET is_visible_to_players = TRUE
        WHERE id IN (SELECT content_id FROM content_grants WHERE content_type = 'session' AND section IS NULL)
    """)
