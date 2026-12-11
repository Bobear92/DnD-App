"""player edit rights on grants; content revisions

`content_grants.can_edit` lets the GM give one player the right to edit a piece of world content (their old
character, now a legend NPC). `content_revisions` keeps every saved version of editable content — who, when, the
text — so the GM can restore one (docs/tickets/player-legend-editing.md T1).

Additive only (a defaulted column + a new table). Rollback-safe: the previous release ignores both.

Revision ID: c7e1a9d3f5b2
Revises: 2d13cfb80752
Create Date: 2026-12-10 17:30:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c7e1a9d3f5b2'
down_revision: Union[str, Sequence[str], None] = '2d13cfb80752'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("content_grants",
                  sa.Column("can_edit", sa.Boolean(), nullable=False, server_default=sa.text("false")))
    op.create_table(
        "content_revisions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("world_id", sa.Integer(), nullable=False),
        sa.Column("content_type", sa.String(length=40), nullable=False),
        sa.Column("content_id", sa.Integer(), nullable=False),
        sa.Column("editor_user_id", sa.Integer(), nullable=True),
        sa.Column("snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.ForeignKeyConstraint(["world_id"], ["worlds.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["editor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_content_revisions_id"), "content_revisions", ["id"], unique=False)
    op.create_index(op.f("ix_content_revisions_world_id"), "content_revisions", ["world_id"], unique=False)
    op.create_index("ix_content_revisions_content", "content_revisions", ["content_type", "content_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_content_revisions_content", table_name="content_revisions")
    op.drop_index(op.f("ix_content_revisions_world_id"), table_name="content_revisions")
    op.drop_index(op.f("ix_content_revisions_id"), table_name="content_revisions")
    op.drop_table("content_revisions")
    op.drop_column("content_grants", "can_edit")
