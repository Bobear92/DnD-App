"""What a location link may point at, and the cleanup when that thing is deleted.

`location_links` is polymorphic (`content_type` + `content_id`, no FK), so the database cannot delete a link with its
target. Each type names exactly ONE table — the old free-text "item" could have meant any of six item tables, whose ids
overlap, so a cleanup could not tell which link to delete (2026-12-10, delete-campaign-world).

Cleanup is one ORM listener per linkable model: every `db.delete(row)` of an NPC, creature, item or loot table — from
any service — takes the links to it along. A BULK delete bypasses ORM events, so the campaign teardown (which lets the
database cascade a campaign's homebrew) calls `delete_links_to` itself.
"""
from typing import Iterable

from fastapi import HTTPException, status
from sqlalchemy import delete, event
from sqlalchemy.orm import Session

from gm.campaigns.campaign_tools.locations.models import LocationLink
from gm.campaigns.campaign_tools.npcs.models import NPC
from gm.campaigns.models import Campaign
from gm.tools.loot_tables.models import LootTable
from shared.encyclopedia.bestiary.models import Creature
from shared.encyclopedia.items.adventuring_gear.models import AdventuringGear
from shared.encyclopedia.items.armor.models import Armor
from shared.encyclopedia.items.food_drink.models import FoodDrink
from shared.encyclopedia.items.magic_items.models import MagicItem
from shared.encyclopedia.items.potions.models import Potion
from shared.encyclopedia.items.weapons.models import Weapon

LINKABLE_TYPES: dict[str, type] = {
    "npc": NPC,
    "loot_table": LootTable,
    "creature": Creature,
    "weapon": Weapon,
    "armor": Armor,
    "adventuring_gear": AdventuringGear,
    "potion": Potion,
    "magic_item": MagicItem,
    "food_drink": FoodDrink,
}


def require_linkable(db: Session, world_id: int, content_type: str, content_id: int) -> None:
    """404 unless the target exists in this world: an NPC of the world, a system row, or homebrew of one of the world's
    campaigns. (The schema already refused an unknown type with 422.)"""
    model = LINKABLE_TYPES[content_type]
    row = db.query(model).filter(model.id == content_id).first()
    in_world = row is not None and (
        row.world_id == world_id if hasattr(model, "world_id") else
        row.owner_id is None or db.query(Campaign.world_id).filter(Campaign.id == row.owner_id).scalar() == world_id
    )
    if not in_world:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{content_type} {content_id} not found")


def delete_links_to(db: Session, content_type: str, content_ids: Iterable[int]) -> None:
    ids = list(content_ids)
    if ids:
        db.query(LocationLink).filter(
            LocationLink.content_type == content_type, LocationLink.content_id.in_(ids)
        ).delete(synchronize_session=False)


def _listener(content_type: str):
    def before_delete(mapper, connection, target):
        connection.execute(delete(LocationLink).where(
            LocationLink.content_type == content_type, LocationLink.content_id == target.id))
    return before_delete


for _type, _model in LINKABLE_TYPES.items():
    event.listen(_model, "before_delete", _listener(_type))
