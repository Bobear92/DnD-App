"""Each campaign keeps its own date; grants replace the era and timeline-event visibility flags

World vs campaign T4 (docs/tickets/world-vs-campaign.md).

- The calendar's current date moves to the campaign (`campaigns.current_*`): every campaign of a world starts at the
  date its world's calendar had. With it goes `campaign_calendars.current_era_id`, the half of the old circular FK.
- `calendar_eras.is_visible_to_players` and `timeline_events.is_visible_to_players` are dropped and NOTHING is shared
  in their place (Robert, 2026-12-08: everything starts hidden; the GM shares again with the Sharing controls).

Not expand → contract: the T1 decision (Robert, 2026-12-08) lets this restructure rebuild in place.

Revision ID: e5a2b8c1d9f3
Revises: d4f1a7c9e2b6
Create Date: 2026-12-09
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'e5a2b8c1d9f3'
down_revision: Union[str, Sequence[str], None] = 'd4f1a7c9e2b6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_DATE_COLUMNS = ('current_era_id', 'current_year', 'current_month_order', 'current_day')
# content type -> table that carried the flag
_FLAG_TABLES = {'era': 'calendar_eras', 'timeline_event': 'timeline_events'}


def upgrade() -> None:
    op.add_column('campaigns', sa.Column('current_era_id', sa.Integer(), nullable=True))
    op.add_column('campaigns', sa.Column('current_year', sa.Integer(), nullable=True))
    op.add_column('campaigns', sa.Column('current_month_order', sa.Integer(), nullable=True))
    op.add_column('campaigns', sa.Column('current_day', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_campaign_current_era', 'campaigns', 'calendar_eras', ['current_era_id'], ['id'],
                          ondelete='SET NULL')
    op.execute("""
        UPDATE campaigns c SET current_era_id = cal.current_era_id, current_year = cal.current_year,
               current_month_order = cal.current_month_order, current_day = cal.current_day
        FROM campaign_calendars cal WHERE cal.world_id = c.world_id
    """)
    # Dropping current_era_id drops its FK with it (its name differs between databases: fk_calendar_current_era from
    # the model, campaign_calendars_current_era_id_fkey on older ones).
    for col in _DATE_COLUMNS:
        op.drop_column('campaign_calendars', col)

    for table in _FLAG_TABLES.values():
        op.drop_column(table, 'is_visible_to_players')


def downgrade() -> None:
    for content_type, table in _FLAG_TABLES.items():
        op.add_column(table, sa.Column('is_visible_to_players', sa.Boolean(), server_default=sa.false(),
                                       nullable=False))
        op.execute(f"""
            UPDATE {table} SET is_visible_to_players = TRUE
            WHERE id IN (SELECT content_id FROM content_grants
                         WHERE content_type = '{content_type}' AND section IS NULL)
        """)
        op.execute(f"DELETE FROM content_grants WHERE content_type = '{content_type}'")

    op.add_column('campaign_calendars', sa.Column('current_era_id', sa.Integer(), nullable=True))
    op.add_column('campaign_calendars', sa.Column('current_year', sa.Integer(), nullable=True))
    op.add_column('campaign_calendars', sa.Column('current_month_order', sa.Integer(), nullable=True))
    op.add_column('campaign_calendars', sa.Column('current_day', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_calendar_current_era', 'campaign_calendars', 'calendar_eras', ['current_era_id'],
                          ['id'], ondelete='SET NULL', use_alter=True)
    # The world's date comes back as its first campaign's.
    op.execute("""
        UPDATE campaign_calendars cal SET current_era_id = c.current_era_id, current_year = c.current_year,
               current_month_order = c.current_month_order, current_day = c.current_day
        FROM (SELECT DISTINCT ON (world_id) * FROM campaigns ORDER BY world_id, id) c
        WHERE c.world_id = cal.world_id
    """)
    op.drop_constraint('fk_campaign_current_era', 'campaigns', type_='foreignkey')
    for col in _DATE_COLUMNS:
        op.drop_column('campaigns', col)
