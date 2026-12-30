import os

# Override DATABASE_URL before any app code is imported so the test DB is used
# for engine creation and all queries. (main.py creates no tables — the session fixture below
# builds the test schema itself; alembic owns the real one.)
from dotenv import load_dotenv

load_dotenv()  # load backend/.env for DATABASE_URL and SECRET_KEY
_dev_url = os.environ.get("DATABASE_URL", "")
_test_url = _dev_url.replace("dnd_app_dev", "dnd_app_test")
# scripts/test-backend.sh runs parts of the suite at once. Each part needs its own database, because the session fixture
# below drops the whole schema.
_shard, _, _shards = os.environ.get("TEST_DB_SHARD", "").partition("/")  # "3/10" = part 3 of 10
if _shard:
    from sqlalchemy import create_engine as _create_engine, text as _text
    from sqlalchemy.engine import make_url
    _url = make_url(_test_url)
    assert _url.database == "dnd_app_test" and 1 <= int(_shard) <= int(_shards), "TEST_DB_SHARD must look like 3/10"
    _name = f"dnd_app_test_{_shard}"
    _server = _create_engine(_url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with _server.connect() as _conn:
        if not _conn.scalar(_text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": _name}):
            _conn.execute(_text(f'CREATE DATABASE "{_name}"'))
    _server.dispose()
    # Not waiting for the disk on each commit is safe for throwaway data.
    _url = _url.set(database=_name).update_query_dict({"options": "-csynchronous_commit=off"})
    _test_url = _url.render_as_string(hide_password=False)
os.environ["DATABASE_URL"] = _test_url

# Uploads made by tests go to a throwaway folder, never into backend/uploads (the dev files), and
# always to local storage even if the shell has STORAGE_BACKEND=r2 set.
import tempfile  # noqa: E402

os.environ["UPLOADS_DIR"] = tempfile.mkdtemp(prefix="dnd_test_uploads_")
os.environ["STORAGE_BACKEND"] = "local"
# Sign-up is open in tests, whatever backend/.env says (test_signup_code.py sets its own code).
os.environ["SIGNUP_CODE"] = ""
# The feedback helper's routes are off unless a test turns them on (test_feedback_helper.py).
os.environ["FEEDBACK_KEY_HASH"] = ""
os.environ["FEEDBACK_KEY_EXPIRES"] = ""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from shared.database import Base, get_db
from main import app

_engine = create_engine(os.environ["DATABASE_URL"])
_SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine)

# Tables with circular FKs that must be nullified before deletion/drop.
# (None today: the calendar's current date, the one cycle, moved to campaigns in World vs campaign T4.)
_CIRCULAR_FK_NULLIFIERS = []


def pytest_collection_modifyitems(items):
    """Part 3 of 10 runs every 10th test, starting from the third: together the parts run each test exactly once."""
    if _shard:
        items[:] = items[int(_shard) - 1::int(_shards)]


@pytest.fixture(scope="session", autouse=True)
def _create_tables():
    # Drop and recreate at session start so stale schemas from model changes or
    # interrupted runs never cause "UndefinedColumn" failures.
    with _engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    Base.metadata.create_all(bind=_engine)
    yield
    with _engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))


@pytest.fixture(autouse=True)
def _reset_login_rate_limit():
    """The failed-login throttle is process memory; never let one test's failures leak into the next."""
    from auth import rate_limit
    from shared import email
    rate_limit.reset()
    email.reset_outbox()
    yield
    rate_limit.reset()
    email.reset_outbox()


@pytest.fixture(autouse=True)
def _clean_tables(_create_tables):
    yield
    with _engine.begin() as conn:
        for stmt in _CIRCULAR_FK_NULLIFIERS:
            conn.execute(text(stmt))
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())


@pytest.fixture
def client():
    def _override_get_db():
        db = _SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Low-level helpers — thin wrappers used across test modules
# ---------------------------------------------------------------------------

def register(client, *, email="user@example.com", username="testuser", password="password123"):
    return client.post("/api/auth/register", json={
        "email": email,
        "username": username,
        "password": password,
    })


def get_token(client, *, email="user@example.com", password="password123"):
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    return resp.json()["access_token"]


def auth_headers(client, *, email="user@example.com", password="password123"):
    return {"Authorization": f"Bearer {get_token(client, email=email, password=password)}"}


# ---------------------------------------------------------------------------
# Higher-level helpers — build common test objects
# ---------------------------------------------------------------------------

def make_user(client, n=1):
    """Register user N and return (headers, user_id)."""
    email = f"user{n}@example.com"
    username = f"user{n}"
    register(client, email=email, username=username)
    headers = auth_headers(client, email=email)
    user_id = client.get("/api/auth/me", headers=headers).json()["id"]
    return headers, user_id


def make_admin(client, n=99):
    """Register user N, flip is_admin=True in the DB, return (headers, user_id)."""
    email = f"admin{n}@example.com"
    username = f"admin{n}"
    register(client, email=email, username=username)
    # Flip is_admin directly — no API endpoint for this
    with _SessionLocal() as db:
        from auth.models import User
        user = db.query(User).filter(User.email == email).first()
        user.is_admin = True
        db.commit()
    headers = auth_headers(client, email=email)
    user_id = client.get("/api/auth/me", headers=headers).json()["id"]
    return headers, user_id


def make_campaign(client, gm_headers, *, name="Test Campaign"):
    """Create a campaign and return its id."""
    resp = client.post(
        "/api/gm/campaigns",
        json={"name": name, "description": "A test campaign"},
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def make_world(client, gm_headers, *, name="Yaara"):
    """Create a world and return its id."""
    resp = client.post("/api/gm/worlds", json={"name": name, "description": "A test world"}, headers=gm_headers)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def make_campaign_in_world(client, gm_headers, world_id, *, name="Second Campaign"):
    """Create a campaign inside an existing world and return its id."""
    resp = client.post("/api/gm/campaigns", json={"name": name, "world_id": world_id}, headers=gm_headers)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def world_of(client, headers, campaign_id):
    """The world id a campaign belongs to."""
    resp = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["world_id"]


def invite_player(client, gm_headers, campaign_id, player_user_id):
    """Make a user a player of the campaign: the GM invites, then the player accepts (the consent step).

    Signature kept from the old direct-add helper, so the player's own token is minted here from their id.
    """
    from shared.security import create_access_token
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/invites",
        json={"user_id": player_user_id},
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    player_headers = {"Authorization": f"Bearer {create_access_token(data={'sub': str(player_user_id)})}"}
    accept = client.post(f"/api/gm/campaigns/invites/{resp.json()['id']}/accept", headers=player_headers)
    assert accept.status_code == 200, accept.text


ALL_NPC_SECTIONS = ["identity", "appearance", "personality", "backstory", "whereabouts", "stats"]
# Every section of each revealable type (gm/worlds/visibility.py REVEALABLE_TYPES), spelled out so a test notices a
# change to the registry.
ALL_SECTIONS = {
    "npc": ALL_NPC_SECTIONS,
    "location": ["details", "lore", "environment", "adventure"],
    "organization": ["details", "beliefs", "members"],
    "map": [],
    "pin": ["description"],
    "era": [],
    "timeline_event": ["description", "start", "end"],
    "session": [],
    "character": [],
}


def share(client, gm_headers, world_id, content_type, content_id, *, campaign_id=None, user_id=None,
          piece=True, sections=None, can_edit=False):
    """Grant a piece of world content (and sections; every section of its type by default) to a campaign or a
    player. Replaces what that grantee had of the piece. Returns the piece's grants."""
    assert (campaign_id is None) != (user_id is None), "give exactly one grantee"
    if sections is None:
        sections = ALL_SECTIONS[content_type]
    body = {
        "grantee_type": "campaign" if campaign_id is not None else "user",
        "grantee_id": campaign_id if campaign_id is not None else user_id,
        "piece": piece,
        "sections": sections,
        "can_edit": can_edit,
    }
    resp = client.put(f"/api/gm/worlds/{world_id}/grants/{content_type}/{content_id}", json=body, headers=gm_headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


def share_npc_with_campaign(client, gm_headers, npc_id, campaign_id, **kwargs):
    """Share an NPC (everything, by default) with a campaign — the grants-era 'visible to players'."""
    return share_with_campaign(client, gm_headers, "npc", npc_id, campaign_id, **kwargs)


def share_with_campaign(client, gm_headers, content_type, content_id, campaign_id, **kwargs):
    """Share a piece of world content (everything, by default) with a campaign — the grants-era 'visible to players'.
    A map / pin shows only while its location / map is visible too."""
    world_id = world_of(client, gm_headers, campaign_id)
    return share(client, gm_headers, world_id, content_type, content_id, campaign_id=campaign_id, **kwargs)
