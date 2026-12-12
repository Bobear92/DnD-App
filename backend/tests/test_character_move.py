"""Moving a character between campaigns of one world (World vs campaign T6, docs/tickets/world-vs-campaign.md).

POST /api/characters/{id}/move — GM only, same world only. A move COPIES the character (Robert, 2026-12-09): the copy
lives in the target and starts shared with nobody, like any new character; the original stays in its campaign FROZEN
(read-only until the GM unfreezes it), marked as an older version, with its sharing as it was. A different edition, an
ended target or a frozen character BLOCKS; campaign homebrew the character uses and an owner who is not a player in the
target are WARNINGS (the GM may move anyway). `dry_run` previews and changes nothing.
"""
from shared.enums import OwnerType
from players.races.models import Race
from shared.encyclopedia.items.weapons.models import Weapon
from players.characters.models import Character
from shared.file_storage import local_uploads_dir, KEY_PREFIX
from tests.conftest import (
    _SessionLocal, make_user, make_campaign, make_campaign_in_world, invite_player, share, world_of,
    share_with_campaign,
)
from tests.test_security_leaks import _insert

CHAR = {"name": "Aldric", "race": "Human", "char_class": "Fighter", "level": 3}


def _character(client, headers, campaign_id, **fields):
    resp = client.post("/api/characters", json={**CHAR, **fields, "campaign_id": campaign_id}, headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def _setup(client):
    """GM; player P in campaigns A and B of one world. Returns (h_gm, h_p, uid_p, a, b, char)."""
    h_gm, _ = make_user(client, 1)
    h_p, uid_p = make_user(client, 2)
    a = make_campaign(client, h_gm, name="Alpha")
    b = make_campaign_in_world(client, h_gm, world_of(client, h_gm, a), name="Beta")
    invite_player(client, h_gm, a, uid_p)
    invite_player(client, h_gm, b, uid_p)
    return h_gm, h_p, uid_p, a, b, _character(client, h_p, a)


def _move(client, h, char, campaign_id, dry_run=False):
    return client.post(f"/api/characters/{char}/move", json={"campaign_id": campaign_id, "dry_run": dry_run},
                       headers=h)


def _ids(client, h, campaign_id):
    return [c["id"] for c in client.get(f"/api/characters/campaign/{campaign_id}", headers=h).json()]


class TestMove:
    def test_a_move_copies_and_freezes_the_original(self, client):
        h_gm, h_p, _, a, b, char = _setup(client)
        client.put(f"/api/characters/{char}", headers=h_p,
                   json={"backstory": "Born at sea", "character_data": {"current_hp": 7, "feats": [{"name": "Alert"}]}})
        resp = _move(client, h_gm, char, b)
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["moved"] is True and body["blocked"] is None and body["warnings"] == []
        assert body["from_campaign_id"] == a and body["to_campaign_id"] == b
        new = body["new_character_id"]
        assert new and new != char
        # The original stays in A, frozen, pointing at its newer version; the copy is in B
        assert char in _ids(client, h_gm, a) and new in _ids(client, h_gm, b) and new not in _ids(client, h_gm, a)
        old = client.get(f"/api/characters/{char}", headers=h_gm).json()
        assert old["is_frozen"] is True and old["superseded_by_id"] == new and old["superseded_at"]
        copy = client.get(f"/api/characters/{new}", headers=h_p).json()
        assert copy["campaign_id"] == b and copy["user_id"] == old["user_id"] and copy["name"] == "Aldric"
        assert copy["backstory"] == "Born at sea" and copy["character_data"]["current_hp"] == 7
        assert copy["is_frozen"] is False and copy["superseded_by_id"] is None
        # The copy is live: its owner edits it, and the original does not change with it
        assert client.put(f"/api/characters/{new}", json={"name": "Aldric II"}, headers=h_p).status_code == 200
        assert client.get(f"/api/characters/{char}", headers=h_gm).json()["name"] == "Aldric"

    def test_the_copy_keeps_its_story_links(self, client):
        h_gm, h_p, _, a, b, char = _setup(client)
        assert client.post(f"/api/anchors/character/{char}/npc", json={"name": "My Sister"}, headers=h_p).status_code == 201
        new = _move(client, h_gm, char, b).json()["new_character_id"]
        assert [n["name"] for n in client.get(f"/api/anchors/character/{new}/npc", headers=h_p).json()] == ["My Sister"]
        assert [n["name"] for n in client.get(f"/api/anchors/character/{char}/npc", headers=h_p).json()] == ["My Sister"]

    def test_dry_run_changes_nothing(self, client):
        h_gm, _, _, a, b, char = _setup(client)
        body = _move(client, h_gm, char, b, dry_run=True).json()
        assert body["moved"] is False and body["blocked"] is None and body["new_character_id"] is None
        assert _ids(client, h_gm, b) == []
        assert client.get(f"/api/characters/{char}", headers=h_gm).json()["is_frozen"] is False

    def test_only_the_gm_moves(self, client):
        h_gm, h_p, _, a, b, char = _setup(client)
        assert _move(client, h_p, char, b).status_code == 403
        assert _move(client, h_p, char, b, dry_run=True).status_code == 403
        h_x, _ = make_user(client, 3)
        assert _move(client, h_x, char, b).status_code == 403
        assert _ids(client, h_gm, b) == []

    def test_same_world_only(self, client):
        h_gm, _, _, a, _, char = _setup(client)
        elsewhere = make_campaign(client, h_gm, name="Another World's Table")
        assert _move(client, h_gm, char, elsewhere).status_code == 400
        assert _move(client, h_gm, char, 999999).status_code == 400
        assert _move(client, h_gm, char, a).status_code == 400  # already there

    def test_a_stranger_gm_cannot_move_into_their_campaign(self, client):
        """Another GM's campaign is another world: no way in, even dry."""
        _, _, _, _, _, char = _setup(client)
        h_x, _ = make_user(client, 3)
        theirs = make_campaign(client, h_x, name="Thief Table")
        assert _move(client, h_x, char, theirs, dry_run=True).status_code == 403

    def test_missing_character_is_404(self, client):
        h_gm, _, _, _, b, _ = _setup(client)
        assert _move(client, h_gm, 999999, b).status_code == 404


class TestBlocked:
    def test_different_edition_is_blocked(self, client):
        h_gm, _, _, a, b, char = _setup(client)
        assert client.put(f"/api/gm/campaigns/{b}", json={"edition": "5.5e"}, headers=h_gm).status_code == 200
        preview = _move(client, h_gm, char, b, dry_run=True).json()
        assert "5.5e" in preview["blocked"] and "5e" in preview["blocked"]
        resp = _move(client, h_gm, char, b)
        assert resp.status_code == 400 and "edition" in resp.json()["detail"]
        assert _ids(client, h_gm, b) == []

    def test_an_ended_target_is_blocked(self, client):
        h_gm, _, _, a, b, char = _setup(client)
        client.put(f"/api/gm/campaigns/{b}", json={"status": "ended"}, headers=h_gm)
        assert "ended" in _move(client, h_gm, char, b, dry_run=True).json()["blocked"]
        assert _move(client, h_gm, char, b).status_code == 400
        assert char in _ids(client, h_gm, a)

    def test_a_frozen_character_cannot_move_again(self, client):
        h_gm, _, _, a, b, char = _setup(client)
        c = make_campaign_in_world(client, h_gm, world_of(client, h_gm, a), name="Gamma")
        assert _move(client, h_gm, char, b).json()["moved"] is True
        assert "frozen" in _move(client, h_gm, char, c, dry_run=True).json()["blocked"]
        assert _move(client, h_gm, char, c).status_code == 400


class TestWarnings:
    def test_homebrew_race_warns_with_what_the_target_has(self, client):
        h_gm, _, _, a, b, _ = _setup(client)
        h_p2, uid_p2 = make_user(client, 4)
        invite_player(client, h_gm, a, uid_p2)
        invite_player(client, h_gm, b, uid_p2)
        _insert(Race, OwnerType.campaign, a, "Skyborn")
        _insert(Race, OwnerType.campaign, a, "Dwarf")      # A's override of a base race…
        _insert(Race, OwnerType.system, None, "Dwarf")     # …which B reads as the base one
        _insert(Race, OwnerType.campaign, a, "Gnoll")
        _insert(Race, OwnerType.campaign, b, "Gnoll")      # B has its own Gnoll
        cases = {"Skyborn": "has nothing by that name", "Dwarf": "uses the base rules version",
                 "Gnoll": "has its own version"}
        for race, says in cases.items():
            char = _character(client, h_p2, a, race=race, name=race)
            warnings = _move(client, h_gm, char, b, dry_run=True).json()["warnings"]
            assert len(warnings) == 1 and f"Race '{race}' is Alpha homebrew" in warnings[0] and says in warnings[0]

    def test_feats_spells_and_items_warn_and_still_move(self, client):
        h_gm, h_p, _, a, b, _ = _setup(client)
        sword = _insert(Weapon, OwnerType.campaign, a, "Moonblade")
        base_sword = _insert(Weapon, OwnerType.system, None, "Longsword")
        from players.feats.models import Feat
        from shared.encyclopedia.spells.models import Spell
        _insert(Feat, OwnerType.campaign, a, "Stormborn")
        _insert(Spell, OwnerType.campaign, a, "Ember Lance")
        char = _character(client, h_p, a, character_data={
            "feats": [{"name": "Stormborn"}, {"name": "Alert"}],
            "known_spells": ["Ember Lance", "Fireball"],
            "inventory": [{"uid": "u1", "category": "weapons", "source_id": sword, "name": "Moonblade"},
                          {"uid": "u2", "category": "weapons", "source_id": base_sword, "name": "Longsword"}],
        })
        body = _move(client, h_gm, char, b).json()
        assert body["moved"] is True
        text = " | ".join(body["warnings"])
        assert len(body["warnings"]) == 3, text
        assert "Feat 'Stormborn'" in text and "Spell 'Ember Lance'" in text and "Item 'Moonblade'" in text
        assert "saved copy" in text  # feats and items are snapshots
        for word in ("Alert", "Fireball", "Longsword"):
            assert word not in text

    def test_owner_not_a_player_in_the_target_warns_but_moves(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        a = make_campaign(client, h_gm, name="Alpha")
        b = make_campaign_in_world(client, h_gm, world_of(client, h_gm, a), name="Beta")
        invite_player(client, h_gm, a, uid_p)
        char = _character(client, h_p, a)
        body = _move(client, h_gm, char, b).json()
        assert body["moved"] is True
        assert any("is not a player in Beta" in w for w in body["warnings"])
        # Its owner still owns it and can read it by id (they are still in the world through Alpha)
        assert client.get(f"/api/characters/{char}", headers=h_p).status_code == 200

    def test_the_original_stays_in_its_encounters(self, client):
        h_gm, _, _, a, b, char = _setup(client)
        enc = client.post(f"/api/gm/campaigns/{a}/encounters", json={"name": "Ambush", "character_ids": [char]},
                          headers=h_gm)
        assert enc.status_code == 201, enc.text
        assert _move(client, h_gm, char, b, dry_run=True).json()["warnings"] == []
        assert _move(client, h_gm, char, b).json()["moved"] is True
        got = client.get(f"/api/gm/campaigns/{a}/encounters/{enc.json()['id']}", headers=h_gm).json()
        assert [c["character_id"] for c in got["combatants"]] == [char]


class TestFrozen:
    """The older version a move leaves behind is read-only until the GM unfreezes it."""

    def _moved(self, client):
        h_gm, h_p, uid_p, a, b, char = _setup(client)
        new = _move(client, h_gm, char, b).json()["new_character_id"]
        return h_gm, h_p, a, b, char, new

    def test_nobody_edits_a_frozen_character(self, client):
        h_gm, h_p, a, _, char, _ = self._moved(client)
        for h in (h_p, h_gm):
            r = client.put(f"/api/characters/{char}", json={"name": "Changed"}, headers=h)
            assert r.status_code == 400 and "frozen" in r.json()["detail"]
        assert client.post(f"/api/anchors/character/{char}/npc", json={"name": "X"}, headers=h_p).status_code == 403
        assert client.delete(f"/api/characters/{char}/image", headers=h_p).status_code == 400
        assert client.delete(f"/api/characters/{char}", headers=h_p).status_code == 400
        # A player cannot unfreeze it either (the field is GM-only, and it stays refused)
        assert client.put(f"/api/characters/{char}", json={"is_frozen": False}, headers=h_p).status_code == 400
        # The GM may still write their own notes on it
        assert client.put(f"/api/characters/{char}", json={"gm_notes": "kept for history"},
                          headers=h_gm).status_code == 200

    def test_the_gm_unfreezes_it_and_it_is_editable_again(self, client):
        h_gm, h_p, _, _, char, _ = self._moved(client)
        r = client.put(f"/api/characters/{char}", json={"is_frozen": False}, headers=h_gm)
        assert r.status_code == 200 and r.json()["is_frozen"] is False
        assert r.json()["superseded_by_id"]  # still marked as an older version
        assert client.put(f"/api/characters/{char}", json={"name": "Aldric of A"}, headers=h_p).status_code == 200
        assert client.put(f"/api/characters/{char}", json={"is_frozen": True}, headers=h_gm).json()["is_frozen"] is True

    def test_the_gm_may_delete_it(self, client):
        h_gm, _, _, _, char, _ = self._moved(client)
        assert client.delete(f"/api/characters/{char}", headers=h_gm).status_code == 204

    def test_it_neither_rests_nor_joins_an_encounter(self, client):
        h_gm, _, a, _, char, _ = self._moved(client)
        rest = client.post(f"/api/characters/campaign/{a}/rest", json={"rest_type": "long", "character_ids": [char]},
                           headers=h_gm)
        assert rest.status_code == 200, rest.text
        assert rest.json()["applied_to"] == []
        enc = client.post(f"/api/gm/campaigns/{a}/encounters", json={"name": "Later", "character_ids": [char]},
                          headers=h_gm)
        assert enc.status_code == 400 and "frozen" in enc.json()["detail"]

    def test_removing_the_copys_portrait_keeps_the_originals_file(self, client):
        h_gm, h_p, uid_p, a, b, char = _setup(client)
        up = client.post(f"/api/characters/{char}/image", headers=h_p,
                         files={"file": ("me.png", b"\x89PNG\r\n\x1a\n" + b"0" * 32, "image/png")})
        assert up.status_code == 200, up.text
        key = up.json()["image_path"]
        new = _move(client, h_gm, char, b).json()["new_character_id"]
        assert client.get(f"/api/characters/{new}", headers=h_p).json()["image_path"] == key
        assert client.delete(f"/api/characters/{new}/image", headers=h_p).status_code == 200
        assert (local_uploads_dir() / key[len(KEY_PREFIX):]).is_file()
        assert client.get(f"/api/characters/{char}", headers=h_gm).json()["image_path"] == key


class TestSharingAfterAMove:
    def test_the_original_keeps_its_sharing_and_the_copy_starts_hidden(self, client):
        """Robert, 2026-12-09: the old copy has the visibility it had when frozen; the new one is like a new character —
        shared with nobody."""
        h_gm, h_p, uid_p, a, b, char = _setup(client)
        h_a, uid_a = make_user(client, 3)   # plays only in A
        h_b, uid_b = make_user(client, 4)   # plays only in B
        invite_player(client, h_gm, a, uid_a)
        invite_player(client, h_gm, b, uid_b)
        share_with_campaign(client, h_gm, "character", char, a)
        wid = world_of(client, h_gm, a)
        before = client.get(f"/api/gm/worlds/{wid}/grants/character/{char}", headers=h_gm).json()
        new = _move(client, h_gm, char, b).json()["new_character_id"]
        assert client.get(f"/api/gm/worlds/{wid}/grants/character/{char}", headers=h_gm).json() == before
        assert client.get(f"/api/gm/worlds/{wid}/grants/character/{new}", headers=h_gm).json()["grants"] == []
        assert client.get(f"/api/characters/{new}", headers=h_gm).json()["is_shared"] is False
        # A's player still sees the older version in A; nobody but the owner and GM sees the copy yet
        assert char in _ids(client, h_a, a)
        for h in (h_a, h_b):
            assert client.get(f"/api/characters/{new}", headers=h).status_code == 403
        assert new not in _ids(client, h_b, b)
        share(client, h_gm, wid, "character", new, campaign_id=b, sections=[])
        assert new in _ids(client, h_b, b)

    def test_done_scenario_end_a_move_to_b_the_player_still_sees_everything(self, client):
        """The ticket's done line: end campaign A, move a character into B, and the player still sees everything they
        knew — world content shared with A (an ended campaign still counts) and with them personally."""
        h_gm, h_p, uid_p, a, b, char = _setup(client)
        wid = world_of(client, h_gm, a)
        npc_a = client.post("/api/gm/campaigns/npcs", json={"campaign_id": a, "name": "Captain Vey", "race": "Elf"},
                            headers=h_gm).json()["id"]
        npc_me = client.post("/api/gm/campaigns/npcs", json={"campaign_id": a, "name": "Old Mira", "race": "Human"},
                             headers=h_gm).json()["id"]
        share_with_campaign(client, h_gm, "npc", npc_a, a)
        share(client, h_gm, wid, "npc", npc_me, user_id=uid_p)
        mine = client.post(f"/api/anchors/character/{char}/npc", json={"name": "My Sister"}, headers=h_p)
        assert mine.status_code == 201, mine.text

        def seen():
            return sorted(n["name"] for n in client.get(f"/api/gm/campaigns/npcs/campaign/{b}", headers=h_p).json())

        known = seen()
        assert known == ["Captain Vey", "My Sister", "Old Mira"]
        assert client.put(f"/api/gm/campaigns/{a}", json={"status": "ended"}, headers=h_gm).status_code == 200
        new = _move(client, h_gm, char, b).json()["new_character_id"]
        assert seen() == known
        assert new in _ids(client, h_p, b) and char in _ids(client, h_p, a)
        assert [n["name"] for n in client.get(f"/api/anchors/character/{new}/npc", headers=h_p).json()] == ["My Sister"]
        with _SessionLocal() as db:
            assert db.get(Character, new).campaign_id == b and db.get(Character, char).campaign_id == a
