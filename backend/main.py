import os
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from config import settings
from shared.dependencies import require_campaign_query_member
from shared.email import check_email_config
from shared.file_storage import LocalStorage, get_storage
from auth.routes import router as auth_router
from gm import campaigns_router, npcs_router, loot_tables_router, locations_router, calendar_router, timeline_router, organizations_router, session_notes_router, encounters_router, worlds_router, anchors_router
from players.characters.routes import router as characters_router
from feedback import router as feedback_router, admin_router as feedback_admin_router, helper_router as feedback_helper_router, log_key_problems
from players.races import router as races_router
from players.backgrounds import router as backgrounds_router
from players.feats import router as feats_router
from players.classes import router as classes_router
from shared.encyclopedia import bestiary_router, spells_router, armor_router, weapons_router, adventuring_gear_router, potions_router, food_drink_router, magic_items_router

# No Base.metadata.create_all() here: ALEMBIC OWNS THE SCHEMA, in dev and production alike. Creating
# tables at import let a model ship without a migration (it worked locally, then broke a fresh DB), and
# a server started against an empty DB before `alembic upgrade head` would create tables alembic then
# fails on. start.sh and scripts/restart-backend.sh run the migrations first; tests build their own
# schema in conftest.py. CI's `alembic check` fails if a model and the migrations disagree.

def docs_routes(enabled: bool) -> dict:
    """/docs, /redoc and /openapi.json exist only when API_DOCS=true (local dev). Production leaves it unset."""
    if enabled:
        return {"docs_url": "/docs", "redoc_url": "/redoc", "openapi_url": "/openapi.json"}
    return {"docs_url": None, "redoc_url": None, "openapi_url": None}


app = FastAPI(title=f"{settings.app_name} API", **docs_routes(settings.api_docs))

# CORS middleware for frontend — origins come from ALLOWED_ORIGINS (config.py), defaulting to the
# local dev frontends. Never "*": with allow_credentials that would be rejected by browsers anyway.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Uploaded files (shared/file_storage.py). With local storage the API serves them itself at /uploads;
# with R2 (production) the browser loads them from the bucket's public URL and this mount is absent.
# get_storage() also fails fast here if STORAGE_BACKEND=r2 is missing its credentials.
_storage = get_storage()
check_email_config()  # EMAIL_BACKEND=postmark without its token/sender stops startup
log_key_problems()  # bad FEEDBACK_KEY_* settings are only logged
if isinstance(_storage, LocalStorage):
    os.makedirs(_storage.root, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=_storage.root), name="uploads")

def include_rules_router(target: FastAPI, router, enabled: bool, **kwargs) -> None:
    """Mount a router that serves D&D rules content, unless RULES_ENABLED=false (production, until they are ready)."""
    if enabled:
        target.include_router(router, **kwargs)


# Include routers
app.include_router(auth_router)
app.include_router(worlds_router)
app.include_router(anchors_router)
app.include_router(campaigns_router)
include_rules_router(app, characters_router, settings.rules_enabled)
app.include_router(npcs_router)
include_rules_router(app, loot_tables_router, settings.rules_enabled)
# World content (docs/systems/worlds-and-visibility.md) is mounted under BOTH addresses: inside a campaign, and directly
# on the world so a GM can build it before any campaign exists. The routes take the world from scope_world_id
# (gm/worlds/access.py); tests/test_worlds.py runs every one through both.
WORLD_CONTENT_ROUTERS = [
    (locations_router, "locations"),
    (calendar_router, "calendar"),
    (timeline_router, "timeline"),
    (organizations_router, "organizations"),
]
for _router, _segment in WORLD_CONTENT_ROUTERS:
    app.include_router(_router, prefix=f"/api/gm/campaigns/{{campaign_id}}/{_segment}")
    app.include_router(_router, prefix=f"/api/gm/worlds/{{world_id}}/{_segment}")
app.include_router(session_notes_router)
include_rules_router(app, encounters_router, settings.rules_enabled)
app.include_router(feedback_router)
app.include_router(feedback_admin_router)
app.include_router(feedback_helper_router)  # opened by its own key, not a login; 404 unless FEEDBACK_KEY_* are set

# Compendium routers: `?campaign_id=N` merges campaign N's homebrew into a list, so only N's members may pass it — and
# (T7) anyone who can see one of N's characters, so a character shared across campaigns renders its sheet.
# (Detail routes check the row's owner with check_content_read.) Tested in tests/test_security_leaks.py.
COMPENDIUM_ROUTERS = [
    races_router, backgrounds_router, feats_router, classes_router,
    bestiary_router, spells_router, armor_router, weapons_router,
    adventuring_gear_router, potions_router, food_drink_router, magic_items_router,
]
for _router in COMPENDIUM_ROUTERS:
    include_rules_router(app, _router, settings.rules_enabled, dependencies=[Depends(require_campaign_query_member)])

@app.get("/")
def read_root():
    return {"message": f"{settings.app_name} API is running!"}

@app.get("/health")
def health_check():
    return {"status": "healthy"}
