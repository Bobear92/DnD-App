from fastapi import APIRouter, Depends, File, UploadFile, status
from sqlalchemy.orm import Session
from typing import List

from players.characters.schemas import (
    CharacterCreate, CharacterGmUpdate, CharacterResponse,
    CharacterListItem, WorldCharacters, CharacterMoveRequest, CharacterMovePreview,
    CharacterTimelineEventCreate, CharacterTimelineEventResponse,
    CharacterNpcCreate, CharacterNpcResponse,
    RestRequest, RestResponse, InitiativeOptionsItem,
)
from players.characters.service import (
    create_character, get_characters_for_user, get_world_characters, get_character_by_id,
    update_character, delete_character, move_character,
    upload_character_image, delete_character_image,
    upload_character_music, delete_character_music,
    get_character_timeline_events, create_character_timeline_event, remove_character_timeline_event,
    get_character_npcs, create_character_npc, remove_character_npc,
    apply_rest, get_initiative_options,
)
from shared.database import get_db
from shared.dependencies import get_current_user
from auth.models import User

router = APIRouter(prefix="/api/characters", tags=["Characters"])


# ── Character CRUD ────────────────────────────────────────────────────────────

@router.post("", response_model=CharacterResponse, status_code=status.HTTP_201_CREATED)
def create_new_character(
    character_data: CharacterCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return create_character(character_data, current_user.id, db)


@router.post("/campaign/{campaign_id}/rest", response_model=RestResponse)
def apply_rest_endpoint(
    campaign_id: int,
    rest_data: RestRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Apply a short rest, long rest, or initiative recharge to selected characters (GM only)."""
    return apply_rest(db, campaign_id, rest_data, current_user.id, current_user.is_admin)


@router.get("/campaign/{campaign_id}/initiative-options", response_model=List[InitiativeOptionsItem])
def initiative_options_endpoint(
    campaign_id: int,
    character_ids: str = "",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Initiative features the listed characters must CHOOSE to use (GM only).

    `character_ids` is a comma-separated list. Characters with no such feature are omitted, so an
    empty list means "nobody in this encounter has a choice to make".
    """
    ids = [int(part) for part in character_ids.split(',') if part.strip().isdigit()]
    return get_initiative_options(db, campaign_id, ids, current_user.id, current_user.is_admin)


@router.get("/campaign/{campaign_id}", response_model=List[CharacterListItem])
def list_characters_in_campaign(
    campaign_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return get_characters_for_user(current_user.id, campaign_id, current_user.is_admin, db)


@router.get("/world/{world_id}", response_model=WorldCharacters)
def list_characters_in_world(
    world_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Every character of the world the caller may read, across its campaigns (GM: all; player: own + shared)."""
    return get_world_characters(db, world_id, current_user.id)


@router.get("/{character_id}", response_model=CharacterResponse)
def get_character(
    character_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return get_character_by_id(character_id, current_user.id, current_user.is_admin, db)


@router.put("/{character_id}", response_model=CharacterResponse)
def update_character_endpoint(
    character_id: int,
    character_data: CharacterGmUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update a character. Players may update their own fields; GMs may also update gm_notes."""
    return update_character(character_id, character_data, current_user.id, current_user.is_admin, db)


@router.delete("/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_character_endpoint(
    character_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    delete_character(character_id, current_user.id, current_user.is_admin, db)


@router.post("/{character_id}/move", response_model=CharacterMovePreview)
def move_character_endpoint(
    character_id: int,
    move: CharacterMoveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """GM only: move a character to another campaign of the same world. `dry_run` previews (blocked reason +
    warnings) without moving. Who may see the character is the world's grants API (content type 'character')."""
    return move_character(db, character_id, move, current_user.id)


# ── Character image ───────────────────────────────────────────────────────────

@router.post("/{character_id}/image", response_model=CharacterResponse)
async def upload_image(
    character_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return await upload_character_image(db, character_id, file, current_user.id, current_user.is_admin)


@router.delete("/{character_id}/image", response_model=CharacterResponse)
def remove_image(
    character_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return delete_character_image(db, character_id, current_user.id, current_user.is_admin)


# ── Character theme music ─────────────────────────────────────────────────────

@router.post("/{character_id}/music", response_model=CharacterResponse)
async def upload_music(
    character_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return await upload_character_music(db, character_id, file, current_user.id, current_user.is_admin)


@router.delete("/{character_id}/music", response_model=CharacterResponse)
def remove_music(
    character_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return delete_character_music(db, character_id, current_user.id, current_user.is_admin)


# ── Character timeline events ─────────────────────────────────────────────────

@router.get("/{character_id}/timeline-events", response_model=List[CharacterTimelineEventResponse])
def list_timeline_events(
    character_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return get_character_timeline_events(db, character_id, current_user.id, current_user.is_admin)


@router.post("/{character_id}/timeline-events", response_model=CharacterTimelineEventResponse, status_code=status.HTTP_201_CREATED)
def add_timeline_event(
    character_id: int,
    data: CharacterTimelineEventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return create_character_timeline_event(db, character_id, data, current_user.id, current_user.is_admin)


@router.delete("/{character_id}/timeline-events/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_timeline_event_link(
    character_id: int,
    link_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    remove_character_timeline_event(db, character_id, link_id, current_user.id, current_user.is_admin)


# ── Character NPCs ────────────────────────────────────────────────────────────

@router.get("/{character_id}/npcs", response_model=List[CharacterNpcResponse])
def list_character_npcs(
    character_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return get_character_npcs(db, character_id, current_user.id, current_user.is_admin)


@router.post("/{character_id}/npcs", response_model=CharacterNpcResponse, status_code=status.HTTP_201_CREATED)
def add_character_npc(
    character_id: int,
    data: CharacterNpcCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return create_character_npc(db, character_id, data, current_user.id, current_user.is_admin)


@router.delete("/{character_id}/npcs/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_npc_link(
    character_id: int,
    link_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    remove_character_npc(db, character_id, link_id, current_user.id, current_user.is_admin)
