"""Worlds: a GM's world holds many campaigns and owns the shared content

World vs campaign T1 (docs/tickets/world-vs-campaign.md). Adds `worlds`, gives every campaign a `world_id`, and moves
locations, location relationships, NPCs, the calendar and the timeline from `campaign_id` to `world_id`. NPC-player
relationships become per world (unique on npc + user).

Existing data is kept: each campaign becomes its own world WITH THE SAME ID, so upload paths keyed by the old
campaign id (NPC images, maps, music) still resolve under the world id.

Not expand → contract: Robert approved wiping production data for this restructure (2026-12-08), so the old columns
are dropped in the same step.

Revision ID: b7c1d2e3f4a5
Revises: 270df8351c14
Create Date: 2026-12-08
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'b7c1d2e3f4a5'
down_revision: Union[str, Sequence[str], None] = '270df8351c14'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# table -> is the world index unique (one calendar per world)
_WORLD_TABLES = {
    'locations': False,
    'location_relationships': False,
    'npcs': False,
    'campaign_calendars': True,
    'timeline_events': False,
}


def upgrade() -> None:
    op.create_table(
        'worlds',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('created_by', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['created_by'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_worlds_id'), 'worlds', ['id'], unique=False)
    op.create_index(op.f('ix_worlds_created_by'), 'worlds', ['created_by'], unique=False)

    # One world per existing campaign, same id.
    op.execute(
        "INSERT INTO worlds (id, name, description, created_by, created_at) "
        "SELECT id, LEFT(name, 200), description, created_by, created_at FROM campaigns"
    )
    op.execute(
        "SELECT setval(pg_get_serial_sequence('worlds', 'id'), COALESCE((SELECT MAX(id) FROM worlds), 0) + 1, false)"
    )

    op.add_column('campaigns', sa.Column('world_id', sa.Integer(), nullable=True))
    op.execute("UPDATE campaigns SET world_id = id")
    op.alter_column('campaigns', 'world_id', nullable=False)
    op.create_foreign_key('campaigns_world_id_fkey', 'campaigns', 'worlds', ['world_id'], ['id'])
    op.create_index(op.f('ix_campaigns_world_id'), 'campaigns', ['world_id'], unique=False)

    for table, unique in _WORLD_TABLES.items():
        op.add_column(table, sa.Column('world_id', sa.Integer(), nullable=True))
        op.execute(f"UPDATE {table} SET world_id = campaign_id")  # world id == its campaign's id (above)
        op.alter_column(table, 'world_id', nullable=False)
        op.create_foreign_key(f'{table}_world_id_fkey', table, 'worlds', ['world_id'], ['id'], ondelete='CASCADE')
        op.create_index(op.f(f'ix_{table}_world_id'), table, ['world_id'], unique=unique)
        op.drop_index(op.f(f'ix_{table}_campaign_id'), table_name=table)
        op.drop_column(table, 'campaign_id')  # drops its foreign key with it

    op.drop_constraint('uq_npc_player_relationship', 'npc_player_relationships', type_='unique')
    op.drop_column('npc_player_relationships', 'campaign_id')
    op.create_unique_constraint('uq_npc_player_relationship', 'npc_player_relationships', ['npc_id', 'user_id'])


def downgrade() -> None:
    # Each world's content goes back to its lowest-id campaign (for migrated data that is the original campaign).
    op.drop_constraint('uq_npc_player_relationship', 'npc_player_relationships', type_='unique')
    op.add_column('npc_player_relationships', sa.Column('campaign_id', sa.Integer(), nullable=True))
    op.execute(
        "UPDATE npc_player_relationships r SET campaign_id = "
        "(SELECT MIN(c.id) FROM campaigns c JOIN npcs n ON n.world_id = c.world_id WHERE n.id = r.npc_id)"
    )
    op.execute("DELETE FROM npc_player_relationships WHERE campaign_id IS NULL")
    op.alter_column('npc_player_relationships', 'campaign_id', nullable=False)
    op.create_foreign_key('npc_player_relationships_campaign_id_fkey', 'npc_player_relationships', 'campaigns',
                          ['campaign_id'], ['id'], ondelete='CASCADE')
    op.create_unique_constraint('uq_npc_player_relationship', 'npc_player_relationships',
                                ['npc_id', 'user_id', 'campaign_id'])

    for table, unique in _WORLD_TABLES.items():
        op.add_column(table, sa.Column('campaign_id', sa.Integer(), nullable=True))
        op.execute(
            f"UPDATE {table} t SET campaign_id = (SELECT MIN(c.id) FROM campaigns c WHERE c.world_id = t.world_id)"
        )
        op.execute(f"DELETE FROM {table} WHERE campaign_id IS NULL")
        op.alter_column(table, 'campaign_id', nullable=False)
        op.create_foreign_key(f'{table}_campaign_id_fkey', table, 'campaigns', ['campaign_id'], ['id'],
                              ondelete='CASCADE')
        op.create_index(op.f(f'ix_{table}_campaign_id'), table, ['campaign_id'], unique=unique)
        op.drop_index(op.f(f'ix_{table}_world_id'), table_name=table)
        op.drop_column(table, 'world_id')

    op.drop_index(op.f('ix_campaigns_world_id'), table_name='campaigns')
    op.drop_constraint('campaigns_world_id_fkey', 'campaigns', type_='foreignkey')
    op.drop_column('campaigns', 'world_id')
    op.drop_index(op.f('ix_worlds_created_by'), table_name='worlds')
    op.drop_index(op.f('ix_worlds_id'), table_name='worlds')
    op.drop_table('worlds')
