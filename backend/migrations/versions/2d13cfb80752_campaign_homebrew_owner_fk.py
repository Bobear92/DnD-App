"""campaign homebrew owner fk; location link types; sweep existing orphans

Campaign homebrew's `owner_id` becomes a real foreign key to campaigns (ON DELETE CASCADE) on the 13 tables that use
`shared/ownership.py CampaignOwned`, so a campaign's homebrew is deleted with it. Rows whose campaign no longer exists
would make the constraint fail, so they are deleted first (they were already unreachable).

The same release makes delete leave no orphans (gm/campaigns/teardown.py); this migration sweeps the ones that already
exist: location links of an unknown type (the old ambiguous "item") or to a missing row, and grants to or of something
that is gone — including a player's own grants in a world where they are in no campaign any more (Robert, 2026-12-10).

Additive for the schema (a constraint + indexes); the deletes only remove rows nothing could reach. Rollback-safe: the
previous release runs against this schema unchanged.

Revision ID: 2d13cfb80752
Revises: b3d5f7a9c1e2
Create Date: 2026-12-10 13:34:05.937034

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '2d13cfb80752'
down_revision: Union[str, Sequence[str], None] = 'b3d5f7a9c1e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

HOMEBREW_TABLES = (
    "adventuring_gear", "armor", "backgrounds", "character_classes", "creatures", "feats", "food_drink",
    "loot_tables", "magic_items", "potions", "races", "spells", "weapons",
)
# loot_tables already had an index on owner_id.
NEW_INDEX_TABLES = tuple(t for t in HOMEBREW_TABLES if t != "loot_tables")

# locations/links.py LINKABLE_TYPES, frozen here.
LINK_TABLES = {
    "npc": "npcs", "loot_table": "loot_tables", "creature": "creatures", "weapon": "weapons", "armor": "armor",
    "adventuring_gear": "adventuring_gear", "potion": "potions", "magic_item": "magic_items", "food_drink": "food_drink",
}

# gm/worlds/visibility.py REVEALABLE_TYPES, frozen here.
GRANT_TABLES = {
    "npc": "npcs", "location": "locations", "map": "location_maps", "pin": "map_pins", "era": "calendar_eras",
    "timeline_event": "timeline_events", "session": "session_notes", "character": "characters",
}


def upgrade() -> None:
    # 1. Homebrew of a campaign that no longer exists (class_features follow their class by cascade).
    for table in HOMEBREW_TABLES:
        op.execute(f"DELETE FROM {table} WHERE owner_id IS NOT NULL AND owner_id NOT IN (SELECT id FROM campaigns)")
        op.execute(f"UPDATE {table} SET owner_id = NULL WHERE owner_type = 'system' AND owner_id IS NOT NULL")

    for table in NEW_INDEX_TABLES:
        op.create_index(op.f(f"ix_{table}_owner_id"), table, ["owner_id"], unique=False)
    for table in HOMEBREW_TABLES:
        op.create_foreign_key(f"fk_{table}_owner_campaign", table, "campaigns", ["owner_id"], ["id"], ondelete="CASCADE")

    # 2. Location links: unknown types, then links to rows that are gone.
    known = ", ".join(f"'{t}'" for t in LINK_TABLES)
    op.execute(f"DELETE FROM location_links WHERE content_type NOT IN ({known})")
    for content_type, table in LINK_TABLES.items():
        op.execute(f"DELETE FROM location_links WHERE content_type = '{content_type}' "
                   f"AND content_id NOT IN (SELECT id FROM {table})")

    # 3. Grants of content that is gone, and grants to a campaign or user that is gone.
    for content_type, table in GRANT_TABLES.items():
        op.execute(f"DELETE FROM content_grants WHERE content_type = '{content_type}' "
                   f"AND content_id NOT IN (SELECT id FROM {table})")
    op.execute("DELETE FROM content_grants WHERE grantee_type = 'campaign' "
               "AND grantee_id NOT IN (SELECT id FROM campaigns)")
    # A player's own grants in a world where they belong to no campaign (this also covers a deleted user).
    op.execute("""
        DELETE FROM content_grants g
        WHERE g.grantee_type = 'user' AND NOT EXISTS (
            SELECT 1 FROM campaign_members m JOIN campaigns c ON c.id = m.campaign_id
            WHERE c.world_id = g.world_id AND m.user_id = g.grantee_id
        )
    """)


def downgrade() -> None:
    # The deleted orphans are not restored (nothing could reach them).
    for table in HOMEBREW_TABLES:
        op.drop_constraint(f"fk_{table}_owner_campaign", table, type_="foreignkey")
    for table in NEW_INDEX_TABLES:
        op.drop_index(op.f(f"ix_{table}_owner_id"), table_name=table)
