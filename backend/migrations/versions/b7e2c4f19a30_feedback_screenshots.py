"""feedback screenshots (Feedback button T4: up to 3 upload keys per report, uploads/feedback/<id>/)

Revision ID: b7e2c4f19a30
Revises: 865ce84c5a52
Create Date: 2026-12-15 23:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'b7e2c4f19a30'
down_revision: Union[str, Sequence[str], None] = '865ce84c5a52'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Expand only: a new column with a server default, so existing reports read as "no screenshots".
    op.add_column('feedback', sa.Column('screenshots', postgresql.JSONB(astext_type=sa.Text()),
                                        server_default='[]', nullable=False))


def downgrade() -> None:
    op.drop_column('feedback', 'screenshots')
