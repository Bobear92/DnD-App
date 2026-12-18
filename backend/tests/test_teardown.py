"""Deleting a campaign or a world leaves nothing behind (gm/campaigns/teardown.py, delete-campaign-world 2026-12-10).

  - TestOrphanGuard: the SCHEMA guard. Every FK that does not cascade is to `users` or one teardown deletes on purpose;
    every loose `_id` column is in a registered polymorphic table; every homebrew table is CampaignOwned; the location
    link types match the schema's Literal. A new table that could be orphaned fails here.
  - TestCampaignDeleteLeavesNothing / TestWorldDeleteLeavesNothing: count EVERY table's rows (and every upload file)
    before and after deleting a fully loaded campaign / world — they must match exactly.
  - TestMovedCharacterVersions: deleting either campaign of a moved character keeps the other version, portrait and all.
  - TestPlayerGrants: a player's own grants in a world go once they are in no campaign of it (delete or removal).
  - TestConfirmName / TestDeletePreview / TestDeleteAuth: the typed-name guard, the dialog's counts, GM only.
  - TestSingleDeletesTakeTheirFiles / TestLocationLinkTypes: the single deletes that leaked, and the link types.
"""
import io
import os
from pathlib import Path

import pytest
from sqlalchemy import Boolean, Enum as SAEnum, Float, Integer, JSON, Numeric, String, Text, func, select
from sqlalchemy.dialects.postgresql import JSONB
from typing import get_args

import main  # noqa: F401  — every model mapped
from gm.campaigns import teardown
from gm.campaigns.campaign_tools.locations.links import LINKABLE_TYPES
from gm.campaigns.campaign_tools.locations.schemas import LinkContentType
from players.characters.models import CharacterLocation, CharacterNpc, CharacterTimelineEvent
from players.classes.models import ClassFeature, CharacterClass
from shared.database import Base
from shared.enums import OwnerType
from shared.ownership import CampaignOwned, campaign_owned_models
from tests.conftest import (
    _SessionLocal, _engine, invite_player, make_campaign, make_campaign_in_world, make_user, make_world, share,
)
from tests.test_characters import CHAR_PAYLOAD

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 20
MP3 = b"ID3\x03\x00\x00\x00fake-mp3-bytes"
UPLOADS = Path(os.environ["UPLOADS_DIR"])


# ── Helpers ───────────────────────────────────────────────────────────────────

def _counts() -> dict:
    with _engine.connect() as conn:
        return {t.name: conn.execute(select(func.count()).select_from(t)).scalar() for t in Base.metadata.sorted_tables}


def _files() -> set:
    return {str(p.relative_to(UPLOADS)) for p in UPLOADS.rglob("*") if p.is_file()}


def _png(client, url, h):
    r = client.post(url, files={"file": ("a.png", io.BytesIO(PNG), "image/png")}, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()


def _mp3(client, url, h):
    r = client.post(url, files={"file": ("a.mp3", io.BytesIO(MP3), "audio/mpeg")}, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()


def _ok(resp, *codes):
    assert resp.status_code in (codes or (200, 201)), resp.text
    return resp.json()


def _value_for(column):
    t = column.type
    if isinstance(t, SAEnum):
        return list(t.enum_class)[0] if t.enum_class else t.enums[0]
    if isinstance(t, (JSON, JSONB)):
        return {}
    if isinstance(t, Boolean):
        return False
    if isinstance(t, (Integer, Float, Numeric)):
        return 1
    if isinstance(t, (String, Text)):
        return "x"
    raise AssertionError(f"no filler for {column.table.name}.{column.name} ({t!r})")


def _row(model, **fixed):
    """A row of any model with every required column filled — so a NEW homebrew table is covered with no test edit."""
    values = dict(fixed)
    for col in model.__table__.columns:
        if col.name in values or col.primary_key or col.nullable or col.default is not None or col.server_default is not None:
            continue
        values[col.name] = _value_for(col)
    return model(**values)


def _homebrew(campaign_id) -> dict:
    """One homebrew row in EVERY CampaignOwned table (+ a feature under the homebrew class). Returns {table: id}."""
    ids = {}
    with _SessionLocal() as db:
        for model in campaign_owned_models():
            owner_type = model.__table__.c.owner_type
            kind = OwnerType.campaign if isinstance(owner_type.type, SAEnum) else "campaign"
            row = _row(model, owner_type=kind, owner_id=campaign_id, name=f"Brew {model.__tablename__}")
            db.add(row)
            db.flush()
            ids[model.__tablename__] = row.id
        db.add(_row(ClassFeature, class_id=ids[CharacterClass.__tablename__]))
        db.commit()
    return ids


def _world_content(client, h, wid) -> dict:
    """World-level content (it survives a campaign delete). NPC with image + music, location with a map, an era, an
    event."""
    npc = _ok(client.post("/api/gm/campaigns/npcs", json={"name": "Gareth", "race": "Human", "world_id": wid}, headers=h))["id"]
    _png(client, f"/api/gm/campaigns/npcs/{npc}/image", h)
    _mp3(client, f"/api/gm/campaigns/npcs/{npc}/music", h)
    base = f"/api/gm/worlds/{wid}"
    loc = _ok(client.post(f"{base}/locations", json={"name": "Town"}, headers=h))["id"]
    m = client.post(f"{base}/locations/{loc}/maps", data={"name": "Plan"},
                    files={"file": ("m.png", io.BytesIO(PNG), "image/png")}, headers=h)
    map_id = _ok(m)["id"]
    _ok(client.post(f"{base}/locations/{loc}/maps/{map_id}/pins", json={"x_percent": 5, "y_percent": 5, "label": "X"},
                    headers=h))
    _ok(client.post(f"{base}/calendar", json={"name": "Cal"}, headers=h))
    era = _ok(client.post(f"{base}/calendar/eras", json={"name": "Age", "abbreviation": "AG", "direction": "ascending"},
                          headers=h))["id"]
    event = _ok(client.post(f"{base}/timeline", json={"title": "The Fall", "era_id": era, "year": 1}, headers=h))["id"]
    _ok(client.post(f"{base}/locations/{loc}/links", json={"content_type": "npc", "content_id": npc}, headers=h))
    org = _ok(client.post(f"{base}/organizations", json={"name": "Council"}, headers=h))["id"]
    _png(client, f"{base}/organizations/{org}/image", h)
    _ok(client.post(f"{base}/organizations/{org}/members", json={"person_type": "npc", "person_id": npc}, headers=h))
    for content_type, content_id in (("location", loc), ("timeline_event", event)):
        _ok(client.post(f"/api/anchors/organization/{org}/{content_type}/existing", json={"content_id": content_id},
                        headers=h), 201)
    return {"npc": npc, "organization": org, "location": loc, "map": map_id, "era": era, "event": event}


def _loaded_campaign(client, h_gm, wid, world, players, *, invitee_id=None, name="Doomed") -> dict:
    """A campaign with one of everything a campaign can own, plus grants of world content to it and its players."""
    cid = make_campaign_in_world(client, h_gm, wid, name=name)
    for _, uid in players:
        invite_player(client, h_gm, cid, uid)
    if invitee_id:
        _ok(client.post(f"/api/gm/campaigns/{cid}/invites", json={"user_id": invitee_id}, headers=h_gm), 201)
    h_p, uid_p = players[0]
    char = _ok(client.post("/api/characters", json={**CHAR_PAYLOAD, "campaign_id": cid}, headers=h_p), 201)["id"]
    _png(client, f"/api/characters/{char}/image", h_p)
    _mp3(client, f"/api/characters/{char}/music", h_p)
    with _SessionLocal() as db:
        db.add(CharacterNpc(character_id=char, npc_id=world["npc"]))
        db.add(CharacterTimelineEvent(character_id=char, event_id=world["event"]))
        db.add(CharacterLocation(character_id=char, location_id=world["location"]))
        db.commit()

    _ok(client.post(f"/api/gm/worlds/{wid}/organizations/{world['organization']}/members",
                    json={"person_type": "character", "person_id": char}, headers=h_gm), 201)

    s_base = f"/api/gm/campaigns/{cid}/sessions"
    session = _ok(client.post(s_base, json={"title": "Session 1"}, headers=h_gm), 201)["id"]
    _png(client, f"{s_base}/{session}/images", h_gm)
    _mp3(client, f"{s_base}/{session}/music", h_gm)
    _ok(client.post(f"{s_base}/{session}/characters", json={"character_id": char}, headers=h_gm), 201)
    _ok(client.post(f"{s_base}/{session}/npcs", json={"npc_id": world["npc"]}, headers=h_gm), 201)
    _ok(client.post(f"/api/gm/campaigns/{cid}/encounters", json={"name": "Ambush", "character_ids": [char]},
                    headers=h_gm), 201)

    brew = _homebrew(cid)
    for content_type, model in LINKABLE_TYPES.items():  # a link to every linkable kind of homebrew
        if issubclass(model, CampaignOwned):
            _ok(client.post(f"/api/gm/worlds/{wid}/locations/{world['location']}/links",
                            json={"content_type": content_type, "content_id": brew[model.__tablename__]}, headers=h_gm))

    share(client, h_gm, wid, "npc", world["npc"], campaign_id=cid)
    share(client, h_gm, wid, "location", world["location"], user_id=uid_p)
    share(client, h_gm, wid, "organization", world["organization"], campaign_id=cid)
    share(client, h_gm, wid, "character", char, campaign_id=cid)
    share(client, h_gm, wid, "session", session, user_id=uid_p)
    return {"campaign": cid, "character": char, "session": session, "brew": brew}


# ── The schema guard ──────────────────────────────────────────────────────────

class TestOrphanGuard:
    def test_every_non_cascading_fk_is_to_users_or_deleted_on_purpose(self):
        offenders = [
            (t.name, c.name, fk.column.table.name)
            for t in Base.metadata.sorted_tables for c in t.columns for fk in c.foreign_keys
            if fk.ondelete is None and fk.column.table.name != "users" and (t.name, c.name) not in teardown.STRICT_FKS
        ]
        assert offenders == [], (
            "A foreign key with no ON DELETE would block (or orphan) a delete. Give it ondelete='CASCADE'/'SET NULL', "
            "or delete it explicitly in gm/campaigns/teardown.py and add it to STRICT_FKS.")

    def test_tables_that_outlive_deletes_only_set_null(self):
        """A table registered as outliving deletes (feedback) must never cascade away with a campaign or world."""
        tables = {t.name: t for t in Base.metadata.sorted_tables}
        for name in teardown.OUTLIVES_DELETES:
            fks = [(c.name, fk.ondelete) for c in tables[name].columns for fk in c.foreign_keys
                   if fk.column.table.name != "users"]
            assert fks and all(ondelete == "SET NULL" for _, ondelete in fks), (name, fks)

    def test_strict_fks_still_exist(self):
        present = {(t.name, c.name) for t in Base.metadata.sorted_tables for c in t.columns
                   for fk in c.foreign_keys if fk.ondelete is None}
        assert teardown.STRICT_FKS <= present

    def test_every_loose_id_column_is_a_registered_polymorphic_reference(self):
        loose = {(t.name, c.name) for t in Base.metadata.sorted_tables for c in t.columns
                 if c.name.endswith("_id") and not c.primary_key and not c.foreign_keys}
        unregistered = {(t, c) for t, c in loose if t not in teardown.POLYMORPHIC_TABLES}
        assert unregistered == set(), (
            "An id column with no foreign key is never deleted with what it points at. Make it a ForeignKey, or "
            "register its table in teardown.POLYMORPHIC_TABLES and clean it up there (with a test here).")

    def test_every_table_with_an_owner_is_campaign_owned(self):
        owned = {m.__tablename__ for m in campaign_owned_models()}
        with_owner = {t.name for t in Base.metadata.sorted_tables if "owner_type" in t.columns}
        assert with_owner == owned
        assert len(owned) == 13

    def test_link_types_match_the_schema(self):
        assert set(LINKABLE_TYPES) == set(get_args(LinkContentType))

    def test_deleting_any_linkable_row_takes_its_links(self, client):
        """Every linkable model has the delete listener: an ORM delete of each one (as every service does) leaves no
        link behind."""
        from gm.campaigns.campaign_tools.locations.models import LocationLink
        h_gm, _ = make_user(client, 1)
        wid = make_world(client, h_gm)
        world = _world_content(client, h_gm, wid)  # links its NPC
        brew = _homebrew(make_campaign_in_world(client, h_gm, wid))
        for content_type, model in LINKABLE_TYPES.items():
            if issubclass(model, CampaignOwned):
                _ok(client.post(f"/api/gm/worlds/{wid}/locations/{world['location']}/links",
                                json={"content_type": content_type, "content_id": brew[model.__tablename__]},
                                headers=h_gm))
        ids = {**{t: brew[m.__tablename__] for t, m in LINKABLE_TYPES.items() if issubclass(m, CampaignOwned)},
               "npc": world["npc"]}
        assert set(ids) == set(LINKABLE_TYPES)
        with _SessionLocal() as db:
            for content_type, model in LINKABLE_TYPES.items():
                db.delete(db.get(model, ids[content_type]))
                db.flush()
                assert db.query(LocationLink).filter(LocationLink.content_type == content_type).count() == 0, content_type
            db.commit()


# ── Campaign delete ───────────────────────────────────────────────────────────

class TestCampaignDeleteLeavesNothing:
    def test_a_fully_loaded_campaign_leaves_no_row_and_no_file(self, client):
        h_gm, _ = make_user(client, 1)
        player = make_user(client, 2)
        _, invitee = make_user(client, 3)
        wid = make_world(client, h_gm)
        world = _world_content(client, h_gm, wid)
        before_rows, before_files = _counts(), _files()

        made = _loaded_campaign(client, h_gm, wid, world, [player], invitee_id=invitee)
        loaded = _counts()
        assert all(loaded[t] > before_rows[t] for t in (
            "characters", "campaign_members", "campaign_invites", "session_notes", "session_note_characters",
            "session_note_npcs", "encounters", "encounter_combatants", "character_npcs", "character_timeline_events",
            "organization_members",
            "content_grants", "location_links", "class_features", *made["brew"]))
        assert len(_files()) == len(before_files) + 4  # portrait, character music, session image, session music

        resp = client.delete(f"/api/gm/campaigns/{made['campaign']}", params={"confirm_name": "Doomed"}, headers=h_gm)
        assert resp.status_code == 204, resp.text
        after = _counts()
        assert {t: (before_rows[t], after[t]) for t in after if after[t] != before_rows[t]} == {}
        assert _files() == before_files

    def test_world_content_survives(self, client):
        h_gm, _ = make_user(client, 1)
        player = make_user(client, 2)
        wid = make_world(client, h_gm)
        world = _world_content(client, h_gm, wid)
        made = _loaded_campaign(client, h_gm, wid, world, [player])
        client.delete(f"/api/gm/campaigns/{made['campaign']}", params={"confirm_name": "Doomed"}, headers=h_gm)
        assert client.get(f"/api/gm/campaigns/npcs/{world['npc']}", headers=h_gm).status_code == 200
        assert client.get(f"/api/gm/worlds/{wid}/locations/{world['location']}", headers=h_gm).status_code == 200

    def test_an_ended_campaign_can_be_deleted(self, client):
        h_gm, _ = make_user(client, 1)
        cid = make_campaign(client, h_gm, name="Over")
        _ok(client.put(f"/api/gm/campaigns/{cid}", json={"status": "ended"}, headers=h_gm))
        assert client.delete(f"/api/gm/campaigns/{cid}", params={"confirm_name": "Over"},
                             headers=h_gm).status_code == 204

    def test_another_campaigns_homebrew_and_characters_are_untouched(self, client):
        h_gm, _ = make_user(client, 1)
        player = make_user(client, 2)
        wid = make_world(client, h_gm)
        world = _world_content(client, h_gm, wid)
        keep = _loaded_campaign(client, h_gm, wid, world, [player], name="Keep")
        rows = _counts()
        doomed = _loaded_campaign(client, h_gm, wid, world, [player], name="Doomed")
        client.delete(f"/api/gm/campaigns/{doomed['campaign']}", params={"confirm_name": "Doomed"}, headers=h_gm)
        after = _counts()
        # The player is still in "Keep", so their own grants stay: nothing of Keep's (or theirs) was touched.
        assert {t: (rows[t], after[t]) for t in after if after[t] != rows[t]} == {}
        assert client.get(f"/api/characters/{keep['character']}", headers=h_gm).status_code == 200


# ── World delete ──────────────────────────────────────────────────────────────

class TestWorldDeleteLeavesNothing:
    def test_a_fully_built_world_leaves_no_row_and_no_file(self, client):
        h_gm, _ = make_user(client, 1)
        before_rows, before_files = _counts(), _files()
        wid = make_world(client, h_gm, name="Yaara")
        _world_content(client, h_gm, wid)
        assert len(_files()) == len(before_files) + 4  # NPC image, NPC music, emblem, map
        resp = client.delete(f"/api/gm/worlds/{wid}", params={"confirm_name": "Yaara"}, headers=h_gm)
        assert resp.status_code == 204, resp.text
        after = _counts()
        assert {t: (before_rows[t], after[t]) for t in after if after[t] != before_rows[t]} == {}
        assert _files() == before_files

    def test_last_campaign_then_world_leaves_nothing(self, client):
        h_gm, _ = make_user(client, 1)
        player = make_user(client, 2)
        before_rows, before_files = _counts(), _files()
        wid = make_world(client, h_gm, name="Yaara")
        world = _world_content(client, h_gm, wid)
        made = _loaded_campaign(client, h_gm, wid, world, [player])
        assert client.delete(f"/api/gm/worlds/{wid}", params={"confirm_name": "Yaara"},
                             headers=h_gm).status_code == 400  # campaigns first
        client.delete(f"/api/gm/campaigns/{made['campaign']}", params={"confirm_name": "Doomed"}, headers=h_gm)
        assert client.delete(f"/api/gm/worlds/{wid}", params={"confirm_name": "Yaara"},
                             headers=h_gm).status_code == 204
        after = _counts()
        assert {t: (before_rows[t], after[t]) for t in after if after[t] != before_rows[t]} == {}
        assert _files() == before_files


# ── Moved characters: only the version in the deleted campaign goes ──────────

class TestMovedCharacterVersions:
    def _moved(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        wid = make_world(client, h_gm)
        a = make_campaign_in_world(client, h_gm, wid, name="A")
        b = make_campaign_in_world(client, h_gm, wid, name="B")
        invite_player(client, h_gm, a, uid_p)
        invite_player(client, h_gm, b, uid_p)
        original = _ok(client.post("/api/characters", json={**CHAR_PAYLOAD, "campaign_id": a}, headers=h_p), 201)["id"]
        _png(client, f"/api/characters/{original}/image", h_p)
        _mp3(client, f"/api/characters/{original}/music", h_p)
        copy = _ok(client.post(f"/api/characters/{original}/move", json={"campaign_id": b}, headers=h_gm))[
            "new_character_id"]
        return h_gm, a, b, original, copy

    def test_deleting_the_originals_campaign_keeps_the_copy_with_its_own_portrait(self, client):
        h_gm, a, b, original, copy = self._moved(client)
        before = _ok(client.get(f"/api/characters/{copy}", headers=h_gm))
        assert before["image_path"].startswith(f"uploads/characters/{original}/")  # shared by key
        assert client.delete(f"/api/gm/campaigns/{a}", params={"confirm_name": "A"}, headers=h_gm).status_code == 204
        after = _ok(client.get(f"/api/characters/{copy}", headers=h_gm))
        assert after["name"] == before["name"]
        for field, folder in (("image_path", f"characters/{copy}/"), ("theme_music_url", f"music/characters/{copy}/")):
            assert after[field].startswith(f"uploads/{folder}")
            assert (UPLOADS / after[field][len("uploads/"):]).is_file()
        assert not (UPLOADS / "characters" / str(original)).exists()

    def test_deleting_the_copys_campaign_keeps_the_original_frozen(self, client):
        h_gm, a, b, original, copy = self._moved(client)
        assert client.delete(f"/api/gm/campaigns/{b}", params={"confirm_name": "B"}, headers=h_gm).status_code == 204
        orig = _ok(client.get(f"/api/characters/{original}", headers=h_gm))
        assert orig["is_frozen"] is True and orig.get("superseded_by_id") is None
        assert (UPLOADS / orig["image_path"][len("uploads/"):]).is_file()
        assert client.get(f"/api/characters/{copy}", headers=h_gm).status_code == 404

    def test_deleting_the_original_character_keeps_the_copys_portrait(self, client):
        h_gm, a, b, original, copy = self._moved(client)
        assert client.delete(f"/api/characters/{original}", headers=h_gm).status_code in (200, 204)
        after = _ok(client.get(f"/api/characters/{copy}", headers=h_gm))
        assert after["image_path"].startswith(f"uploads/characters/{copy}/")
        assert (UPLOADS / after["image_path"][len("uploads/"):]).is_file()


# ── A player's own grants ─────────────────────────────────────────────────────

def _user_grants(uid):
    from gm.worlds.models import ContentGrant
    with _SessionLocal() as db:
        return db.query(ContentGrant).filter(ContentGrant.grantee_type == "user", ContentGrant.grantee_id == uid).count()


class TestPlayerGrants:
    def _setup(self, client):
        h_gm, _ = make_user(client, 1)
        _, uid_p = make_user(client, 2)
        wid = make_world(client, h_gm)
        a = make_campaign_in_world(client, h_gm, wid, name="A")
        b = make_campaign_in_world(client, h_gm, wid, name="B")
        invite_player(client, h_gm, a, uid_p)
        npc = _ok(client.post("/api/gm/campaigns/npcs", json={"name": "Spy", "race": "Human", "world_id": wid}, headers=h_gm))["id"]
        share(client, h_gm, wid, "npc", npc, user_id=uid_p)
        assert _user_grants(uid_p) > 0
        return h_gm, uid_p, wid, a, b

    def test_dropped_when_their_only_campaign_is_deleted(self, client):
        h_gm, uid_p, _, a, _ = self._setup(client)
        client.delete(f"/api/gm/campaigns/{a}", params={"confirm_name": "A"}, headers=h_gm)
        assert _user_grants(uid_p) == 0

    def test_kept_while_they_are_in_another_campaign_of_the_world(self, client):
        h_gm, uid_p, _, a, b = self._setup(client)
        invite_player(client, h_gm, b, uid_p)
        client.delete(f"/api/gm/campaigns/{a}", params={"confirm_name": "A"}, headers=h_gm)
        assert _user_grants(uid_p) > 0

    def test_dropped_when_removed_from_their_last_campaign(self, client):
        h_gm, uid_p, _, a, _ = self._setup(client)
        assert client.delete(f"/api/gm/campaigns/{a}/players/{uid_p}", headers=h_gm).status_code == 204
        assert _user_grants(uid_p) == 0

    def test_kept_when_removed_from_one_of_two_campaigns(self, client):
        h_gm, uid_p, _, a, b = self._setup(client)
        invite_player(client, h_gm, b, uid_p)
        client.delete(f"/api/gm/campaigns/{a}/players/{uid_p}", headers=h_gm)
        assert _user_grants(uid_p) > 0


# ── Name guard, previews, auth ────────────────────────────────────────────────

class TestConfirmName:
    def test_campaign_name_is_required_and_must_match(self, client):
        h_gm, _ = make_user(client, 1)
        cid = make_campaign(client, h_gm, name="Curse of the Ashen Crown")
        assert client.delete(f"/api/gm/campaigns/{cid}", headers=h_gm).status_code == 422
        for wrong in ("DELETE", "curse of the ashen crown", "Curse of the Ashen"):
            r = client.delete(f"/api/gm/campaigns/{cid}", params={"confirm_name": wrong}, headers=h_gm)
            assert r.status_code == 400 and "name" in r.json()["detail"]
        assert client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).status_code == 200
        r = client.delete(f"/api/gm/campaigns/{cid}", params={"confirm_name": "  Curse of the Ashen Crown "},
                          headers=h_gm)
        assert r.status_code == 204

    def test_world_name_is_required_and_must_match(self, client):
        h_gm, _ = make_user(client, 1)
        wid = make_world(client, h_gm, name="Yaara")
        assert client.delete(f"/api/gm/worlds/{wid}", headers=h_gm).status_code == 422
        assert client.delete(f"/api/gm/worlds/{wid}", params={"confirm_name": "yaara"}, headers=h_gm).status_code == 400
        assert client.get(f"/api/gm/worlds/{wid}", headers=h_gm).status_code == 200
        assert client.delete(f"/api/gm/worlds/{wid}", params={"confirm_name": "Yaara"}, headers=h_gm).status_code == 204


class TestDeletePreview:
    def test_campaign_preview_counts(self, client):
        h_gm, _ = make_user(client, 1)
        player = make_user(client, 2)
        wid = make_world(client, h_gm)
        world = _world_content(client, h_gm, wid)
        made = _loaded_campaign(client, h_gm, wid, world, [player])
        body = _ok(client.get(f"/api/gm/campaigns/{made['campaign']}/delete-preview", headers=h_gm))
        assert body == {"name": "Doomed", "characters": 1, "players": 1, "session_notes": 1, "encounters": 1,
                        "homebrew": 13, "player_grants": 2}  # the location + the session shared with the player

    def test_world_preview_counts_and_blocking_campaigns(self, client):
        h_gm, _ = make_user(client, 1)
        wid = make_world(client, h_gm, name="Yaara")
        _world_content(client, h_gm, wid)
        make_campaign_in_world(client, h_gm, wid)
        body = _ok(client.get(f"/api/gm/worlds/{wid}/delete-preview", headers=h_gm))
        assert body == {"name": "Yaara", "campaigns": 1, "npcs": 1, "locations": 1, "maps": 1,
                        "organizations": 1, "timeline_events": 1}


class TestDeleteAuth:
    def test_a_player_cannot_preview_or_delete_a_campaign_or_its_world(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        wid = make_world(client, h_gm, name="Yaara")
        cid = make_campaign_in_world(client, h_gm, wid, name="A")
        invite_player(client, h_gm, cid, uid_p)
        assert client.get(f"/api/gm/campaigns/{cid}/delete-preview", headers=h_p).status_code == 403
        assert client.delete(f"/api/gm/campaigns/{cid}", params={"confirm_name": "A"}, headers=h_p).status_code == 403
        assert client.get(f"/api/gm/worlds/{wid}/delete-preview", headers=h_p).status_code == 403
        assert client.delete(f"/api/gm/worlds/{wid}", params={"confirm_name": "Yaara"}, headers=h_p).status_code == 403

    def test_a_stranger_cannot_either(self, client):
        h_gm, _ = make_user(client, 1)
        h_x, _ = make_user(client, 3)
        wid = make_world(client, h_gm, name="Yaara")
        cid = make_campaign_in_world(client, h_gm, wid, name="A")
        assert client.get(f"/api/gm/campaigns/{cid}/delete-preview", headers=h_x).status_code == 403
        assert client.delete(f"/api/gm/campaigns/{cid}", params={"confirm_name": "A"}, headers=h_x).status_code == 403
        assert client.get(f"/api/gm/worlds/{wid}/delete-preview", headers=h_x).status_code == 403


# ── Single deletes that leaked ────────────────────────────────────────────────

class TestSingleDeletesTakeTheirFiles:
    def test_character_delete_takes_its_portrait_and_music(self, client):
        h_gm, _ = make_user(client, 1)
        cid = make_campaign(client, h_gm)
        before = _files()
        char = _ok(client.post("/api/characters", json={**CHAR_PAYLOAD, "campaign_id": cid}, headers=h_gm), 201)["id"]
        _png(client, f"/api/characters/{char}/image", h_gm)
        _mp3(client, f"/api/characters/{char}/music", h_gm)
        client.delete(f"/api/characters/{char}", headers=h_gm)
        assert _files() == before

    def test_npc_delete_takes_its_music_and_its_location_links(self, client):
        h_gm, _ = make_user(client, 1)
        wid = make_world(client, h_gm)
        before_files = _files()
        world = _world_content(client, h_gm, wid)
        rows = _counts()
        client.delete(f"/api/gm/campaigns/npcs/{world['npc']}", headers=h_gm)
        assert _counts()["location_links"] == rows["location_links"] - 1
        assert _files() == before_files | {f for f in _files() if f.startswith(("maps", "organizations"))}

    def test_session_delete_takes_its_music(self, client):
        h_gm, _ = make_user(client, 1)
        cid = make_campaign(client, h_gm)
        before = _files()
        s_base = f"/api/gm/campaigns/{cid}/sessions"
        session = _ok(client.post(s_base, json={"title": "S"}, headers=h_gm), 201)["id"]
        _png(client, f"{s_base}/{session}/images", h_gm)
        _mp3(client, f"{s_base}/{session}/music", h_gm)
        client.delete(f"{s_base}/{session}", headers=h_gm)
        assert _files() == before


class TestLocationLinkTypes:
    def _loc(self, client):
        h_gm, _ = make_user(client, 1)
        wid = make_world(client, h_gm)
        loc = _ok(client.post(f"/api/gm/worlds/{wid}/locations", json={"name": "Town"}, headers=h_gm))["id"]
        return h_gm, wid, f"/api/gm/worlds/{wid}/locations/{loc}/links"

    @pytest.mark.parametrize("bad", ["item", "spell", "session", ""])
    def test_an_unknown_or_ambiguous_type_is_422(self, client, bad):
        h_gm, _, url = self._loc(client)
        assert client.post(url, json={"content_type": bad, "content_id": 1}, headers=h_gm).status_code == 422

    def test_a_missing_target_is_404(self, client):
        h_gm, _, url = self._loc(client)
        assert client.post(url, json={"content_type": "creature", "content_id": 999999},
                           headers=h_gm).status_code == 404

    def test_another_worlds_npc_or_homebrew_is_404(self, client):
        h_gm, _, url = self._loc(client)
        other_world = make_world(client, h_gm, name="Other")
        npc = _ok(client.post("/api/gm/campaigns/npcs", json={"name": "N", "race": "Human", "world_id": other_world}, headers=h_gm))["id"]
        assert client.post(url, json={"content_type": "npc", "content_id": npc}, headers=h_gm).status_code == 404
        other_cid = make_campaign_in_world(client, h_gm, other_world)
        brew = _homebrew(other_cid)
        assert client.post(url, json={"content_type": "weapon", "content_id": brew["weapons"]},
                           headers=h_gm).status_code == 404

    def test_deleting_a_linked_row_from_any_service_takes_the_link(self, client):
        h_gm, wid, url = self._loc(client)
        cid = make_campaign_in_world(client, h_gm, wid)
        brew = _homebrew(cid)
        _ok(client.post(url, json={"content_type": "loot_table", "content_id": brew["loot_tables"]}, headers=h_gm))
        r = client.delete(f"/api/gm/tools/loot-tables/{brew['loot_tables']}", headers=h_gm)
        assert r.status_code in (200, 204), r.text
        assert _ok(client.get(url, headers=h_gm)) == []
