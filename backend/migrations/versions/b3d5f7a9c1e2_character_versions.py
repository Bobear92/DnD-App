"""A moved character leaves an older, frozen version behind

World vs campaign T6 (docs/tickets/world-vs-campaign.md). Moving a character COPIES it (Robert, 2026-12-09): the copy
lives in the new campaign; the original stays in its campaign frozen (read-only until the GM unfreezes it) and points
at its newer version.

Revision ID: b3d5f7a9c1e2
Revises: a2c4e6f8b0d1
Create Date: 2026-12-09
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'b3d5f7a9c1e2'
down_revision: Union[str, Sequence[str], None] = 'a2c4e6f8b0d1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('characters', sa.Column('is_frozen', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column('characters', sa.Column('superseded_by_id', sa.Integer(), nullable=True))
    op.add_column('characters', sa.Column('superseded_at', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key('fk_characters_superseded_by_id', 'characters', 'characters', ['superseded_by_id'], ['id'],
                          ondelete='SET NULL')


def downgrade() -> None:
    op.drop_constraint('fk_characters_superseded_by_id', 'characters', type_='foreignkey')
    op.drop_column('characters', 'superseded_at')
    op.drop_column('characters', 'superseded_by_id')
    op.drop_column('characters', 'is_frozen')
