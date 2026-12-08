"""Grants replace the NPC visibility flag; campaigns get a status

World vs campaign T2 (docs/tickets/world-vs-campaign.md). Adds `content_grants` (what the GM has shared of world
content, with a campaign or one player, piece by piece and section by section) and `campaigns.status`
(active | ended). Every NPC that was visible becomes shared, with all its sections, with every campaign in its world,
so no player loses what they could see; then `npcs.is_visible_to_players` is dropped.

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

# Frozen copy of the NPC sections at the time of this migration (gm/worlds/visibility.py REVEALABLE_TYPES['npc']).
_NPC_SECTIONS = ('identity', 'appearance', 'personality', 'backstory', 'whereabouts', 'stats')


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

    # Visible NPCs -> shared (piece + every section) with every campaign of their world.
    sections_sql = ", ".join(["(NULL)"] + [f"('{s}')" for s in _NPC_SECTIONS])
    op.execute(f"""
        INSERT INTO content_grants (world_id, content_type, content_id, section, grantee_type, grantee_id)
        SELECT n.world_id, 'npc', n.id, s.section, 'campaign', c.id
        FROM npcs n
        JOIN campaigns c ON c.world_id = n.world_id
        CROSS JOIN (VALUES {sections_sql}) AS s(section)
        WHERE n.is_visible_to_players
    """)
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
