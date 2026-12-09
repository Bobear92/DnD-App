---
description: Scaffold a new backend module (models/schemas/service/routes + migration)
---

Scaffold a complete new backend module for this D&D app. The argument is: `<module_name> <module_path> <description>`

Example: `locations gm/campaigns/campaign_tools/locations Campaign-specific map locations`

## What to build

Create these 5 files following the project's exact patterns:

### 1. `backend/$MODULE_PATH/models.py`
- Import from `shared.database import Base` and `shared.enums import OwnerType` (only if ownership model applies)
- SQLAlchemy model with: `id` (PK), relevant fields, `created_at`/`updated_at` timestamps using `func.now()`
- If campaign-specific (like NPCs): include `campaign_id = Column(Integer, ForeignKey("campaigns.id"))`
- If system+campaign content (like Races): include `owner_type` (SQLEnum OwnerType) and `owner_id`
- Add `__repr__` method

### 2. `backend/$MODULE_PATH/schemas.py`
- Four Pydantic models: `{Name}Create`, `{Name}Update`, `{Name}Response`, `{Name}ListItem`
- `Update` schema: all fields `Optional`
- `Response` schema: include `id`, `created_at`, `updated_at Optional`, and `class Config: from_attributes = True`
- `ListItem`: leaner version of Response for list endpoints

### 3. `backend/$MODULE_PATH/service.py`
- Import: `from sqlalchemy.orm import Session`, `from fastapi import HTTPException, status`, `from .models import MyModel`, `from .schemas import MyModelCreate, MyModelUpdate`
- Functions: `get_all_*`, `get_*_by_id`, `create_*`, `update_*`, `delete_*`
- `get_by_id` raises `HTTPException(status_code=404)` if not found
- `update_*` uses `model_dump(exclude_unset=True)` + `setattr` loop
- `delete_*` returns `{"message": "... deleted successfully"}`
- Permission failures: raise `HTTPException(status_code=403)` directly — do not use `shared.exceptions` wrappers
- GM-only fields (e.g. `gm_notes`): set to `None` on the ORM object before returning to players (do not commit)
- Campaign-scoped reads: no `CampaignMember` row → 403; a `player` member gets only `is_visible_to_players == True` rows (world content: only what `gm/worlds/visibility.py` grants)
- World content (owned by `world_id`) is shared by GRANTS instead: register the type in `gm/worlds/visibility.py`
  `REVEALABLE_TYPES` and read through `content_view` (see docs/systems/worlds-and-visibility.md) — never a new boolean
- **Nested routes** (`/{parent_id}/children/{child_id}`) must first prove the PARENT belongs to the URL's campaign (see
  `locations/service._get_campaign_location`) — a GM check on the URL campaign alone lets any GM reach other campaigns' children
- **File uploads:** never a per-module `storage.py`. Add an `UploadKind` row to `shared/file_storage.py` and call
  `save_upload` / `delete_upload` (or `delete_owned_upload` for a key the client can write). Local disk in dev, R2 in prod.
  Reference callers: `locations/service.py`, `npcs/service.py`; tests in `tests/test_file_storage.py`

### 4. `backend/$MODULE_PATH/routes.py`
- Import: `from fastapi import APIRouter, Depends, status`, `from shared.database import get_db`, `from shared.dependencies import get_current_user`, `from auth.models import User`
- Standard 5 endpoints: `GET /` (list), `GET /{id}`, `POST /` (201), `PUT /{id}`, `DELETE /{id}`
- Pass `current_user.id` and `current_user.is_admin` to service functions

### 5. `backend/$MODULE_PATH/__init__.py`
- Export the router: `from .routes import router`

## After creating files

1. Register the router in `backend/main.py` — import it and call `app.include_router(...)` — **an `owner_type` (compendium) module goes in `COMPENDIUM_ROUTERS` instead** (members-only `?campaign_id`), wraps its get-by-id in `check_content_read(row, current_user, db)`, and gets a row in `tests/test_security_leaks.py › COMPENDIUM`
2. Run the Alembic migration:
   ```
   cd backend && alembic revision --autogenerate -m "add $MODULE_NAME table"
   alembic upgrade head
   ```
   - **Open the generated file and confirm it is not empty.** If the dev DB already has the table, autogenerate writes a
     `pass` body and the table exists nowhere in the chain (`c54f8b027131` shipped this way and broke every fresh build).
   - A **new** SQLAlchemy `Enum` column: autogenerate fails with `type does not exist`. Add `op.execute("CREATE TYPE myenum AS ENUM (...)")` in upgrade() BEFORE the `op.add_column` line, and `op.execute("DROP TYPE myenum")` in downgrade() AFTER dropping the column.
   - A new table using an **existing** PG enum (e.g. `ownertype`): `op.create_table()` fails with "type already exists" — use raw `op.execute("""CREATE TABLE ...""")` instead.
   - Migrations are expand → contract (add now, drop/rename in a later release).
3. Confirm the table was created
4. **Write tests** — create `backend/tests/test_$MODULE_NAME.py` following `docs/testing.md` (fixtures, required coverage per ownership model, the `*ListItem` round-trip class, the `gm_notes` stripping pattern). Templates by ownership model:
   - Campaign-scoped (NPCs, Locations): use `test_npcs.py` as the template
   - System/campaign owned (Encyclopedia, Loot Tables): use `test_encyclopedia.py` as the template
   - Admin-only compendium (Races, Backgrounds, Feats): use `test_races_backgrounds_feats.py` as the template
   - User-owned (Characters): use `test_characters.py` as the template
5. Run `pytest` from `backend/` and confirm all tests pass before marking the module complete
6. **Update the reference docs** — the new tables' columns in `docs/schema.md` (and the table count + area list in CLAUDE.md › Database Schema), the new routes in `docs/api.md` (and the prefix list in CLAUDE.md › API if it is a new prefix), the test file in `docs/backend-tests.md`, any column rationale in `docs/schema-notes.md`
7. **Restart the backend yourself** (never ask the user): `bash scripts/restart-backend.sh` with `run_in_background`, then
   confirm `/health`. A stale uvicorn silently serves the old code.

## Arguments
$ARGUMENTS
