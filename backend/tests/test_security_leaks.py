"""
Regression tests for the post-deploy T2 security follow-ups, slice 1 (data leaks). Each fails on the old code.

Anyone can register and create a campaign, so "a stranger" below is any account at all.

  - TestCompendiumHomebrewIsMembersOnly: every compendium module (12) refuses a non-member both the
    `?campaign_id` list merge and a campaign row's detail; members and system rows are unaffected.
  - TestNoEmailsLeak: user search matches and returns usernames only; campaign member payloads carry no email.
  - TestHiddenLocationChildren: a player cannot list a hidden location's maps, NPCs, relationships or links, a
    hidden map's pins, or see a hidden location as the other side of a visible one's relationship.
  - TestLocationLinksAreGmOnly: links (to NPCs, loot tables, creatures - with GM notes) have no visibility flag, so a
    player cannot list them even on a visible location; the GM still can.
  - TestErasMustBeThisCampaigns: timeline events, sessions and character timeline events refuse another
    campaign's era id (with or without a year).
  - TestLeak<Type> (grants, World vs campaign T2): one class per type in gm/worlds/visibility.py REVEALABLE_TYPES —
    a hidden piece is never named, and an unshared section never shown, through any other surface.
"""
import io

import pytest
from sqlalchemy import Boolean, Enum as SQLEnum, Float, Integer, JSON, Numeric
from sqlalchemy.dialects.postgresql import JSONB

from shared.enums import OwnerType
from tests.conftest import (
    _SessionLocal, make_user, make_campaign, make_campaign_in_world, make_world, invite_player, share,
    share_npc_with_campaign, share_with_campaign, world_of,
)

from players.races.models import Race
from players.backgrounds.models import Background
from players.feats.models import Feat
from players.classes.models import CharacterClass
from shared.encyclopedia.bestiary.models import Creature
from shared.encyclopedia.spells.models import Spell
from shared.encyclopedia.items.weapons.models import Weapon
from shared.encyclopedia.items.armor.models import Armor
from shared.encyclopedia.items.adventuring_gear.models import AdventuringGear
from shared.encyclopedia.items.potions.models import Potion
from shared.encyclopedia.items.food_drink.models import FoodDrink
from shared.encyclopedia.items.magic_items.models import MagicItem

COMPENDIUM = [
    (Race, "/races"),
    (Background, "/backgrounds"),
    (Feat, "/feats"),
    (CharacterClass, "/api/classes"),
    (Creature, "/api/encyclopedia/bestiary"),
    (Spell, "/api/encyclopedia/spells"),
    (Weapon, "/api/encyclopedia/items/weapons"),
    (Armor, "/api/encyclopedia/items/armor"),
    (AdventuringGear, "/api/encyclopedia/items/adventuring-gear"),
    (Potion, "/api/encyclopedia/items/potions"),
    (FoodDrink, "/api/encyclopedia/items/food-drink"),
    (MagicItem, "/api/encyclopedia/items/magic-items"),
]


def _filler(col):
    """A valid placeholder for a required column, chosen from its type."""
    t = col.type
    if isinstance(t, SQLEnum):
        values = t.enum_class and list(t.enum_class) or t.enums
        v = values[0]
        return v
    if isinstance(t, Boolean):
        return False
    if isinstance(t, (Integer, Numeric, Float)):
        return 1
    if isinstance(t, (JSON, JSONB)):
        return []
    return "x"


# Required JSON columns whose response schema wants an object rather than a list.
_JSON_OBJECTS = {Race: {"languages"}, Background: {"feature"}, Feat: {"benefits"}}


def _insert(model, owner_type, owner_id, name):
    """Insert a row with only its required columns filled (races can't be campaign-created through the API)."""
    data = {"name": name, "owner_type": owner_type, "owner_id": owner_id}
    data.update({c: {} for c in _JSON_OBJECTS.get(model, ())})
    for col in model.__table__.columns:
        if col.name in data or col.primary_key or col.nullable or col.default is not None or col.server_default is not None:
            continue
        data[col.name] = _filler(col)
    with _SessionLocal() as db:
        row = model(**data)
        db.add(row)
        db.commit()
        return row.id


@pytest.mark.parametrize("model,base", COMPENDIUM, ids=[b for _, b in COMPENDIUM])
class TestCompendiumHomebrewIsMembersOnly:
    def _setup(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        h_stranger, _ = make_user(client, 3)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_player)
        return h_gm, h_player, h_stranger, cid

    def test_stranger_cannot_list_a_campaigns_homebrew(self, client, model, base):
        _, _, h_stranger, cid = self._setup(client)
        _insert(model, OwnerType.campaign, cid, "Secret Homebrew")
        resp = client.get(base, params={"campaign_id": cid}, headers=h_stranger)
        assert resp.status_code == 403

    def test_stranger_cannot_read_a_campaign_row_by_id(self, client, model, base):
        _, _, h_stranger, cid = self._setup(client)
        row_id = _insert(model, OwnerType.campaign, cid, "Secret Homebrew")
        assert client.get(f"{base}/{row_id}", headers=h_stranger).status_code == 403

    def test_members_still_read_homebrew(self, client, model, base):
        h_gm, h_player, _, cid = self._setup(client)
        row_id = _insert(model, OwnerType.campaign, cid, "Secret Homebrew")
        for h in (h_gm, h_player):
            assert client.get(base, params={"campaign_id": cid}, headers=h).status_code == 200
            assert client.get(f"{base}/{row_id}", headers=h).status_code == 200

    def test_anyone_still_reads_system_rows(self, client, model, base):
        _, _, h_stranger, _ = self._setup(client)
        row_id = _insert(model, OwnerType.system, None, "Public Entry")
        assert client.get(base, headers=h_stranger).status_code == 200
        assert client.get(f"{base}/{row_id}", headers=h_stranger).status_code == 200


class TestNoEmailsLeak:
    def test_campaign_members_carry_no_email(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_p)
        for h in (h_gm, h_p):
            members = client.get(f"/api/gm/campaigns/{cid}", headers=h).json()["members"]
            assert len(members) == 2
            assert all("email" not in m["user"] for m in members)
            assert "@" not in str(members)

    def test_search_cannot_harvest_emails(self, client):
        h1, _ = make_user(client, 1)
        for n in range(2, 5):
            make_user(client, n)
        # The old search matched email too, so "@e" listed everyone with their address.
        assert client.get("/api/auth/users/search?q=@e", headers=h1).json() == []
        results = client.get("/api/auth/users/search?q=user", headers=h1).json()
        assert len(results) == 3
        assert all(set(u) == {"id", "username"} for u in results)


LOC = lambda cid: f"/api/gm/campaigns/{cid}/locations"
TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00"
    b"\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _location(client, h, cid, name, visible, **fields):
    r = client.post(LOC(cid), json={"name": name, **fields}, headers=h)
    assert r.status_code == 201, r.text
    if visible:
        share_with_campaign(client, h, "location", r.json()["id"], cid)
    return r.json()["id"]


def _pin(client, h, cid, lid, mid, label, **fields):
    r = client.post(f"{LOC(cid)}/{lid}/maps/{mid}/pins", json={"x_percent": 5, "y_percent": 5, "label": label,
                                                               **fields}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _map(client, h, cid, lid):
    r = client.post(f"{LOC(cid)}/{lid}/maps", data={"name": "Map"},
                    files={"file": ("map.png", io.BytesIO(TINY_PNG), "image/png")}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


class TestHiddenLocationChildren:
    def _setup(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_p)
        hidden = _location(client, h_gm, cid, "Secret Lair", visible=False)
        shown = _location(client, h_gm, cid, "Town", visible=True)
        return h_gm, h_p, cid, hidden, shown

    def test_player_cannot_list_a_hidden_locations_children(self, client):
        h_gm, h_p, cid, hidden, _ = self._setup(client)
        map_id = _map(client, h_gm, cid, hidden)
        for path in ("maps", "npcs", "relationships", "links", f"maps/{map_id}/pins"):
            resp = client.get(f"{LOC(cid)}/{hidden}/{path}", headers=h_p)
            assert resp.status_code == 403, path
            # The GM still can.
            assert client.get(f"{LOC(cid)}/{hidden}/{path}", headers=h_gm).status_code == 200, path

    def test_player_cannot_list_a_hidden_maps_pins(self, client):
        h_gm, h_p, cid, _, shown = self._setup(client)
        map_id = _map(client, h_gm, cid, shown)  # maps start hidden from players
        assert client.get(f"{LOC(cid)}/{shown}/maps/{map_id}/pins", headers=h_p).status_code == 403
        share_with_campaign(client, h_gm, "map", map_id, cid)
        assert client.get(f"{LOC(cid)}/{shown}/maps/{map_id}/pins", headers=h_p).status_code == 200

    def test_hidden_location_is_not_the_other_side_of_a_visible_relationship(self, client):
        h_gm, h_p, cid, hidden, shown = self._setup(client)
        other = _location(client, h_gm, cid, "Farm", visible=True)
        for b in (hidden, other):
            r = client.post(f"{LOC(cid)}/{shown}/relationships",
                            json={"location_b_id": b, "direction": "a_above_b"}, headers=h_gm)
            assert r.status_code == 201, r.text
        player_rels = client.get(f"{LOC(cid)}/{shown}/relationships", headers=h_p).json()
        assert [r["location_b_id"] for r in player_rels] == [other]
        gm_rels = client.get(f"{LOC(cid)}/{shown}/relationships", headers=h_gm).json()
        assert {r["location_b_id"] for r in gm_rels} == {hidden, other}


class TestLocationLinksAreGmOnly:
    def test_player_cannot_list_links_on_a_visible_location(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_p)
        shown = _location(client, h_gm, cid, "Town", visible=True)
        loot = client.post("/api/gm/tools/loot-tables", json={
            "name": "Hoard", "owner_type": "campaign", "owner_id": cid, "loot_items": {}}, headers=h_gm)
        assert loot.status_code == 201, loot.text
        r = client.post(f"{LOC(cid)}/{shown}/links",
                        json={"content_type": "loot_table", "content_id": loot.json()["id"], "notes": "the real treasure"},
                        headers=h_gm)
        assert r.status_code == 201, r.text
        resp = client.get(f"{LOC(cid)}/{shown}/links", headers=h_p)
        assert resp.status_code == 403
        assert "the real treasure" not in resp.text
        gm = client.get(f"{LOC(cid)}/{shown}/links", headers=h_gm)
        assert gm.status_code == 200 and gm.json()[0]["notes"] == "the real treasure"


def _era(client, h, cid):
    base = f"/api/gm/campaigns/{cid}/calendar"
    assert client.post(base, json={"name": "Cal"}, headers=h).status_code == 201
    r = client.post(f"{base}/eras", json={"name": "Age", "abbreviation": "AG", "direction": "ascending"}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


class TestErasMustBeThisCampaigns:
    def _setup(self, client):
        h_a, _ = make_user(client, 1)
        h_b, _ = make_user(client, 2)
        cid_a = make_campaign(client, h_a, name="A")
        cid_b = make_campaign(client, h_b, name="B")
        return h_a, h_b, cid_a, cid_b, _era(client, h_a, cid_a), _era(client, h_b, cid_b)

    @pytest.mark.parametrize("year", [5, None])
    def test_timeline_event_refuses_another_campaigns_era(self, client, year):
        _, h_b, cid_a, cid_b, era_a, era_b = self._setup(client)
        url = f"/api/gm/campaigns/{cid_b}/timeline"
        bad = client.post(url, json={"title": "E", "era_id": era_a, "year": year}, headers=h_b)
        assert bad.status_code == 404
        bad_end = client.post(url, json={"title": "E", "end_era_id": era_a, "end_year": year}, headers=h_b)
        assert bad_end.status_code == 404
        ok = client.post(url, json={"title": "E", "era_id": era_b, "year": year}, headers=h_b)
        assert ok.status_code == 201, ok.text
        upd = client.put(f"{url}/{ok.json()['id']}", json={"era_id": era_a}, headers=h_b)
        assert upd.status_code == 404

    def test_session_refuses_another_campaigns_era(self, client):
        _, h_b, cid_a, cid_b, era_a, era_b = self._setup(client)
        url = f"/api/gm/campaigns/{cid_b}/sessions"
        assert client.post(url, json={"title": "S", "era_id": era_a, "year": 3}, headers=h_b).status_code == 404
        ok = client.post(url, json={"title": "S", "era_id": era_b, "year": 3}, headers=h_b)
        assert ok.status_code == 201, ok.text
        assert client.put(f"{url}/{ok.json()['id']}", json={"era_id": era_a}, headers=h_b).status_code == 404

    def test_character_timeline_event_refuses_another_campaigns_era(self, client):
        _, h_b, cid_a, cid_b, era_a, era_b = self._setup(client)
        char = client.post("/api/characters", json={"name": "Hero", "race": "Human", "char_class": "Fighter", "campaign_id": cid_b}, headers=h_b)
        assert char.status_code == 201, char.text
        url = f"/api/anchors/character/{char.json()['id']}/timeline_event"
        assert client.post(url, json={"title": "Born", "era_id": era_a, "year": 1}, headers=h_b).status_code == 404
        assert client.post(url, json={"title": "Born", "era_id": era_b, "year": 1}, headers=h_b).status_code == 201


# ── Grants: a hidden NPC is never named, and a hidden section never shown, through ANY surface (T2) ──────────────
# The registry guard in test_content_grants.py requires one TestLeak<Type> class per revealable type.

class TestLeakNpc:
    def _setup(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_p)
        mk = lambda name: client.post("/api/gm/campaigns/npcs", json={
            "campaign_id": cid, "name": name, "race": "Tiefling", "occupation": "Assassin", "summary": "Secret",
        }, headers=h_gm).json()["id"]
        shown, hidden = mk("Shown"), mk("Hidden One")
        share_npc_with_campaign(client, h_gm, shown, cid, sections=[])  # the piece only: no race, no summary
        return h_gm, h_p, uid_p, cid, shown, hidden

    def _names_in(self, resp, key):
        assert resp.status_code == 200, resp.text
        body = resp.json()
        items = body if isinstance(body, list) else body.get("npc_links", [])
        return {i[key] for i in items}

    def test_not_through_npc_relationships(self, client):
        h_gm, h_p, _, _, shown, hidden = self._setup(client)
        r = client.post(f"/api/anchors/npc/{shown}/npc/existing", json={"content_id": hidden,
                                                                       "link_description": "sibling"}, headers=h_gm)
        assert r.status_code == 201, r.text
        assert self._names_in(client.get(f"/api/anchors/npc/{shown}/npc", headers=h_p), "name") == set()
        assert client.get(f"/api/anchors/npc/{hidden}/npc", headers=h_p).status_code == 403
        assert client.get(f"/api/gm/campaigns/npcs/{hidden}/player-relationships", headers=h_p).status_code == 403

    def test_not_through_session_links(self, client):
        h_gm, h_p, _, cid, shown, hidden = self._setup(client)
        s = client.post(f"/api/gm/campaigns/{cid}/sessions", json={"title": "S1", "share_with_campaign": True},
                        headers=h_gm).json()["id"]
        for npc in (shown, hidden):
            client.post(f"/api/gm/campaigns/{cid}/sessions/{s}/npcs", json={"npc_id": npc}, headers=h_gm)
        url = f"/api/gm/campaigns/{cid}/sessions/{s}"
        assert self._names_in(client.get(f"{url}/npcs", headers=h_p), "npc_name") == {"Shown"}
        assert self._names_in(client.get(url, headers=h_p), "npc_name") == {"Shown"}

    def test_not_through_timeline_links(self, client):
        h_gm, h_p, _, cid, shown, hidden = self._setup(client)
        e = client.post(f"/api/gm/campaigns/{cid}/timeline", json={"title": "E", "share_with_campaign_id": cid},
                        headers=h_gm).json()["id"]
        for npc in (shown, hidden):
            client.post(f"/api/gm/campaigns/{cid}/timeline/{e}/npcs", json={"npc_id": npc}, headers=h_gm)
        url = f"/api/gm/campaigns/{cid}/timeline/{e}"
        assert self._names_in(client.get(f"{url}/npcs", headers=h_p), "npc_name") == {"Shown"}
        assert self._names_in(client.get(url, headers=h_p), "npc_name") == {"Shown"}

    def test_not_through_location_cards_and_sections_blanked(self, client):
        h_gm, h_p, _, cid, shown, hidden = self._setup(client)
        loc = _location(client, h_gm, cid, "Town", visible=True)
        for npc in (shown, hidden):
            client.post(f"{LOC(cid)}/{loc}/npcs", json={"npc_id": npc}, headers=h_gm)
        cards = client.get(f"{LOC(cid)}/{loc}/npcs", headers=h_p).json()
        assert [c["name"] for c in cards] == ["Shown"]
        assert cards[0]["race"] is None and cards[0]["summary"] is None  # identity not shared
        assert cards[0]["is_shared"] is None
        gm_cards = client.get(f"{LOC(cid)}/{loc}/npcs", headers=h_gm).json()
        assert {c["name"]: c["is_shared"] for c in gm_cards} == {"Shown": True, "Hidden One": False}

    def test_last_seen_here_needs_the_whereabouts_section(self, client):
        h_gm, h_p, _, cid, shown, _ = self._setup(client)
        loc = _location(client, h_gm, cid, "Docks", visible=True)
        client.put(f"/api/gm/campaigns/npcs/{shown}", json={"last_known_location_id": loc}, headers=h_gm)
        assert client.get(f"{LOC(cid)}/{loc}/npcs", headers=h_p).json() == []
        share_npc_with_campaign(client, h_gm, shown, cid, sections=["whereabouts"])
        assert [c["name"] for c in client.get(f"{LOC(cid)}/{loc}/npcs", headers=h_p).json()] == ["Shown"]

    def test_not_through_character_npc_links(self, client):
        h_gm, h_p, _, cid, shown, hidden = self._setup(client)
        char = client.post("/api/characters", json={"name": "Vex", "race": "Elf", "char_class": "Rogue",
                                                    "campaign_id": cid}, headers=h_p).json()["id"]
        from players.characters.models import CharacterNpc
        with _SessionLocal() as db:
            for npc in (shown, hidden):
                db.add(CharacterNpc(character_id=char, npc_id=npc))
            db.commit()
        client.put(f"/api/gm/campaigns/npcs/{shown}", json={"race": "Elf", "occupation": "Smith"}, headers=h_gm)
        links = client.get(f"/api/anchors/character/{char}/npc", headers=h_p).json()
        assert [l["name"] for l in links] == ["Shown"]
        assert links[0]["summary"] is None  # identity (race, occupation) not shared


class TestLeakNpcEdit:
    """A player edits world content only with edit rights, and only what they can see (visibility.require_editable).
    docs/tickets/player-legend-editing.md T1."""

    def _setup(self, client, can_edit=True, sections=("identity", "backstory")):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_p)
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        npc = client.post("/api/gm/campaigns/npcs", json={
            "world_id": wid, "name": "Legend", "race": "Elf", "summary": "Known", "appearance": "Hidden look",
            "gm_notes": "Secret",
        }, headers=h_gm).json()["id"]
        share(client, h_gm, wid, "npc", npc, user_id=uid_p, sections=list(sections), can_edit=can_edit)
        return h_gm, h_p, uid_p, cid, wid, npc

    def _put(self, client, h, npc, body):
        return client.put(f"/api/gm/campaigns/npcs/{npc}", json=body, headers=h)

    def test_no_edit_rights_is_403(self, client):
        _, h_p, _, _, _, npc = self._setup(client, can_edit=False)
        assert self._put(client, h_p, npc, {"summary": "Mine now"}).status_code == 403

    def test_edit_rights_through_a_campaign_share_do_not_exist(self, client):
        """Seeing it through the campaign is not editing it, even with a player share without can_edit."""
        h_gm, h_p, uid_p, cid, wid, npc = self._setup(client, can_edit=False)
        share(client, h_gm, wid, "npc", npc, campaign_id=cid)
        assert self._put(client, h_p, npc, {"summary": "Mine now"}).status_code == 403

    def test_a_hidden_section_field_is_403(self, client):
        _, h_p, _, _, _, npc = self._setup(client)
        assert self._put(client, h_p, npc, {"appearance": "New look"}).status_code == 403

    def test_gm_notes_stats_and_music_are_403(self, client):
        _, h_p, _, _, _, npc = self._setup(client, sections=("identity", "personality", "stats", "backstory"))
        for body in ({"gm_notes": "Mine"}, {"stats": {"AC": 30}}, {"theme_music_url": "http://x"}):
            assert self._put(client, h_p, npc, body).status_code == 403, body

    def test_nothing_is_written_when_one_field_is_refused(self, client):
        h_gm, h_p, _, _, _, npc = self._setup(client)
        assert self._put(client, h_p, npc, {"summary": "Changed", "gm_notes": "Mine"}).status_code == 403
        gm = client.get(f"/api/gm/campaigns/npcs/{npc}", headers=h_gm).json()
        assert (gm["summary"], gm["gm_notes"]) == ("Known", "Secret")

    def test_delete_is_403(self, client):
        _, h_p, _, _, _, npc = self._setup(client)
        assert client.delete(f"/api/gm/campaigns/npcs/{npc}", headers=h_p).status_code == 403

    def test_another_worlds_npc_is_403(self, client):
        _, h_p, _, _, _, _ = self._setup(client)
        h_other, _ = make_user(client, 3)
        other_world = make_world(client, h_other, name="Elsewhere")
        other = client.post("/api/gm/campaigns/npcs", json={"world_id": other_world, "name": "Stranger",
                                                            "race": "Orc"}, headers=h_other).json()["id"]
        assert self._put(client, h_p, other, {"summary": "Mine"}).status_code == 403

    def test_revoked_piece_takes_the_edit_rights_with_it(self, client):
        h_gm, h_p, uid_p, _, wid, npc = self._setup(client)
        share(client, h_gm, wid, "npc", npc, user_id=uid_p, piece=False, sections=[])
        assert self._put(client, h_p, npc, {"summary": "Mine"}).status_code == 403

    def test_history_of_a_hidden_npc_is_403(self, client):
        h_gm, h_p, _, _, wid, _ = self._setup(client)
        hidden = client.post("/api/gm/campaigns/npcs", json={"world_id": wid, "name": "Hidden", "race": "Elf"},
                             headers=h_gm).json()["id"]
        assert client.get(f"/api/gm/worlds/{wid}/revisions/npc/{hidden}", headers=h_p).status_code == 403


class TestLeakLocationEdit:
    """A player edits a location only with edit rights, only the sections they see, never its place in the tree, and
    deletes only one they made (visibility.require_editable; docs/tickets/player-legend-editing.md T3)."""

    def _setup(self, client, can_edit=True, sections=("details", "lore")):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_p)
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        loc = client.post(f"/api/gm/worlds/{wid}/locations", json={
            "name": "Keep", "description": "Shown", "weather": "Hidden rain", "gm_notes": "Secret",
        }, headers=h_gm).json()["id"]
        share(client, h_gm, wid, "location", loc, user_id=uid_p, sections=list(sections), can_edit=can_edit)
        return h_gm, h_p, wid, loc

    def _put(self, client, h, wid, loc, body):
        return client.put(f"/api/gm/worlds/{wid}/locations/{loc}", json=body, headers=h)

    def test_no_edit_rights_is_403(self, client):
        _, h_p, wid, loc = self._setup(client, can_edit=False)
        assert self._put(client, h_p, wid, loc, {"description": "Mine"}).status_code == 403

    def test_a_hidden_section_gm_notes_and_the_tree_are_403(self, client):
        _, h_p, wid, loc = self._setup(client)
        for body in ({"weather": "Sun"}, {"gm_notes": "Mine"}, {"is_top_level": True}, {"is_unknown": True}):
            assert self._put(client, h_p, wid, loc, body).status_code == 403, body

    def test_a_save_keeps_the_hidden_sections_text(self, client):
        """The form sends back what the player was shown — the hidden section blanked — and that is not a change."""
        h_gm, h_p, wid, loc = self._setup(client)
        shown = client.get(f"/api/gm/worlds/{wid}/locations/{loc}", headers=h_p).json()
        assert shown["weather"] is None and shown["editable_fields"]
        body = {k: shown[k] for k in ("name", "description", "weather", "gm_notes")} | {"description": "Mine"}
        assert self._put(client, h_p, wid, loc, body).status_code == 200
        gm = client.get(f"/api/gm/worlds/{wid}/locations/{loc}", headers=h_gm).json()
        assert (gm["description"], gm["weather"], gm["gm_notes"]) == ("Mine", "Hidden rain", "Secret")

    def test_delete_of_a_gm_location_is_403_even_with_edit_rights(self, client):
        _, h_p, wid, loc = self._setup(client)
        assert client.get(f"/api/gm/worlds/{wid}/locations/{loc}", headers=h_p).json()["can_delete"] is False
        assert client.delete(f"/api/gm/worlds/{wid}/locations/{loc}", headers=h_p).status_code == 403

    def test_another_worlds_location_is_404(self, client):
        _, h_p, wid, _ = self._setup(client)
        h_other, _ = make_user(client, 3)
        other_world = make_world(client, h_other, name="Elsewhere")
        other = client.post(f"/api/gm/worlds/{other_world}/locations", json={"name": "Far"},
                            headers=h_other).json()["id"]
        assert self._put(client, h_p, wid, other, {"name": "Mine"}).status_code == 404
        assert client.delete(f"/api/gm/worlds/{wid}/locations/{other}", headers=h_p).status_code == 404


class TestLeakNpcPortrait:
    """A player changes a legend's portrait only with edit rights and its Appearance shared; never its theme music,
    and never by writing the file key (visibility.require_upload / require_editable). Player legends T2."""

    def _setup(self, client, can_edit=True, sections=("identity", "appearance", "personality")):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        cid = make_campaign(client, h_gm)
        invite_player(client, h_gm, cid, uid_p)
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        npc = client.post("/api/gm/campaigns/npcs", json={"world_id": wid, "name": "Legend", "race": "Elf"},
                          headers=h_gm).json()["id"]
        share(client, h_gm, wid, "npc", npc, user_id=uid_p, sections=list(sections), can_edit=can_edit)
        return h_gm, h_p, wid, npc

    def _upload(self, client, h, npc, kind="image"):
        name, mime = ("p.png", "image/png") if kind == "image" else ("t.mp3", "audio/mpeg")
        return client.post(f"/api/gm/campaigns/npcs/{npc}/{kind}",
                           files={"file": (name, io.BytesIO(TINY_PNG), mime)}, headers=h)

    def test_no_edit_rights_is_403(self, client):
        _, h_p, _, npc = self._setup(client, can_edit=False)
        assert self._upload(client, h_p, npc).status_code == 403
        assert client.delete(f"/api/gm/campaigns/npcs/{npc}/image", headers=h_p).status_code == 403

    def test_appearance_hidden_is_403(self, client):
        _, h_p, _, npc = self._setup(client, sections=("identity", "backstory"))
        assert self._upload(client, h_p, npc).status_code == 403
        assert client.delete(f"/api/gm/campaigns/npcs/{npc}/image", headers=h_p).status_code == 403

    def test_a_hidden_npc_is_403(self, client):
        h_gm, h_p, wid, _ = self._setup(client)
        hidden = client.post("/api/gm/campaigns/npcs", json={"world_id": wid, "name": "Hidden", "race": "Elf"},
                             headers=h_gm).json()["id"]
        assert self._upload(client, h_p, hidden).status_code == 403

    def test_theme_music_stays_gm_only(self, client):
        _, h_p, _, npc = self._setup(client)
        assert self._upload(client, h_p, npc, kind="music").status_code == 403
        assert client.delete(f"/api/gm/campaigns/npcs/{npc}/music", headers=h_p).status_code == 403

    def test_the_file_key_is_never_written_through_an_update(self, client):
        h_gm, h_p, _, npc = self._setup(client)
        # NPCUpdate has no image_path (it is dropped); require_editable would also refuse a file field.
        client.put(f"/api/gm/campaigns/npcs/{npc}", json={"image_path": "npcs/1/1/other.png"}, headers=h_p)
        assert client.get(f"/api/gm/campaigns/npcs/{npc}", headers=h_gm).json()["image_path"] is None


def _player_setup(client):
    """GM + one player in one campaign. Returns (h_gm, h_p, uid_p, cid)."""
    h_gm, _ = make_user(client, 1)
    h_p, uid_p = make_user(client, 2)
    cid = make_campaign(client, h_gm)
    invite_player(client, h_gm, cid, uid_p)
    return h_gm, h_p, uid_p, cid


class TestLeakLocation:
    """A hidden location is never named — not by id, not by name — through any other surface (T3)."""

    def test_not_listed_and_not_readable(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        hidden = _location(client, h_gm, cid, "Secret Lair", visible=False)
        _location(client, h_gm, cid, "Town", visible=True)
        assert [l["name"] for l in client.get(LOC(cid), headers=h_p).json()] == ["Town"]
        assert client.get(f"{LOC(cid)}/{hidden}", headers=h_p).status_code == 403

    def test_not_named_as_a_visible_locations_parent(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        parent = _location(client, h_gm, cid, "Secret Lair", visible=False)
        child = _location(client, h_gm, cid, "Cellar", visible=True, parent_location_id=parent)
        assert client.get(f"{LOC(cid)}/{child}", headers=h_p).json()["parent_location_id"] is None
        assert client.get(LOC(cid), headers=h_p).json()[0]["parent_location_id"] is None
        assert client.get(f"{LOC(cid)}/{child}", headers=h_gm).json()["parent_location_id"] == parent

    def test_not_named_through_a_visible_pins_link_or_the_tree(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        town = _location(client, h_gm, cid, "Town", visible=True)
        hidden = _location(client, h_gm, cid, "Secret Lair", visible=False)
        mid = _map(client, h_gm, cid, town)
        share_with_campaign(client, h_gm, "map", mid, cid)
        pin = _pin(client, h_gm, cid, town, mid, "A cave", linked_location_id=hidden)
        share_with_campaign(client, h_gm, "pin", pin, cid)
        pins = client.get(f"{LOC(cid)}/{town}/maps/{mid}/pins", headers=h_p).json()
        assert [p["label"] for p in pins] == ["A cave"] and pins[0]["linked_location_id"] is None
        listed = {l["id"]: l for l in client.get(LOC(cid), headers=h_p).json()}
        assert listed[town]["pin_child_ids"] == []
        gm_listed = {l["id"]: l for l in client.get(LOC(cid), headers=h_gm).json()}
        assert gm_listed[town]["pin_child_ids"] == [hidden]

    def test_not_named_through_session_or_timeline_links(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        shown = _location(client, h_gm, cid, "Town", visible=True)
        hidden = _location(client, h_gm, cid, "Secret Lair", visible=False)
        s = client.post(f"/api/gm/campaigns/{cid}/sessions", json={"title": "S1", "share_with_campaign": True},
                        headers=h_gm).json()["id"]
        e = client.post(f"/api/gm/campaigns/{cid}/timeline", json={"title": "E", "share_with_campaign_id": cid},
                        headers=h_gm).json()["id"]
        for loc in (shown, hidden):
            client.post(f"/api/gm/campaigns/{cid}/sessions/{s}/locations", json={"location_id": loc}, headers=h_gm)
            client.post(f"/api/gm/campaigns/{cid}/timeline/{e}/locations", json={"location_id": loc}, headers=h_gm)
        for url in (f"/api/gm/campaigns/{cid}/sessions/{s}", f"/api/gm/campaigns/{cid}/timeline/{e}"):
            assert {l["location_name"] for l in client.get(f"{url}/locations", headers=h_p).json()} == {"Town"}
            detail = client.get(url, headers=h_p).json()
            assert {l["location_name"] for l in detail["location_links"]} == {"Town"}
            assert "Secret Lair" not in client.get(url, headers=h_p).text

    def test_not_named_as_an_npcs_last_known_location(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        hidden = _location(client, h_gm, cid, "Secret Lair", visible=False)
        r = client.post("/api/gm/campaigns/npcs", json={"campaign_id": cid, "name": "Mira", "race": "Elf"}, headers=h_gm)
        assert r.status_code == 201, r.text
        npc = r.json()["id"]
        client.put(f"/api/gm/campaigns/npcs/{npc}", json={"last_known_location_id": hidden}, headers=h_gm)
        share_npc_with_campaign(client, h_gm, npc, cid)  # whereabouts included
        assert client.get(f"/api/gm/campaigns/npcs/{npc}", headers=h_p).json()["last_known_location_id"] is None
        listed = client.get(f"/api/gm/campaigns/npcs/campaign/{cid}", headers=h_p).json()
        assert listed[0]["last_known_location_id"] is None
        share_with_campaign(client, h_gm, "location", hidden, cid)
        assert client.get(f"/api/gm/campaigns/npcs/{npc}", headers=h_p).json()["last_known_location_id"] == hidden

    def test_unshared_sections_blanked_everywhere(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        loc = _location(client, h_gm, cid, "Town", visible=False, description="Quiet", rumors="Cult below",
                        gm_notes="It IS the cult")
        share_with_campaign(client, h_gm, "location", loc, cid, sections=["details"])
        for body in (client.get(f"{LOC(cid)}/{loc}", headers=h_p).json(), client.get(LOC(cid), headers=h_p).json()[0]):
            assert body["description"] == "Quiet"
            assert body.get("rumors") is None and body.get("gm_notes") is None


class TestLeakOrganization:
    """A hidden organization is never named and a hidden section never shown: list, page, history, both addresses."""
    SECRET = {"org_type": "Cult", "status": "secret", "summary": "S-summary", "description": "S-description",
              "goals": "S-goals", "beliefs": "S-beliefs", "methods": "S-methods", "gm_notes": "S-notes"}

    def _setup(self, client):
        h_gm, h_p, uid_p, cid = _player_setup(client)
        wid = world_of(client, h_gm, cid)
        mk = lambda name: client.post(f"/api/gm/campaigns/{cid}/organizations", json={"name": name, **self.SECRET},
                                      headers=h_gm).json()["id"]
        shown, hidden = mk("Shown"), mk("Hidden One")
        share(client, h_gm, wid, "organization", shown, campaign_id=cid, sections=[])
        bases = [f"/api/gm/campaigns/{cid}/organizations", f"/api/gm/worlds/{wid}/organizations"]
        return h_gm, h_p, uid_p, cid, wid, shown, hidden, bases

    def _assert_blank(self, body):
        assert body["name"] == "Shown"
        assert all(body.get(k) is None for k in (*self.SECRET, "image_path")), body

    def test_list_and_page(self, client):
        h_gm, h_p, _, _, _, shown, hidden, bases = self._setup(client)
        client.post(f"{bases[0]}/{shown}/image", files={"file": ("e.png", b"\x89PNG", "image/png")}, headers=h_gm)
        for base in bases:
            [row] = client.get(base, headers=h_p).json()
            self._assert_blank(row)
            self._assert_blank(client.get(f"{base}/{shown}", headers=h_p).json())
            refused = client.get(f"{base}/{hidden}", headers=h_p)
            assert refused.status_code == 403 and "Hidden One" not in refused.text

    def test_history(self, client):
        h_gm, h_p, _, _, wid, shown, hidden, _ = self._setup(client)
        url = f"/api/gm/worlds/{wid}/revisions/organization"
        for version in client.get(f"{url}/{shown}", headers=h_p).json():
            self._assert_blank(version["snapshot"])
        assert client.get(f"{url}/{hidden}", headers=h_p).status_code == 403

    def test_a_section_without_the_piece_shows_nothing(self, client):
        h_gm, h_p, uid_p, _, wid, _, hidden, bases = self._setup(client)
        share(client, h_gm, wid, "organization", hidden, user_id=uid_p, piece=False, sections=["details"])
        assert client.get(f"{bases[0]}/{hidden}", headers=h_p).status_code == 403

    def test_sharing_with_one_campaign_does_not_reach_another(self, client):
        h_gm, _, _, _, wid, shown, _, bases = self._setup(client)
        h_b, uid_b = make_user(client, 5)
        other = make_campaign_in_world(client, h_gm, wid, name="Other")
        invite_player(client, h_gm, other, uid_b)
        assert client.get(bases[1], headers=h_b).json() == []
        assert client.get(f"{bases[1]}/{shown}", headers=h_b).status_code == 403


class TestLeakOrganizationMember:
    """A membership is readable from three places: the organization's members, an NPC's organizations and a character's.
    A player gets it from none of them unless the members section is shared, they can see the person, and it is not
    secret (or it is their own character). What is left out leaves no trace."""

    def _setup(self, client):
        """An organization shared in full with the campaign of players P and Q; members: an innkeeper (NPC) and P's and
        Q's characters, all shared with the campaign, each with a GM note."""
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        h_q, uid_q = make_user(client, 3)
        cid = make_campaign(client, h_gm)
        wid = world_of(client, h_gm, cid)
        invite_player(client, h_gm, cid, uid_p)
        invite_player(client, h_gm, cid, uid_q)
        mk = lambda url, h, **body: client.post(url, json=body, headers=h).json()["id"]
        base = f"/api/gm/worlds/{wid}/organizations"
        org = mk(base, h_gm, name="Resistance", org_type="S-type")
        npc = mk("/api/gm/campaigns/npcs", h_gm, name="Innkeeper", race="Human", world_id=wid)
        char = lambda h, name: mk("/api/characters", h, name=name, race="Human", char_class="Fighter", campaign_id=cid)
        s = {"h_gm": h_gm, "h_p": h_p, "h_q": h_q, "uid_p": uid_p, "cid": cid, "wid": wid, "base": base, "org": org,
             "npc": npc, "p_char": char(h_p, "Pip"), "q_char": char(h_q, "Quill"), "client": client, "m": {}}
        share(client, h_gm, wid, "organization", org, campaign_id=cid)
        for kind, key in (("npc", "npc"), ("character", "p_char"), ("character", "q_char")):
            share(client, h_gm, wid, kind, s[key], campaign_id=cid)
            s["m"][key] = mk(f"{base}/{org}/members", h_gm, person_type=kind, person_id=s[key], role=f"Role-{key}",
                             gm_note="S-note")
        return s

    def _set_secret(self, s, *keys, secret=True):
        for key in keys:
            r = s["client"].put(f"{s['base']}/{s['org']}/members/{s['m'][key]}", json={"is_secret": secret},
                                headers=s["h_gm"])
            assert r.status_code == 200, r.text

    def _seen(self, s, h):
        """What this player gets, per place: the people listed on the organization, and on whose page it is listed —
        through both addresses, which must agree."""
        answers = []
        for base in (s["base"], f"/api/gm/campaigns/{s['cid']}/organizations"):
            page = s["client"].get(f"{base}/{s['org']}/members", headers=h)
            rows = page.json() if page.status_code == 200 else []
            text = page.text
            sides = set()
            for kind, key in (("npc", "npc"), ("character", "p_char"), ("character", "q_char")):
                r = s["client"].get(f"{base}/memberships/{kind}/{s[key]}", headers=h)
                text += r.text
                if r.status_code == 200 and r.json():
                    sides.add(key)
            assert "S-note" not in text and "position" not in text
            keys = {("npc", s["npc"]): "npc", ("character", s["p_char"]): "p_char", ("character", s["q_char"]): "q_char"}
            answers.append(({keys[(m["person"]["type"], m["person"]["id"])] for m in rows}, sides))
        assert answers[0] == answers[1]
        return answers[0]

    ALL = {"npc", "p_char", "q_char"}

    def test_visible_members_show_on_both_sides_without_the_gm_note(self, client):
        s = self._setup(client)
        assert self._seen(s, s["h_p"]) == (self.ALL, self.ALL)

    def test_secret_members_show_to_their_owner_only(self, client):
        s = self._setup(client)
        self._set_secret(s, *self.ALL)
        assert self._seen(s, s["h_p"]) == ({"p_char"}, {"p_char"})
        assert self._seen(s, s["h_q"]) == ({"q_char"}, {"q_char"})
        [own] = client.get(f"{s['base']}/{s['org']}/members", headers=s["h_p"]).json()
        assert own["is_secret"] is True and own["gm_note"] is None
        self._set_secret(s, "npc", secret=False)  # revealed: both pages show it
        assert self._seen(s, s["h_p"]) == ({"npc", "p_char"}, {"npc", "p_char"})

    def test_the_members_section_gates_both_sides_even_for_the_owner(self, client):
        s = self._setup(client)
        share(client, s["h_gm"], s["wid"], "organization", s["org"], campaign_id=s["cid"], sections=["details", "beliefs"])
        assert self._seen(s, s["h_p"]) == (set(), set())

    def test_a_hidden_organization_is_not_named_on_a_persons_page(self, client):
        s = self._setup(client)
        share(client, s["h_gm"], s["wid"], "organization", s["org"], campaign_id=s["cid"], piece=False, sections=["members"])
        assert client.get(f"{s['base']}/{s['org']}/members", headers=s["h_p"]).status_code == 403
        assert self._seen(s, s["h_p"]) == (set(), set())

    def test_a_person_the_player_cannot_see_is_left_out_without_a_trace(self, client):
        s = self._setup(client)
        for kind, key in (("npc", "npc"), ("character", "q_char"), ("character", "p_char")):
            share(client, s["h_gm"], s["wid"], kind, s[key], campaign_id=s["cid"], piece=False, sections=[])
        assert self._seen(s, s["h_p"]) == ({"p_char"}, {"p_char"})  # their own needs no share
        text = client.get(f"{s['base']}/{s['org']}/members", headers=s["h_p"]).text
        assert "Innkeeper" not in text and "Quill" not in text
        for kind, key in (("npc", "npc"), ("character", "q_char")):
            refused = client.get(f"{s['base']}/memberships/{kind}/{s[key]}", headers=s["h_p"])
            assert refused.status_code == 403 and "Resistance" not in refused.text

    def test_unshared_sections_stay_blank_in_a_membership(self, client):
        """The emblem and type are the organization's Details; a portrait is the NPC's Appearance."""
        s = self._setup(client)
        png = {"file": ("e.png", b"\x89PNG", "image/png")}
        assert client.post(f"{s['base']}/{s['org']}/image", files=png, headers=s["h_gm"]).status_code == 200
        assert client.post(f"/api/gm/campaigns/npcs/{s['npc']}/image", files=png, headers=s["h_gm"]).status_code == 200
        share(client, s["h_gm"], s["wid"], "organization", s["org"], campaign_id=s["cid"], sections=["members"])
        share(client, s["h_gm"], s["wid"], "npc", s["npc"], campaign_id=s["cid"], sections=["identity"])
        for url in (f"{s['org']}/members", f"memberships/npc/{s['npc']}"):
            row = client.get(f"{s['base']}/{url}", headers=s["h_p"]).json()[0]
            assert row["person"]["name"] == "Innkeeper" and row["person"]["image_path"] is None
            assert row["organization"]["org_type"] is None and row["organization"]["image_path"] is None

    def test_nothing_else_mentions_the_members(self, client):
        """The organization's list, page and history never carry or count them."""
        s = self._setup(client)
        self._set_secret(s, *self.ALL)
        for url in (s["base"], f"{s['base']}/{s['org']}",
                    f"/api/gm/worlds/{s['wid']}/revisions/organization/{s['org']}",
                    f"/api/gm/campaigns/npcs/{s['npc']}", f"/api/characters/{s['q_char']}"):
            body = client.get(url, headers=s["h_p"])
            assert body.status_code == 200
            assert "Role-" not in body.text and "S-note" not in body.text and "is_secret" not in body.text


class TestLeakMap:
    """A hidden map is never returned, and nothing on it is reachable (T3)."""

    def test_two_players_see_different_maps_of_the_same_location(self, client):
        h_gm, _ = make_user(client, 1)
        h_a, uid_a = make_user(client, 2)
        h_b, uid_b = make_user(client, 3)
        wid = make_world(client, h_gm)
        ca = make_campaign_in_world(client, h_gm, wid, name="A")
        cb = make_campaign_in_world(client, h_gm, wid, name="B")
        invite_player(client, h_gm, ca, uid_a)
        invite_player(client, h_gm, cb, uid_b)
        loc = _location(client, h_gm, ca, "Yaara", visible=False)
        share(client, h_gm, wid, "location", loc, campaign_id=ca)
        share(client, h_gm, wid, "location", loc, campaign_id=cb)
        m_a, m_b = _map(client, h_gm, ca, loc), _map(client, h_gm, ca, loc)
        share(client, h_gm, wid, "map", m_a, campaign_id=ca)
        share(client, h_gm, wid, "map", m_b, user_id=uid_b)
        assert [m["id"] for m in client.get(f"{LOC(ca)}/{loc}/maps", headers=h_a).json()] == [m_a]
        assert [m["id"] for m in client.get(f"{LOC(cb)}/{loc}/maps", headers=h_b).json()] == [m_b]
        assert client.get(f"{LOC(ca)}/{loc}/maps/{m_b}/pins", headers=h_a).status_code == 403
        assert client.get(f"{LOC(cb)}/{loc}/maps/{m_a}/pins", headers=h_b).status_code == 403

    def test_a_hidden_maps_pins_never_returned_even_when_the_pins_are_shared(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        loc = _location(client, h_gm, cid, "Town", visible=True)
        mid = _map(client, h_gm, cid, loc)
        pin = _pin(client, h_gm, cid, loc, mid, "Treasure")
        share_with_campaign(client, h_gm, "pin", pin, cid)
        assert client.get(f"{LOC(cid)}/{loc}/maps", headers=h_p).json() == []
        resp = client.get(f"{LOC(cid)}/{loc}/maps/{mid}/pins", headers=h_p)
        assert resp.status_code == 403 and "Treasure" not in resp.text

    def test_a_shared_map_of_a_hidden_location_stays_hidden(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        loc = _location(client, h_gm, cid, "Secret Lair", visible=False)
        mid = _map(client, h_gm, cid, loc)
        share_with_campaign(client, h_gm, "map", mid, cid)
        assert client.get(f"{LOC(cid)}/{loc}/maps", headers=h_p).status_code == 403
        assert client.get(f"{LOC(cid)}/{loc}/maps/{mid}/pins", headers=h_p).status_code == 403

    def test_gm_marker(self, client):
        h_gm, _, _, cid = _player_setup(client)
        loc = _location(client, h_gm, cid, "Town", visible=True)
        shown, hidden = _map(client, h_gm, cid, loc), _map(client, h_gm, cid, loc)
        share_with_campaign(client, h_gm, "map", shown, cid)
        maps = client.get(f"{LOC(cid)}/{loc}/maps", headers=h_gm).json()
        assert {m["id"]: m["is_shared"] for m in maps} == {shown: True, hidden: False}

    def test_grants_api_finds_the_maps_world(self, client):
        h_gm, _, _, cid = _player_setup(client)
        loc = _location(client, h_gm, cid, "Town", visible=True)
        mid = _map(client, h_gm, cid, loc)
        other = make_world(client, h_gm, name="Elsewhere")
        assert client.get(f"/api/gm/worlds/{other}/grants/map/{mid}", headers=h_gm).status_code == 404
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        body = client.get(f"/api/gm/worlds/{wid}/grants/map/{mid}", headers=h_gm).json()
        assert body["sections"] == [] and body["grants"] == []


class TestLeakPin:
    """A hidden pin is never returned; its description is a section of its own (T3)."""

    def _setup(self, client):
        h_gm, h_p, uid_p, cid = _player_setup(client)
        loc = _location(client, h_gm, cid, "Town", visible=True)
        mid = _map(client, h_gm, cid, loc)
        share_with_campaign(client, h_gm, "map", mid, cid)
        return h_gm, h_p, uid_p, cid, loc, mid

    def test_hidden_pin_not_returned(self, client):
        h_gm, h_p, _, cid, loc, mid = self._setup(client)
        _pin(client, h_gm, cid, loc, mid, "Hidden Door", description="Behind the bookcase")
        shown = _pin(client, h_gm, cid, loc, mid, "Well")
        share_with_campaign(client, h_gm, "pin", shown, cid)
        resp = client.get(f"{LOC(cid)}/{loc}/maps/{mid}/pins", headers=h_p)
        assert [p["label"] for p in resp.json()] == ["Well"]
        assert "Hidden Door" not in resp.text and "bookcase" not in resp.text

    def test_description_is_a_section(self, client):
        h_gm, h_p, uid_p, cid, loc, mid = self._setup(client)
        pin = _pin(client, h_gm, cid, loc, mid, "Cave", description="A dragon sleeps here")
        share_with_campaign(client, h_gm, "pin", pin, cid, sections=[])
        got = client.get(f"{LOC(cid)}/{loc}/maps/{mid}/pins", headers=h_p).json()[0]
        assert got["label"] == "Cave" and got["description"] is None and got["revealed_sections"] == []
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        share(client, h_gm, wid, "pin", pin, user_id=uid_p, piece=False, sections=["description"])
        got = client.get(f"{LOC(cid)}/{loc}/maps/{mid}/pins", headers=h_p).json()[0]
        assert got["description"] == "A dragon sleeps here" and got["revealed_sections"] == ["description"]

    def test_a_hidden_pin_does_not_place_a_visible_child_in_the_tree(self, client):
        h_gm, h_p, _, cid, loc, mid = self._setup(client)
        child = _location(client, h_gm, cid, "Cellar", visible=True)
        _pin(client, h_gm, cid, loc, mid, "Trapdoor", linked_location_id=child)
        listed = {l["id"]: l for l in client.get(LOC(cid), headers=h_p).json()}
        assert listed[loc]["pin_child_ids"] == []


class TestLeakEra:
    """A hidden era is never named — not in the calendar, an event's dates, an event's era id, the current date, a
    session's or a character event's dates (T4)."""

    def _setup(self, client):
        h_gm, h_p, uid_p, cid = _player_setup(client)
        base = f"/api/gm/campaigns/{cid}/calendar"
        assert client.post(base, json={"name": "Cal"}, headers=h_gm).status_code == 201
        shown = client.post(f"{base}/eras", json={"name": "Age of Light", "abbreviation": "AL",
                                                  "direction": "ascending"}, headers=h_gm).json()
        hidden = client.post(f"{base}/eras", json={"name": "The Hidden Age", "abbreviation": "HA",
                                                   "direction": "ascending", "anchor_era_id": shown["id"],
                                                   "anchor_era_year": 100, "anchor_this_year": 1}, headers=h_gm).json()
        share_with_campaign(client, h_gm, "era", shown["id"], cid)
        return h_gm, h_p, uid_p, cid, shown["id"], hidden["id"]

    def test_not_in_the_calendar(self, client):
        h_gm, h_p, _, cid, shown, hidden = self._setup(client)
        resp = client.get(f"/api/gm/campaigns/{cid}/calendar", headers=h_p)
        assert [e["id"] for e in resp.json()["eras"]] == [shown]
        assert "Hidden Age" not in resp.text and resp.json()["eras"][0]["is_shared"] is None

    def test_not_in_an_events_dates_or_era_id(self, client):
        h_gm, h_p, _, cid, shown, hidden = self._setup(client)
        e = client.post(f"/api/gm/campaigns/{cid}/timeline",
                        json={"title": "E", "era_id": hidden, "year": 5, "share_with_campaign_id": cid},
                        headers=h_gm).json()["id"]
        for url in (f"/api/gm/campaigns/{cid}/timeline", f"/api/gm/campaigns/{cid}/timeline/{e}"):
            resp = client.get(url, headers=h_p)
            body = resp.json()[0] if isinstance(resp.json(), list) else resp.json()
            assert body["era_id"] is None
            assert [d["abbreviation"] for d in body["era_dates"]] == ["AL"]  # HA 5 = AL 104
            assert "Hidden Age" not in resp.text and '"HA"' not in resp.text

    def test_not_in_a_sessions_or_character_events_dates(self, client):
        h_gm, h_p, _, cid, shown, hidden = self._setup(client)
        s = client.post(f"/api/gm/campaigns/{cid}/sessions",
                        json={"title": "S", "era_id": hidden, "year": 5, "share_with_campaign": True},
                        headers=h_gm).json()["id"]
        for url in (f"/api/gm/campaigns/{cid}/sessions/{s}", f"/api/gm/campaigns/{cid}/sessions"):
            resp = client.get(url, headers=h_p)
            body = resp.json()[0] if isinstance(resp.json(), list) else resp.json()
            assert [d["abbreviation"] for d in body["era_dates"]] == ["AL"] and "Hidden Age" not in resp.text
            assert body["era_id"] is None  # T5: a session's own era id named the hidden era
        char = client.post("/api/characters", json={"name": "Hero", "race": "Human", "char_class": "Fighter",
                                                     "campaign_id": cid}, headers=h_p).json()["id"]
        # Made by the GM from the player's sheet: its owner sees it (gm/worlds/anchors.py), dated only in shown eras.
        r = client.post(f"/api/anchors/character/{char}/timeline_event",
                        json={"title": "Born", "era_id": hidden, "year": 5}, headers=h_gm)
        assert r.status_code == 201, r.text
        resp = client.get(f"/api/anchors/character/{char}/timeline_event", headers=h_p)
        assert resp.json()[0]["summary"] == "104 AL" and "Hidden Age" not in resp.text and "HA" not in resp.text

    def test_grant_api_finds_an_eras_world(self, client):
        h_gm, _, _, cid, shown, _ = self._setup(client)
        other = make_world(client, h_gm, name="Elsewhere")
        assert client.get(f"/api/gm/worlds/{other}/grants/era/{shown}", headers=h_gm).status_code == 404
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        body = client.get(f"/api/gm/worlds/{wid}/grants/era/{shown}", headers=h_gm).json()
        assert body["sections"] == [] and [g["grantee_id"] for g in body["grants"]] == [cid]

    def test_deleting_an_era_deletes_its_grants(self, client):
        h_gm, _, _, cid, shown, hidden = self._setup(client)
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        share_with_campaign(client, h_gm, "era", hidden, cid)
        assert client.delete(f"/api/gm/campaigns/{cid}/calendar/eras/{hidden}", headers=h_gm).status_code == 204
        assert client.get(f"/api/gm/worlds/{wid}/grants/era/{hidden}", headers=h_gm).status_code == 404


class TestLeakTimelineEvent:
    """A hidden event is never returned or named; what happened is a section; its junctions name only what the
    player can see (T4)."""

    def _ev(self, client, h, cid, title, **fields):
        r = client.post(f"/api/gm/campaigns/{cid}/timeline", json={"title": title, **fields}, headers=h)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def test_hidden_event_not_listed_or_readable(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        hidden = self._ev(client, h_gm, cid, "The Betrayal", description="The king dies")
        shown = self._ev(client, h_gm, cid, "The Coronation", share_with_campaign_id=cid)
        resp = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=h_p)
        assert [e["id"] for e in resp.json()] == [shown] and "Betrayal" not in resp.text
        for path in ("", "/npcs", "/locations"):
            assert client.get(f"/api/gm/campaigns/{cid}/timeline/{hidden}{path}", headers=h_p).status_code == 403
        assert len(client.get(f"/api/gm/campaigns/{cid}/timeline", headers=h_gm).json()) == 2

    def test_description_is_a_section(self, client):
        h_gm, h_p, uid_p, cid = _player_setup(client)
        e = self._ev(client, h_gm, cid, "The Flood", description="The dam was sabotaged")
        share_with_campaign(client, h_gm, "timeline_event", e, cid, sections=[])
        got = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=h_p).json()[0]
        assert got["title"] == "The Flood" and got["description"] is None and got["revealed_sections"] == []
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        share(client, h_gm, wid, "timeline_event", e, user_id=uid_p, piece=False, sections=["description"])
        got = client.get(f"/api/gm/campaigns/{cid}/timeline/{e}", headers=h_p).json()
        assert got["description"] == "The dam was sabotaged" and got["revealed_sections"] == ["description"]
        assert got["is_shared"] is None  # the GM's marker is not for players

    def test_hidden_event_not_named_through_session_or_character_links(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        hidden = self._ev(client, h_gm, cid, "The Betrayal")
        shown = self._ev(client, h_gm, cid, "The Coronation", share_with_campaign_id=cid)
        s = client.post(f"/api/gm/campaigns/{cid}/sessions", json={"title": "S1", "share_with_campaign": True},
                        headers=h_gm).json()["id"]
        for e in (hidden, shown):
            client.post(f"/api/gm/campaigns/{cid}/sessions/{s}/timeline-events", json={"event_id": e}, headers=h_gm)
        url = f"/api/gm/campaigns/{cid}/sessions/{s}"
        assert [l["event_title"] for l in client.get(f"{url}/timeline-events", headers=h_p).json()] == ["The Coronation"]
        assert "Betrayal" not in client.get(url, headers=h_p).text

    def test_session_event_filter_is_not_an_oracle(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        hidden = self._ev(client, h_gm, cid, "The Betrayal")
        s = client.post(f"/api/gm/campaigns/{cid}/sessions", json={"title": "S1", "share_with_campaign": True},
                        headers=h_gm).json()["id"]
        client.post(f"/api/gm/campaigns/{cid}/sessions/{s}/timeline-events", json={"event_id": hidden}, headers=h_gm)
        assert client.get(f"/api/gm/campaigns/{cid}/sessions?event_id={hidden}", headers=h_p).json() == []
        assert len(client.get(f"/api/gm/campaigns/{cid}/sessions?event_id={hidden}", headers=h_gm).json()) == 1

    @pytest.mark.parametrize("kind", ["npc", "location"])
    def test_npc_and_location_filters_are_not_an_oracle(self, client, kind):
        """T2/T3 security reviews: ?npc_id= / ?location_id= on a hidden piece used to tell a player which visible
        events link it."""
        h_gm, h_p, _, cid = _player_setup(client)
        if kind == "npc":
            piece = client.post("/api/gm/campaigns/npcs", json={"campaign_id": cid, "name": "Hidden One", "race": "Elf"},
                                headers=h_gm).json()["id"]
        else:
            piece = _location(client, h_gm, cid, "Secret Lair", visible=False)
        e = self._ev(client, h_gm, cid, "Shown", share_with_campaign_id=cid)
        r = client.post(f"/api/gm/campaigns/{cid}/timeline/{e}/{kind}s", json={f"{kind}_id": piece}, headers=h_gm)
        assert r.status_code == 201, r.text
        url = f"/api/gm/campaigns/{cid}/timeline?{kind}_id={piece}"
        assert client.get(url, headers=h_p).json() == []
        assert [x["id"] for x in client.get(url, headers=h_gm).json()] == [e]
        # Once the piece is shared, the filter works for the player too
        share_with_campaign(client, h_gm, kind, piece, cid)
        assert [x["id"] for x in client.get(url, headers=h_p).json()] == [e]

    def test_create_shared_with_a_campaign_of_another_world_is_refused(self, client):
        h_gm, _, _, cid = _player_setup(client)
        other = make_campaign(client, h_gm, name="Elsewhere")
        r = client.post(f"/api/gm/campaigns/{cid}/timeline", json={"title": "E", "share_with_campaign_id": other},
                        headers=h_gm)
        assert r.status_code == 400

    def test_deleting_an_event_deletes_its_grants(self, client):
        h_gm, _, _, cid = _player_setup(client)
        e = self._ev(client, h_gm, cid, "E", share_with_campaign_id=cid)
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        assert client.delete(f"/api/gm/campaigns/{cid}/timeline/{e}", headers=h_gm).status_code == 204
        assert client.get(f"/api/gm/worlds/{wid}/grants/timeline_event/{e}", headers=h_gm).status_code == 404


class TestLeakSession:
    """A session note is shared only inside its own campaign (T5), all or nothing. A hidden session is never listed or
    read; the NPCs / locations / events it links stay hidden unless the player can see them, and no list filter is an
    oracle for a hidden id."""

    def _session(self, client, h, cid, title="S1", **fields):
        r = client.post(f"/api/gm/campaigns/{cid}/sessions", json={"title": title, **fields}, headers=h)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def test_hidden_session_not_listed_or_readable(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        hidden = self._session(client, h_gm, cid, "The Betrayal", gm_notes="secret")
        shown = self._session(client, h_gm, cid, "The Coronation", share_with_campaign=True)
        resp = client.get(f"/api/gm/campaigns/{cid}/sessions", headers=h_p)
        assert [s["id"] for s in resp.json()] == [shown] and "Betrayal" not in resp.text
        for path in ("", "/npcs", "/locations", "/timeline-events", "/characters"):
            assert client.get(f"/api/gm/campaigns/{cid}/sessions/{hidden}{path}", headers=h_p).status_code == 403
        assert len(client.get(f"/api/gm/campaigns/{cid}/sessions", headers=h_gm).json()) == 2

    def test_all_or_nothing_and_gm_notes_never(self, client):
        """A session has no sections (Robert, 2026-12-09: the notes are what happened): a player it is shared with sees
        all of it — except gm_notes, which no grant reveals."""
        h_gm, h_p, _, cid = _player_setup(client)
        s = self._session(client, h_gm, cid, "Night at the Inn", summary="They drank", content="<p>Long tale</p>",
                          music_url="https://example.com/a.mp3", music_description="Tavern song", gm_notes="trap",
                          share_with_campaign=True)
        got = client.get(f"/api/gm/campaigns/{cid}/sessions/{s}", headers=h_p).json()
        assert got["summary"] == "They drank" and got["content"] == "<p>Long tale</p>"
        assert got["music_url"] and got["music_description"] == "Tavern song"
        assert got["gm_notes"] is None and got["is_shared"] is None and "trap" not in str(got)
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        r = client.put(f"/api/gm/worlds/{wid}/grants/session/{s}", headers=h_gm,
                       json={"grantee_type": "campaign", "grantee_id": cid, "piece": True, "sections": ["summary"]})
        assert r.status_code == 422
        # The GM's own reads are untouched by the redaction (the row is never mutated)
        gm = client.get(f"/api/gm/campaigns/{cid}/sessions/{s}", headers=h_gm).json()
        assert gm["gm_notes"] == "trap" and gm["is_shared"] is True

    def test_linked_pieces_the_player_cannot_see_stay_hidden(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        s = self._session(client, h_gm, cid, share_with_campaign=True)
        npc = client.post("/api/gm/campaigns/npcs", json={"campaign_id": cid, "name": "Hidden One", "race": "Elf"},
                          headers=h_gm).json()["id"]
        loc = _location(client, h_gm, cid, "Secret Lair", visible=False)
        ev = client.post(f"/api/gm/campaigns/{cid}/timeline", json={"title": "The Betrayal"}, headers=h_gm).json()["id"]
        base = f"/api/gm/campaigns/{cid}/sessions/{s}"
        for path, body in (("npcs", {"npc_id": npc}), ("locations", {"location_id": loc}),
                           ("timeline-events", {"event_id": ev})):
            assert client.post(f"{base}/{path}", json=body, headers=h_gm).status_code == 201
        got = client.get(base, headers=h_p)
        assert got.status_code == 200
        for word in ("Hidden One", "Secret Lair", "The Betrayal"):
            assert word not in got.text
        data = got.json()
        assert data["npc_links"] == [] and data["location_links"] == [] and data["event_links"] == []
        for path in ("npcs", "locations", "timeline-events"):
            assert client.get(f"{base}/{path}", headers=h_p).json() == []
        gm = client.get(base, headers=h_gm).json()
        assert len(gm["npc_links"]) == len(gm["location_links"]) == len(gm["event_links"]) == 1

    @pytest.mark.parametrize("kind", ["npc", "location"])
    def test_npc_and_location_filters_are_not_an_oracle(self, client, kind):
        """T4 security review: ?npc_id= / ?location_id= on a hidden piece told a player which sessions link it."""
        h_gm, h_p, _, cid = _player_setup(client)
        if kind == "npc":
            piece = client.post("/api/gm/campaigns/npcs", json={"campaign_id": cid, "name": "Hidden One", "race": "Elf"},
                                headers=h_gm).json()["id"]
        else:
            piece = _location(client, h_gm, cid, "Secret Lair", visible=False)
        s = self._session(client, h_gm, cid, share_with_campaign=True)
        r = client.post(f"/api/gm/campaigns/{cid}/sessions/{s}/{kind}s", json={f"{kind}_id": piece}, headers=h_gm)
        assert r.status_code == 201, r.text
        url = f"/api/gm/campaigns/{cid}/sessions?{kind}_id={piece}"
        assert client.get(url, headers=h_p).json() == []
        assert [x["id"] for x in client.get(url, headers=h_gm).json()] == [s]
        share_with_campaign(client, h_gm, kind, piece, cid)
        assert [x["id"] for x in client.get(url, headers=h_p).json()] == [s]

    def test_shared_only_inside_its_own_campaign(self, client):
        """Grantees of a session are its campaign and that campaign's players — never another campaign of the world or
        a player who plays only there."""
        h_gm, h_p, uid_p, cid = _player_setup(client)
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        other = make_campaign_in_world(client, h_gm, wid, name="Other Table")
        h_o, uid_o = make_user(client, 3)
        invite_player(client, h_gm, other, uid_o)
        s = self._session(client, h_gm, cid)
        url = f"/api/gm/worlds/{wid}/grants/session/{s}"
        for body in ({"grantee_type": "campaign", "grantee_id": other, "piece": True, "sections": []},
                     {"grantee_type": "user", "grantee_id": uid_o, "piece": True, "sections": []}):
            assert client.put(url, json=body, headers=h_gm).status_code == 400
        who = client.get(f"/api/gm/worlds/{wid}/grantees?content_type=session&content_id={s}", headers=h_gm).json()
        assert [c["id"] for c in who["campaigns"]] == [cid] and [p["id"] for p in who["players"]] == [uid_p]
        # Without a piece the grantees stay world-wide (world content)
        everyone = client.get(f"/api/gm/worlds/{wid}/grantees", headers=h_gm).json()
        assert {c["id"] for c in everyone["campaigns"]} == {cid, other}
        # A player of the other campaign never sees it, even through the session list of their own campaign
        share(client, h_gm, wid, "session", s, user_id=uid_p)
        assert client.get(f"/api/gm/campaigns/{other}/sessions", headers=h_o).json() == []
        assert client.get(f"/api/gm/campaigns/{cid}/sessions", headers=h_o).status_code == 403

    def test_ended_campaign_keeps_its_session_grants(self, client):
        h_gm, h_p, _, cid = _player_setup(client)
        s = self._session(client, h_gm, cid, share_with_campaign=True)
        assert client.put(f"/api/gm/campaigns/{cid}", json={"status": "ended"}, headers=h_gm).status_code == 200
        assert [x["id"] for x in client.get(f"/api/gm/campaigns/{cid}/sessions", headers=h_p).json()] == [s]

    def test_deleting_a_session_deletes_its_grants(self, client):
        h_gm, _, _, cid = _player_setup(client)
        s = self._session(client, h_gm, cid, share_with_campaign=True)
        assert client.delete(f"/api/gm/campaigns/{cid}/sessions/{s}", headers=h_gm).status_code == 204
        db = _SessionLocal()
        try:
            from gm.worlds.models import ContentGrant
            assert db.query(ContentGrant).filter(ContentGrant.content_type == "session",
                                                 ContentGrant.content_id == s).count() == 0
        finally:
            db.close()

    def test_deleting_a_campaign_deletes_its_session_grants(self, client):
        h_gm, _, _, cid = _player_setup(client)
        s = self._session(client, h_gm, cid, share_with_campaign=True)
        assert client.delete(f"/api/gm/campaigns/{cid}", params={"confirm_name": "Test Campaign"},
                             headers=h_gm).status_code == 204
        db = _SessionLocal()
        try:
            from gm.worlds.models import ContentGrant
            assert db.query(ContentGrant).filter(
                ((ContentGrant.content_type == "session") & (ContentGrant.content_id == s))
                | ((ContentGrant.grantee_type == "campaign") & (ContentGrant.grantee_id == cid))).count() == 0
        finally:
            db.close()


class TestLeakCharacter:
    """A character is shared through grants (T6), all or nothing. An unshared character is never listed or read —
    nor its NPCs and timeline events — nor named as a session's character link. Its owner always sees it; gm_notes go
    to no one but the GM, personal_notes to no one but the owner and the GM."""

    def _character(self, client, h, cid, name, **fields):
        r = client.post("/api/characters", headers=h, json={"name": name, "race": "Human", "char_class": "Fighter",
                                                            "campaign_id": cid, **fields})
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def _two_players(self, client):
        h_gm, h_p, uid_p, cid = _player_setup(client)
        h_o, uid_o = make_user(client, 3)
        invite_player(client, h_gm, cid, uid_o)
        return h_gm, h_p, uid_p, h_o, uid_o, cid

    def test_unshared_character_never_listed_or_read(self, client):
        h_gm, h_p, _, h_o, _, cid = self._two_players(client)
        secret = self._character(client, h_o, cid, "Shadow Vex")
        assert "Shadow Vex" not in client.get(f"/api/characters/campaign/{cid}", headers=h_p).text
        assert client.get(f"/api/characters/{secret}", headers=h_p).status_code == 403
        from gm.worlds.anchors import ANCHORS
        for content_type, link in ANCHORS["character"].links.items():  # every list hung off the sheet
            if link.create_only:  # never listed there (its memberships: TestLeakOrganizationMember)
                continue
            assert client.get(f"/api/anchors/character/{secret}/{content_type}", headers=h_p).status_code == 403
        # The owner and the GM always see it
        assert client.get(f"/api/characters/{secret}", headers=h_o).status_code == 200
        assert client.get(f"/api/characters/{secret}", headers=h_gm).status_code == 200

    def test_all_or_nothing_private_notes_never(self, client):
        h_gm, h_p, _, h_o, _, cid = self._two_players(client)
        char = self._character(client, h_o, cid, "Shadow Vex", backstory="Raised by wolves",
                               personal_notes="I am the heir")
        client.put(f"/api/characters/{char}", json={"gm_notes": "doomed"}, headers=h_gm)
        share_with_campaign(client, h_gm, "character", char, cid)
        got = client.get(f"/api/characters/{char}", headers=h_p)
        assert got.status_code == 200
        data = got.json()
        assert data["backstory"] == "Raised by wolves"
        assert data["gm_notes"] is None and data["personal_notes"] is None and data["is_shared"] is None
        assert "doomed" not in got.text and "heir" not in got.text
        listed = client.get(f"/api/characters/campaign/{cid}", headers=h_p)
        assert "doomed" not in listed.text and "heir" not in listed.text
        # The redaction never touched the row: the owner and the GM still read their notes
        assert client.get(f"/api/characters/{char}", headers=h_o).json()["personal_notes"] == "I am the heir"
        gm = client.get(f"/api/characters/{char}", headers=h_gm).json()
        assert gm["gm_notes"] == "doomed" and gm["personal_notes"] == "I am the heir"
        wid = gm["world_id"]
        r = client.put(f"/api/gm/worlds/{wid}/grants/character/{char}", headers=h_gm,
                       json={"grantee_type": "campaign", "grantee_id": cid, "piece": True, "sections": ["stats"]})
        assert r.status_code == 422  # a character has no sections

    def test_shared_with_one_player_only(self, client):
        h_gm, h_p, uid_p, h_o, uid_o, cid = self._two_players(client)
        h_t, uid_t = make_user(client, 4)
        invite_player(client, h_gm, cid, uid_t)
        char = self._character(client, h_o, cid, "Shadow Vex")
        wid = client.get(f"/api/gm/campaigns/{cid}", headers=h_gm).json()["world_id"]
        share(client, h_gm, wid, "character", char, user_id=uid_p)
        assert client.get(f"/api/characters/{char}", headers=h_p).status_code == 200
        assert client.get(f"/api/characters/{char}", headers=h_t).status_code == 403
        assert "Shadow Vex" not in client.get(f"/api/characters/campaign/{cid}", headers=h_t).text

    def test_another_worlds_player_gets_nothing(self, client):
        h_gm, _, _, h_o, _, cid = self._two_players(client)
        char = self._character(client, h_o, cid, "Shadow Vex")
        share_with_campaign(client, h_gm, "character", char, cid)
        h_x, _ = make_user(client, 5)
        make_campaign(client, h_x, name="Elsewhere")
        assert client.get(f"/api/characters/{char}", headers=h_x).status_code == 403

    def test_session_never_names_a_hidden_character(self, client):
        h_gm, h_p, _, h_o, _, cid = self._two_players(client)
        hidden = self._character(client, h_o, cid, "Shadow Vex")
        mine = self._character(client, h_p, cid, "My Hero")
        s = client.post(f"/api/gm/campaigns/{cid}/sessions", json={"title": "S1", "share_with_campaign": True},
                        headers=h_gm).json()["id"]
        for char in (hidden, mine):
            r = client.post(f"/api/gm/campaigns/{cid}/sessions/{s}/characters", json={"character_id": char},
                            headers=h_gm)
            assert r.status_code == 201, r.text
        base = f"/api/gm/campaigns/{cid}/sessions/{s}"
        got = client.get(base, headers=h_p)
        assert "Shadow Vex" not in got.text
        assert [c["character_name"] for c in got.json()["character_links"]] == ["My Hero"]
        assert [c["character_name"] for c in client.get(f"{base}/characters", headers=h_p).json()] == ["My Hero"]
        share_with_campaign(client, h_gm, "character", hidden, cid)
        assert len(client.get(base, headers=h_p).json()["character_links"]) == 2
        assert len(client.get(base, headers=h_gm).json()["character_links"]) == 2

    def test_delete_takes_its_grants(self, client):
        h_gm, _, _, h_o, _, cid = self._two_players(client)
        char = self._character(client, h_o, cid, "Shadow Vex")
        share_with_campaign(client, h_gm, "character", char, cid)
        assert client.delete(f"/api/characters/{char}", headers=h_o).status_code == 204
        from gm.worlds.models import ContentGrant
        with _SessionLocal() as db:
            assert db.query(ContentGrant).filter(ContentGrant.content_type == "character",
                                                 ContentGrant.content_id == char).count() == 0
