"""E2E ONLY: builds the fixed world the responsive sweep (frontend/e2e/sweep.mjs) visits.

Never the dev database: `backend/.env`'s dnd_app_dev holds hand-built demo data (Robert's Yaara world). This script
works ONLY on a database whose name ends in `_e2e` or `_e2e_<n>` (one per E2E_SLOT, so parallel sessions never share
one), on a local host, and it refuses anything else before a single app module is imported. `scripts/e2e-up.sh`
asks this file for the URL (`--print-url`), so the refusal lives in one place. Tested by tests/test_seed_e2e.py.

Usage (from backend/, normally through scripts/e2e-up.sh):
    python seed_e2e.py --print-url [--slot N]   # the slot's database URL (after the checks)
    python seed_e2e.py --ensure-db  [--slot N]  # create the database if it is missing (slot N>0 copies slot 0)
    python seed_e2e.py              [--slot N]  # wipe the e2e users/worlds and build the world again

Everything is created through the real API (FastAPI TestClient) so grants, uploads and validation follow the app's
own rules, not a second copy of them. The ids it made are written to frontend/e2e/fixture.slot-N.json for routes.js.
"""
import argparse
import json
import os
import re
import struct
import sys
import zlib
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent

E2E_NAME = re.compile(r"^[A-Za-z0-9_]+_e2e(_[1-9][0-9]*)?$")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
BASE_DB = "dnd_app_e2e"

GM = {"email": "gm-e2e@example.com", "username": "e2e_gm", "password": "e2e-password"}
PLAYER = {"email": "player-e2e@example.com", "username": "e2e_player", "password": "e2e-password"}


# ── The guard (pure: no app imports) ─────────────────────────────────────────

def slot_from_env(value=None) -> int:
    raw = os.environ.get("E2E_SLOT", "0") if value is None else value
    try:
        slot = int(raw)
    except (TypeError, ValueError):
        raise SystemExit(f"E2E_SLOT must be a whole number, got {raw!r}")
    if slot < 0:
        raise SystemExit(f"E2E_SLOT must be 0 or more, got {slot}")
    return slot


def database_name_for_slot(slot: int) -> str:
    return BASE_DB if slot == 0 else f"{BASE_DB}_{slot}"


def require_e2e_database(url: str) -> None:
    """Refuse any database that is not an e2e one on this machine. The dev and test databases fail here."""
    from sqlalchemy.engine import make_url
    parsed = make_url(url)
    name = parsed.database or ""
    if not E2E_NAME.match(name):
        raise SystemExit(f"Refusing to touch database {name!r}: the e2e tooling only works on *_e2e or *_e2e_<n>.")
    host = parsed.host or "localhost"
    if host not in LOCAL_HOSTS:
        raise SystemExit(f"Refusing to touch database host {host!r}: the e2e tooling is local only.")


def e2e_database_url(slot: int, dev_url: str = None) -> str:
    """The slot's URL: the credentials of backend/.env's DATABASE_URL with the database swapped for the e2e one.
    Never the dev URL itself; E2E_DATABASE_URL overrides (and is checked the same way)."""
    from sqlalchemy.engine import make_url
    override = os.environ.get("E2E_DATABASE_URL")
    if override:
        require_e2e_database(override)
        return override
    if dev_url is None:
        from dotenv import dotenv_values
        dev_url = dotenv_values(BACKEND_DIR / ".env").get("DATABASE_URL") or ""
    if not dev_url:
        raise SystemExit("No DATABASE_URL in backend/.env to take the database credentials from.")
    url = make_url(dev_url).set(database=database_name_for_slot(slot)).render_as_string(hide_password=False)
    require_e2e_database(url)
    return url


def backend_port_for_slot(slot: int) -> int:
    """Must match scripts/e2e-up.sh (8001 + 10×slot)."""
    return 8001 + 10 * slot


def uploads_dir_for_slot(slot: int) -> Path:
    return BACKEND_DIR / f"uploads_e2e{'' if slot == 0 else f'_{slot}'}"


def fixture_path_for_slot(slot: int) -> Path:
    return REPO_ROOT / "frontend" / "e2e" / f"fixture.slot-{slot}.json"


# ── Creating the database ─────────────────────────────────────────────────────

def ensure_database(url: str, slot: int) -> str:
    """Create the slot's database if missing. Slot N>0 is copied from slot 0 when slot 0 exists (its system seeds
    took minutes to download; a copy takes a second). Returns 'exists', 'created' or 'copied'."""
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    require_e2e_database(url)
    name = make_url(url).database
    admin = create_engine(make_url(url).set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        have = {r[0] for r in conn.execute(text("SELECT datname FROM pg_database"))}
        if name in have:
            return "exists"
        if slot > 0 and BASE_DB in have:
            # A template must have no other connections; slot 0's own stack would hold some.
            try:
                conn.execute(text(f'CREATE DATABASE "{name}" TEMPLATE "{BASE_DB}"'))
                return "copied"
            except Exception as exc:  # slot 0 in use: start empty instead
                print(f"  could not copy {BASE_DB} ({exc.__class__.__name__}); creating {name} empty")
        conn.execute(text(f'CREATE DATABASE "{name}"'))
        return "created"


# ── Images (no Pillow in the venv: a plain PNG writer) ───────────────────────

def _png(width: int, height: int, pixel) -> bytes:
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            rows.extend(pixel(x, y))
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(rows), 6)) + chunk(b"IEND", b""))


def map_png() -> bytes:
    """A 1200×800 parchment map with a grid and a river: wide, like a real uploaded map."""
    def px(x, y):
        if abs((y - 400) - 120 * ((x / 1200) - 0.5) * 2) < 14:
            return (70, 110, 160)
        if x % 100 == 0 or y % 100 == 0:
            return (150, 120, 80)
        return (222, 200 - (y // 80), 160)
    return _png(1200, 800, px)


def portrait_png() -> bytes:
    """A 300×400 portrait-shaped image (taller than wide, like most portraits)."""
    return _png(300, 400, lambda x, y: (60 + x // 4, 50 + y // 6, 90))


# ── Seeding through the API ───────────────────────────────────────────────────

def _inventory_entry(uid, category, item, *, equipped=False, hand=None):
    """Mirrors frontend buildEntry(): a snapshot of the item plus the entry's own fields."""
    entry = {k: v for k, v in item.items() if k not in {"id", "owner_type", "owner_id", "created_at", "updated_at"}}
    if "category" in entry:
        entry["item_category"] = entry.pop("category")
    if "quantity" in entry:
        entry["item_quantity"] = entry.pop("quantity")
    entry.update({"uid": uid, "category": category, "source_id": item.get("id"), "quantity": 1,
                  "equipped": equipped, "attuned": False})
    if hand:
        entry["hand"] = hand
    return entry


class Api:
    def __init__(self, client):
        self.c = client

    def call(self, method, url, headers=None, expect=(200, 201), **kw):
        resp = self.c.request(method, url, headers=headers, **kw)
        if resp.status_code not in expect:
            raise SystemExit(f"{method} {url} -> {resp.status_code}: {resp.text[:500]}")
        return resp.json() if resp.content else None

    def account(self, who):
        self.call("POST", "/api/auth/register", json=who)
        token = self.call("POST", "/api/auth/login", json={"email": who["email"], "password": who["password"]})
        return {"Authorization": f"Bearer {token['access_token']}"}

    def share_all(self, gm, world_id, content_type, content_id, campaign_id):
        """Share the piece and every section it has with the campaign (the GM's "share everything")."""
        info = self.call("GET", f"/api/gm/worlds/{world_id}/grants/{content_type}/{content_id}", gm)
        self.call("PUT", f"/api/gm/worlds/{world_id}/grants/{content_type}/{content_id}", gm, json={
            "grantee_type": "campaign", "grantee_id": campaign_id, "piece": True,
            "sections": [s["key"] for s in info.get("sections", [])], "can_edit": False})

    def first(self, url, headers, name):
        rows = self.call("GET", url, headers)
        rows = rows.get("items", rows) if isinstance(rows, dict) else rows
        for r in rows:
            if r.get("name") == name:
                return r
        return None


def wipe(SessionLocal):
    """Remove every campaign, world and account but keep the system compendium. Goes through the app's own teardown
    (gm/campaigns/teardown.py): a TRUNCATE … CASCADE would also empty spells, items and classes, which carry a
    foreign key to campaigns for their homebrew rows."""
    from sqlalchemy import text
    from gm.campaigns.models import Campaign
    from gm.worlds.models import World
    from gm.campaigns import teardown
    with SessionLocal() as db:
        for c in db.query(Campaign).all():
            teardown.delete_campaign(db, c.id, c.name)
        for w in db.query(World).all():
            teardown.delete_world(db, w.id, w.created_by, w.name)
        db.execute(text("DELETE FROM feedback"))
        db.execute(text("DELETE FROM password_reset_tokens"))
        db.execute(text("DELETE FROM users"))
        db.commit()


def build(api: Api, backend_origin: str) -> dict:
    gm = api.account(GM)
    player = api.account(PLAYER)
    player_id = api.call("GET", "/api/auth/me", player)["id"]

    campaign = api.call("POST", "/api/gm/campaigns", gm, json={
        "name": "Sweep Campaign", "description": "The responsive sweep's campaign. Rebuilt on every e2e-up.",
        "edition": "5e"})
    cid, wid = campaign["id"], campaign["world_id"]
    invite = api.call("POST", f"/api/gm/campaigns/{cid}/invites", gm, json={"user_id": player_id})
    api.call("POST", f"/api/gm/campaigns/invites/{invite['id']}/accept", player)
    base = f"/api/gm/campaigns/{cid}"

    # Calendar: 12 months, a week, and two eras with a break between them.
    api.call("POST", f"{base}/calendar", gm, json={"name": "Reckoning of the Vale", "days_per_month": 30})
    months = ["Deepwinter", "Thawing", "Seedtime", "Greengrass", "Highsun", "Goldfield",
              "Harvest", "Leaffall", "Mistmoon", "Frostfall", "Longnight", "Yearsend"]
    for i, m in enumerate(months, 1):
        api.call("POST", f"{base}/calendar/months", gm, json={"name": m, "order_index": i})
    for i, d in enumerate(["Moonday", "Tideday", "Forgeday", "Hearthday", "Starday"], 1):
        api.call("POST", f"{base}/calendar/weekdays", gm, json={"name": d, "order_index": i})
    old_era = api.call("POST", f"{base}/calendar/eras", gm, json={
        "name": "Age of Embers", "abbreviation": "AE", "direction": "ascending", "era_oldest_year": 499})
    new_era = api.call("POST", f"{base}/calendar/eras", gm, json={
        "name": "Age of Ash", "abbreviation": "AA", "direction": "ascending", "is_current": True,
        "anchor_era_id": old_era["id"], "anchor_era_year": 500, "anchor_this_year": 1})
    api.call("PUT", f"{base}/calendar", gm, json={
        "current_era_id": new_era["id"], "current_year": 42, "current_month_order": 7, "current_day": 14})
    for era in (old_era, new_era):
        api.share_all(gm, wid, "era", era["id"], cid)

    # Locations: a region with a wide map and pins, and a town inside it.
    region = api.call("POST", f"{base}/locations", gm, json={
        "name": "The Ashen Vale", "location_type": "Region", "is_top_level": True,
        "description": "A long valley of burnt forest and new growth, where the old road meets the river. " * 3,
        "gm_notes": "The road is watched."})
    town = api.call("POST", f"{base}/locations", gm, json={
        "name": "Cinderford", "location_type": "Town", "parent_location_id": region["id"],
        "description": "A ferry town of six hundred souls."})
    the_map = api.call("POST", f"{base}/locations/{region['id']}/maps", gm, data={"name": "Vale Map"},
                       files={"file": ("vale.png", map_png(), "image/png")})
    pins = [
        api.call("POST", f"{base}/locations/{region['id']}/maps/{the_map['id']}/pins", gm, json={
            "x_percent": x, "y_percent": y, "label": label, "description": f"{label}, as the scouts saw it.",
            **({"linked_location_id": town["id"]} if label == "Cinderford" else {})})
        for x, y, label in [(32.0, 48.0, "Cinderford"), (61.5, 22.0, "The Burnt Tower"), (80.0, 70.0, "Old Ford")]
    ]
    for ct, i in [("location", region["id"]), ("location", town["id"]), ("map", the_map["id"])] + \
                 [("pin", p["id"]) for p in pins]:
        api.share_all(gm, wid, ct, i, cid)

    # An NPC with a portrait, living in the town.
    npc = api.call("POST", "/api/gm/campaigns/npcs", gm, json={
        "campaign_id": cid, "share_with_campaign": True, "name": "Maren Ashdown", "race": "Half-Elf",
        "occupation": "Ferry-mistress of Cinderford", "alignment": "Neutral Good", "status": "alive",
        "age": "54", "gender": "Female", "languages": ["Common", "Elvish", "Halfling"],
        "summary": "Runs the only ferry across the river and knows every face that crosses it.",
        "appearance": "Weathered, tall, a braid of grey hair and a ferryman's hook at her belt.",
        "personality_traits": "Dry humour; never forgets a debt.", "ideals": "The crossing is for everyone.",
        "bonds": "Her drowned son's boat, still moored.", "flaws": "Trusts no one in uniform.",
        "last_known_location_id": town["id"], "gm_notes": "She smuggles for the Ember Circle."})
    api.call("POST", f"/api/gm/campaigns/npcs/{npc['id']}/image", gm,
             files={"file": ("maren.png", portrait_png(), "image/png")})

    # An organization, shared, with the NPC as a member.
    org = api.call("POST", f"{base}/organizations", gm, json={
        "name": "The Ember Circle", "org_type": "Cult", "status": "secret",
        "summary": "Keepers of the fire that burned the Vale.", "goals": "Rekindle the old flame.",
        "beliefs": "What burns, renews.", "methods": "Smuggling, whispers, and the occasional fire."})
    api.call("POST", f"{base}/organizations/{org['id']}/members", gm, json={
        "person_type": "npc", "person_id": npc["id"], "role": "Ferry contact"})
    api.share_all(gm, wid, "organization", org["id"], cid)

    # Timeline: events in both eras, a long one across the era break, two on one date.
    events = [
        {"title": "The First Ferry", "era_id": old_era["id"], "year": 120},
        {"title": "The Tower Is Raised", "era_id": old_era["id"], "year": 350, "month_order": 3, "day": 1},
        {"title": "The Long Burning", "era_id": old_era["id"], "year": 480, "end_era_id": new_era["id"],
         "end_year": 12, "description": "Thirty-two years of fire, from the last decades of the Age of Embers "
                                        "into the first of the Age of Ash."},
        {"title": "Cinderford Rebuilt", "era_id": new_era["id"], "year": 30, "month_order": 5, "day": 9},
        {"title": "The Ferry Toll Riots", "era_id": new_era["id"], "year": 30, "month_order": 5, "day": 9},
        {"title": "The Party Arrives", "era_id": new_era["id"], "year": 42, "month_order": 7, "day": 14},
    ]
    for e in events:
        api.call("POST", f"{base}/timeline", gm, json={**e, "share_with_campaign_id": cid})

    # Characters: the densest sheets. The player plays two, the GM one (shared so the player sees it too).
    weapons = {w["name"]: w for w in api.call("GET", "/api/encyclopedia/items/weapons", gm)}
    armor = {a["name"]: a for a in api.call("GET", "/api/encyclopedia/items/armor", gm)}
    def inv(*entries):
        return [e for e in entries if e is not None]
    def maybe(table, name, uid, category, **kw):
        return _inventory_entry(uid, category, table[name], **kw) if name in table else None

    fighter = api.call("POST", "/api/characters", player, json={
        "campaign_id": cid, "name": "Kestrel Vane", "race": "Human", "char_class": "Fighter", "level": 20,
        "background": "Soldier", "alignment": "Lawful Neutral",
        "strength": 20, "dexterity": 14, "constitution": 18, "intelligence": 16, "wisdom": 12, "charisma": 10,
        "experience_points": 355000,
        "backstory": "Once a mind-soldier of the Tower. " * 8,
        "character_data": {
            "subclass": "Psi Warrior", "fighting_style": "Defense", "hp_rolls": 140, "current_hp": 180,
            "skill_proficiencies": ["Athletics", "Perception", "Intimidation", "History"],
            "psionic_energy_used": 3,
            "inventory": inv(maybe(weapons, "Longsword", "e2e-longsword", "weapons", hand="main"),
                             maybe(armor, "Shield", "e2e-shield", "armor", hand="off"),
                             maybe(armor, "Plate", "e2e-plate", "armor", equipped=True),
                             maybe(weapons, "Heavy Crossbow", "e2e-crossbow", "weapons")),
        }})
    barbarian = api.call("POST", "/api/characters", player, json={
        "campaign_id": cid, "name": "Grusk Ironhide", "race": "Half-Orc", "char_class": "Barbarian", "level": 12,
        "background": "Outlander", "alignment": "Chaotic Good",
        "strength": 20, "dexterity": 14, "constitution": 18, "intelligence": 8, "wisdom": 12, "charisma": 10,
        "character_data": {
            "subclass": "Path of the Berserker", "hp_rolls": 80, "current_hp": 110, "rages_used": 1,
            "skill_proficiencies": ["Athletics", "Survival"],
            "inventory": inv(maybe(weapons, "Greataxe", "e2e-greataxe", "weapons", hand="both"),
                             maybe(weapons, "Javelin", "e2e-javelin", "weapons")),
        }})
    # A level-up waiting, so the sweep can open the level-up wizard (12 → 13) as the player.
    api.call("PUT", f"/api/characters/{barbarian['id']}", gm, json={"level_up_pending": True})
    wizard = api.call("POST", "/api/characters", gm, json={
        "campaign_id": cid, "name": "Ilsabet Morrow", "race": "High Elf", "char_class": "Wizard", "level": 17,
        "background": "Sage", "alignment": "Neutral",
        "strength": 8, "dexterity": 14, "constitution": 14, "intelligence": 20, "wisdom": 12, "charisma": 10,
        "character_data": {
            "subclass": "School of Evocation", "hp_rolls": 70, "current_hp": 85,
            "skill_proficiencies": ["Arcana", "History", "Investigation"],
            "cantrips": ["Fire Bolt", "Mage Hand", "Prestidigitation", "Light", "Ray of Frost"],
            "spellbook": ["Magic Missile", "Shield", "Detect Magic", "Burning Hands", "Misty Step", "Fireball",
                          "Counterspell", "Haste", "Wall of Fire", "Cone of Cold", "Chain Lightning",
                          "Delayed Blast Fireball", "Sunburst"],
            "prepared_spells": ["Magic Missile", "Shield", "Misty Step", "Fireball", "Counterspell", "Haste",
                                "Wall of Fire", "Cone of Cold", "Chain Lightning"],
        }})
    api.share_all(gm, wid, "character", wizard["id"], cid)

    # A session note with an image, shared with the campaign.
    session = api.call("POST", f"{base}/sessions", gm, json={
        "session_number": 1, "title": "Across the River", "real_world_date": "2026-12-20",
        "era_id": new_era["id"], "year": 42, "month_order": 7, "day": 14, "share_with_campaign": True,
        "summary": "The party reached Cinderford and met Maren at the ferry.",
        "content": "<h2>The crossing</h2><p>" + "The river was high and the ferry slow. " * 20 + "</p>"
                   "<ul><li>Paid the toll in silver</li><li>Saw the Ember Circle's mark</li></ul>",
        "gm_notes": "Maren lied about the cargo."})
    # The editor embeds an uploaded image by its absolute URL (SessionDetail: uploadUrl(image_url)), on this slot's API.
    image = api.call("POST", f"{base}/sessions/{session['id']}/images", gm,
                     files={"file": ("crossing.png", map_png(), "image/png")})
    api.call("PUT", f"{base}/sessions/{session['id']}", gm, json={
        "content": session["content"] + f'<p><img src="{backend_origin}/{image["image_url"]}" alt="The crossing"></p>'})
    api.call("POST", f"{base}/sessions/{session['id']}/npcs", gm, json={"npc_id": npc["id"]})

    api.call("POST", f"{base}/encounters", gm, json={
        "name": "Ambush at the Ford", "character_ids": [fighter["id"], barbarian["id"], wizard["id"]]})

    spell = api.first("/api/encyclopedia/spells", gm, "Fireball")
    weapon = weapons.get("Longsword")
    return {
        "accounts": {"gm": {k: GM[k] for k in ("email", "password")},
                     "player": {k: PLAYER[k] for k in ("email", "password")}},
        "campaignId": cid, "campaignName": campaign["name"], "worldId": wid,
        "characters": {"fighter": fighter["id"], "barbarian": barbarian["id"], "wizard": wizard["id"]},
        "npcId": npc["id"], "locationId": region["id"], "organizationId": org["id"], "sessionId": session["id"],
        "spellId": spell["id"] if spell else None,
        "item": {"category": "weapons", "id": weapon["id"]} if weapon else None,
        "className": "Fighter", "subclassName": "Psi Warrior",
    }


def seed(url: str, slot: int) -> dict:
    require_e2e_database(url)
    # Point the app at the e2e database and uploads BEFORE any app module reads its settings.
    os.environ["DATABASE_URL"] = url
    os.environ["UPLOADS_DIR"] = str(uploads_dir_for_slot(slot))
    os.environ["STORAGE_BACKEND"] = "local"
    os.environ["EMAIL_BACKEND"] = "console"
    os.environ["ADMIN_NOTIFY_EMAIL"] = ""
    sys.path.insert(0, str(BACKEND_DIR))
    import shutil
    from fastapi.testclient import TestClient
    from sqlalchemy import update
    from shared.database import engine, SessionLocal
    if str(engine.url.database) != str(__import__("sqlalchemy").engine.make_url(url).database):
        raise SystemExit("The app engine is not on the e2e database; refusing to seed.")
    from main import app
    from auth.models import User

    wipe(SessionLocal)
    shutil.rmtree(uploads_dir_for_slot(slot), ignore_errors=True)
    uploads_dir_for_slot(slot).mkdir(parents=True, exist_ok=True)
    with TestClient(app) as client:
        fixture = build(Api(client), f"http://localhost:{backend_port_for_slot(slot)}")
    # The GM is also the admin, so the sweep reaches /admin/feedback.
    with SessionLocal() as db:
        db.execute(update(User).where(User.email == GM["email"]).values(is_admin=True))
        db.commit()
    fixture["slot"] = slot
    path = fixture_path_for_slot(slot)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(fixture, indent=2) + "\n", encoding="utf-8")
    return fixture


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--slot", default=None, help="E2E slot (default: $E2E_SLOT or 0)")
    p.add_argument("--print-url", action="store_true")
    p.add_argument("--ensure-db", action="store_true")
    args = p.parse_args(argv)
    slot = slot_from_env(args.slot)
    url = e2e_database_url(slot)
    if args.print_url:
        print(url)
        return
    if args.ensure_db:
        print(f"{database_name_for_slot(slot)}: {ensure_database(url, slot)}")
        return
    fixture = seed(url, slot)
    print(f"Seeded {database_name_for_slot(slot)} -> {fixture_path_for_slot(slot).relative_to(REPO_ROOT)}")


if __name__ == "__main__":
    main()
