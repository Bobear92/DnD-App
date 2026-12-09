"""Grants replace the NPC visibility flag; campaigns get a status

World vs campaign T2 (docs/tickets/world-vs-campaign.md). Adds `content_grants` (what the GM has shared of world
content, with a campaign or one player, piece by piece and section by section) and `campaigns.status`
(active | ended). `npcs.is_visible_to_players` is dropped and nothing is shared in its place: every NPC starts hidden
(Robert, 2026-12-08: "the default for everything should be hidden"). Edited before its first production release; an
earlier draft shared every visible NPC with every campaign of its world.

Not expand → contract: the T1 decision (Robert, 2026-12-08) lets this restructure rebuild in place.

Revision ID: c8e2f4a6b1d3
Revises: b7c1d2e3f4a5
Create Date: 2026-12-08
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c8e2f4a6b1d3'
down_revision: Union[str, Sequence[str], None] = 'b7c1d2e3f4a5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    op.create_table(
        'content_grants',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('world_id', sa.Integer(), nullable=False),
        sa.Column('content_type', sa.String(length=40), nullable=False),
        sa.Column('content_id', sa.Integer(), nullable=False),
        sa.Column('section', sa.String(length=40), nullable=True),
        sa.Column('grantee_type', sa.String(length=20), nullable=False),
        sa.Column('grantee_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['world_id'], ['worlds.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_content_grants_id'), 'content_grants', ['id'], unique=False)
    op.create_index('ix_content_grants_lookup', 'content_grants', ['world_id', 'content_type', 'content_id'])
    op.create_index('ix_content_grants_grantee', 'content_grants', ['grantee_type', 'grantee_id'])
    op.create_index('uq_content_grant_piece', 'content_grants',
                    ['content_type', 'content_id', 'grantee_type', 'grantee_id'],
                    unique=True, postgresql_where=sa.text('section IS NULL'))
    op.create_index('uq_content_grant_section', 'content_grants',
                    ['content_type', 'content_id', 'section', 'grantee_type', 'grantee_id'],
                    unique=True, postgresql_where=sa.text('section IS NOT NULL'))

    op.add_column('campaigns', sa.Column('status', sa.String(length=20), server_default='active', nullable=False))

    op.drop_column('npcs', 'is_visible_to_players')


def downgrade() -> None:
    op.add_column('npcs', sa.Column('is_visible_to_players', sa.Boolean(), server_default=sa.false(),
                                    nullable=False))
    op.execute("""
        UPDATE npcs SET is_visible_to_players = TRUE
        WHERE id IN (SELECT content_id FROM content_grants WHERE content_type = 'npc' AND section IS NULL)
    """)
    op.drop_column('campaigns', 'status')
    op.drop_index('uq_content_grant_section', table_name='content_grants')
    op.drop_index('uq_content_grant_piece', table_name='content_grants')
    op.drop_index('ix_content_grants_grantee', table_name='content_grants')
    op.drop_index('ix_content_grants_lookup', table_name='content_grants')
    op.drop_index(op.f('ix_content_grants_id'), table_name='content_grants')
    op.drop_table('content_grants')
