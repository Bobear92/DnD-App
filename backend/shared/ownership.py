"""Campaign homebrew: the ONE declaration of `owner_id` for every compendium table that a campaign can own rows of.

System rows have `owner_id` NULL; a campaign's homebrew (or override) has `owner_id` = that campaign's id. It used to be
a bare integer, so deleting a campaign left its homebrew behind with nothing pointing at it. It is now a real foreign key
that deletes the homebrew with its campaign (docs/schema-notes.md › Campaign homebrew).

A new homebrew table inherits `CampaignOwned`; the teardown registry (gm/campaigns/teardown.py) and the orphan guard
test (tests/test_teardown.py) find it from here, so nothing else needs a list of these tables.
"""
from sqlalchemy import Column, ForeignKey, Integer
from sqlalchemy.orm import declared_attr


class CampaignOwned:
    """Mixin for a compendium model whose rows can belong to a campaign. `owner_type` stays on each model (its column
    type differs: an enum on most, a string on loot tables)."""

    @declared_attr
    def owner_id(cls):
        return Column(
            Integer,
            ForeignKey("campaigns.id", ondelete="CASCADE", name=f"fk_{cls.__tablename__}_owner_campaign"),
            nullable=True,
            index=True,
        )


def campaign_owned_models() -> list[type]:
    """Every mapped model that holds campaign homebrew. Models must be imported (main.py imports every router)."""
    from shared.database import Base
    return sorted(
        (m.class_ for m in Base.registry.mappers if issubclass(m.class_, CampaignOwned)),
        key=lambda cls: cls.__tablename__,
    )
