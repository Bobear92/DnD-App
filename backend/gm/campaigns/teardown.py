"""Deleting a campaign or a world without leaving anything behind — the ONE place that knows what that takes.
(docs/systems/worlds-and-visibility.md › Deleting a campaign or a world)

The rule: every row reaches the campaign or world it belongs to through a chain of foreign keys that the DATABASE
follows (ON DELETE CASCADE / SET NULL). Only three kinds of thing cannot, and they are handled here:

1. Three foreign keys are kept strict ON PURPOSE (`STRICT_FKS`), so a delete that forgot them fails loudly instead of
   silently taking players' data: a campaign's characters and members, and a world's campaigns (which must be deleted
   one by one first).
2. Polymorphic references (`content_type` + `content_id`, no FK possible): grants and location links.
3. Uploaded files, which are not rows at all — deleted AFTER the commit, so a failed delete never loses a file.

`tests/test_teardown.py` fails on a new table that fits none of these, and proves zero leftovers by counting every
table's rows before and after deleting a fully loaded campaign / world.
"""
from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from gm.campaigns.campaign_tools.encounters.models import Encounter
from gm.campaigns.campaign_tools.locations.links import LINKABLE_TYPES, delete_links_to
from gm.campaigns.campaign_tools.locations.models import Location, LocationMap
from gm.campaigns.campaign_tools.npcs.models import NPC
from gm.campaigns.campaign_tools.organizations.models import Organization
from gm.campaigns.campaign_tools.session_notes.models import SessionNote
from gm.campaigns.campaign_tools.timeline.models import TimelineEvent
from gm.campaigns.models import Campaign, CampaignMember
from gm.worlds.access import require_world_gm
from gm.worlds.models import ContentGrant, World
from gm.worlds.visibility import REVEALABLE_TYPES, delete_grants, drop_grants_of_departed_players
from players.characters.models import Character
from shared.file_storage import (
    CHARACTER_IMAGE, MAP_IMAGE, MUSIC, NPC_IMAGE, ORGANIZATION_IMAGE, SESSION_IMAGE, copy_upload, delete_upload_folder,
    upload_folder,
)
from shared.ownership import CampaignOwned, campaign_owned_models

# ── The registry ──────────────────────────────────────────────────────────────

# (table, column) foreign keys with no ON DELETE, deleted explicitly below. References to `users` are out of scope:
# accounts cannot be deleted.
STRICT_FKS = {
    ("characters", "campaign_id"),
    ("campaign_members", "campaign_id"),
    ("campaigns", "world_id"),
}

# Tables with a polymorphic reference, and the code that cleans them.
POLYMORPHIC_TABLES = {
    "content_grants": "visibility.delete_grants (by content) + drop_grants_of_departed_players + grants TO a campaign",
    "location_links": "locations/links.py: a delete listener per linkable model + delete_links_to for bulk deletes",
    # Outlives its content on purpose (a deleted piece's last text stays readable); goes with its world by FK cascade.
    "content_revisions": "kept after the content's delete; world_id FK cascades with the world",
}

# Tables that OUTLIVE a campaign / world delete on purpose: every FK to the deleted thing is SET NULL and the names are
# kept as text, so the row still reads correctly afterwards. (tests/test_teardown.py checks the FKs are SET NULL.)
OUTLIVES_DELETES = {
    "feedback": "bug reports/suggestions for the admin (feedback/): world/campaign/character links SET NULL, names kept",
}
# Their uploads (feedback screenshots, file_storage.FEEDBACK_IMAGE → uploads/feedback/<report id>/) are keyed by the
# row's own id, never a world or campaign, so nothing here deletes them; the row's own Delete does
# (feedback/service.delete_feedback). tests/test_feedback.py TestScreenshots checks both.

# Upload folders, each followed by the owner's id: uploads/<kind.folder>/<parts...>/<id>/
CHARACTER_UPLOAD_FOLDERS = ((CHARACTER_IMAGE, ()), (MUSIC, ("characters",)))
CAMPAIGN_UPLOAD_FOLDERS = ((SESSION_IMAGE, ()), (MUSIC, ("sessions",)))
WORLD_UPLOAD_FOLDERS = ((NPC_IMAGE, ()), (ORGANIZATION_IMAGE, ()), (MAP_IMAGE, ()), (MUSIC, ("npcs",)))

# Character columns that hold an upload key, with the folder that character's own uploads live in.
CHARACTER_UPLOAD_FIELDS = (("image_path", CHARACTER_IMAGE, ()), ("theme_music_url", MUSIC, ("characters",)))


def campaign_scoped_types() -> list[str]:
    """Revealable types whose rows belong to ONE campaign (session notes, characters): their grants go with it."""
    return [t for t, spec in REVEALABLE_TYPES.items() if hasattr(spec.model, "campaign_id")]


def _delete_folders(folders, owner_id) -> None:
    for kind, parts in folders:
        delete_upload_folder(kind, *parts, owner_id)


def require_confirm_name(actual: str, typed: str | None, what: str) -> None:
    """The typed-name guard, checked on the server too: a stale or scripted request cannot skip it."""
    if (typed or "").strip() != actual.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Type the {what}'s name exactly to delete it")


# ── Characters ────────────────────────────────────────────────────────────────

def rehome_shared_uploads(db: Session, doomed_ids: list[int]) -> None:
    """A moved copy points at its original's portrait / music (it was copied by key). Before the original's folder is
    deleted, give every SURVIVING character still pointing into it its own copy of the file."""
    if not doomed_ids:
        return
    for field, kind, parts in CHARACTER_UPLOAD_FIELDS:
        column = getattr(Character, field)
        prefixes = [upload_folder(kind, *parts, cid) for cid in doomed_ids]
        survivors = db.query(Character).filter(
            Character.id.notin_(doomed_ids), or_(*[column.startswith(p) for p in prefixes])).all()
        for survivor in survivors:
            setattr(survivor, field, copy_upload(getattr(survivor, field), kind, *parts, survivor.id))
    db.flush()


def delete_character_files(character_ids) -> None:
    """After the commit: every upload a deleted character owned."""
    for cid in character_ids:
        _delete_folders(CHARACTER_UPLOAD_FOLDERS, cid)


# ── Campaign ──────────────────────────────────────────────────────────────────

def _departing_players(db: Session, campaign: Campaign) -> list[int]:
    """Players of this campaign who are in no other campaign of its world (their own grants will go)."""
    members = {uid for (uid,) in db.query(CampaignMember.user_id).filter(
        CampaignMember.campaign_id == campaign.id, CampaignMember.role == "player")}
    elsewhere = {uid for (uid,) in db.query(CampaignMember.user_id).join(Campaign, Campaign.id == CampaignMember.campaign_id)
                 .filter(Campaign.world_id == campaign.world_id, Campaign.id != campaign.id,
                         CampaignMember.user_id.in_(members))}
    return sorted(members - elsewhere)


def _get_campaign_or_404(db: Session, campaign_id: int) -> Campaign:
    campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    return campaign


def campaign_delete_preview(db: Session, campaign_id: int) -> dict:
    """What deleting this campaign would take with it — the counts the confirm dialog shows. (GM checked by the route.)"""
    campaign = _get_campaign_or_404(db, campaign_id)
    departing = _departing_players(db, campaign)
    return {
        "name": campaign.name,
        "characters": db.query(Character).filter(Character.campaign_id == campaign_id).count(),
        "players": db.query(CampaignMember).filter(
            CampaignMember.campaign_id == campaign_id, CampaignMember.role == "player").count(),
        "session_notes": db.query(SessionNote).filter(SessionNote.campaign_id == campaign_id).count(),
        "encounters": db.query(Encounter).filter(Encounter.campaign_id == campaign_id).count(),
        "homebrew": sum(db.query(m).filter(m.owner_id == campaign_id).count() for m in campaign_owned_models()),
        # Things shared directly with those players (a piece grant; its section grants are part of the same thing).
        "player_grants": db.query(ContentGrant).filter(
            ContentGrant.world_id == campaign.world_id, ContentGrant.grantee_type == "user",
            ContentGrant.grantee_id.in_(departing), ContentGrant.section.is_(None)).count() if departing else 0,
    }


def delete_campaign(db: Session, campaign_id: int, confirm_name: str | None) -> None:
    """Delete a campaign and everything that is its own: characters (only the versions in THIS campaign — a moved copy
    or original elsewhere stays), members, invites, session notes, encounters, homebrew, the grants of all of those and
    the grants made to it, the own grants of players who are now in no campaign of the world, and every uploaded file.
    World content (NPCs, locations, the timeline) belongs to the world and stays. An ended campaign can be deleted."""
    campaign = _get_campaign_or_404(db, campaign_id)
    require_confirm_name(campaign.name, confirm_name, "campaign")
    world_id = campaign.world_id
    character_ids = [cid for (cid,) in db.query(Character.id).filter(Character.campaign_id == campaign_id)]
    member_ids = [uid for (uid,) in db.query(CampaignMember.user_id).filter(CampaignMember.campaign_id == campaign_id)]

    rehome_shared_uploads(db, character_ids)

    # Polymorphic references the database cannot follow.
    for content_type in campaign_scoped_types():
        model = REVEALABLE_TYPES[content_type].model
        delete_grants(db, content_type, [i for (i,) in db.query(model.id).filter(model.campaign_id == campaign_id)])
    db.query(ContentGrant).filter(
        ContentGrant.grantee_type == "campaign", ContentGrant.grantee_id == campaign_id
    ).delete(synchronize_session=False)
    for content_type, model in LINKABLE_TYPES.items():
        if issubclass(model, CampaignOwned):  # the homebrew the database is about to cascade away
            delete_links_to(db, content_type, [i for (i,) in db.query(model.id).filter(model.owner_id == campaign_id)])

    # The strict FKs.
    db.query(Character).filter(Character.campaign_id == campaign_id).delete(synchronize_session=False)
    db.query(CampaignMember).filter(CampaignMember.campaign_id == campaign_id).delete(synchronize_session=False)
    drop_grants_of_departed_players(db, world_id, member_ids)

    # The database cascades the rest: invites, session notes (+ links), encounters (+ combatants), homebrew.
    db.query(Campaign).filter(Campaign.id == campaign_id).delete(synchronize_session=False)
    db.commit()

    delete_character_files(character_ids)
    _delete_folders(CAMPAIGN_UPLOAD_FOLDERS, campaign_id)


# ── World ─────────────────────────────────────────────────────────────────────

def _get_world_or_404(db: Session, world_id: int) -> World:
    world = db.query(World).filter(World.id == world_id).first()
    if not world:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="World not found")
    return world


def world_delete_preview(db: Session, world_id: int, user_id: int) -> dict:
    world = _get_world_or_404(db, world_id)
    require_world_gm(db, world_id, user_id)
    return {
        "name": world.name,
        "campaigns": db.query(Campaign).filter(Campaign.world_id == world_id).count(),
        "npcs": db.query(NPC).filter(NPC.world_id == world_id).count(),
        "locations": db.query(Location).filter(Location.world_id == world_id).count(),
        "maps": db.query(LocationMap).join(Location, Location.id == LocationMap.location_id)
        .filter(Location.world_id == world_id).count(),
        "organizations": db.query(Organization).filter(Organization.world_id == world_id).count(),
        "timeline_events": db.query(TimelineEvent).filter(TimelineEvent.world_id == world_id).count(),
    }


def delete_world(db: Session, world_id: int, user_id: int, confirm_name: str | None) -> None:
    """Only an empty world can be deleted: its campaigns hold players' characters, so they go first, one by one. The
    database cascades the world's content (NPCs, locations, maps, pins, calendar, timeline, grants)."""
    world = _get_world_or_404(db, world_id)
    require_world_gm(db, world_id, user_id)
    if db.query(Campaign.id).filter(Campaign.world_id == world_id).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Delete this world's campaigns before deleting the world")
    require_confirm_name(world.name, confirm_name, "world")
    # Links to this world's NPCs sit on this world's locations (cascaded), but a bulk delete fires no listener: clear
    # any that point here from elsewhere.
    delete_links_to(db, "npc", [i for (i,) in db.query(NPC.id).filter(NPC.world_id == world_id)])
    db.query(World).filter(World.id == world_id).delete(synchronize_session=False)
    db.commit()
    _delete_folders(WORLD_UPLOAD_FOLDERS, world_id)
