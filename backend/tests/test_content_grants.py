"""Grants: the GM shares world content piece by piece and section by section, with a campaign or one player
(docs/systems/worlds-and-visibility.md, World vs campaign T2). NPCs are the first revealable type.

Leak tests (a hidden NPC never named through another surface) live in test_security_leaks.py; the guard at the bottom
fails when a type is registered without one.
"""
import ast
import pathlib

from gm.worlds.visibility import REVEALABLE_TYPES
from tests.conftest import (
    ALL_NPC_SECTIONS, invite_player, make_campaign_in_world, make_user, make_world, share, share_with_campaign,
)

NPCS = "/api/gm/campaigns/npcs"


def _npc(client, h, wid, name="Elara", **fields):
    body = {"world_id": wid, "name": name, "race": "Elf", "occupation": "Spy", "summary": "Knows things",
            "appearance": "Tall", "backstory": "Born in exile", "voice": "Whispers", "gm_notes": "Double agent",
            **fields}
    resp = client.post(NPCS, json=body, headers=h)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def _names(client, h, cid):
    resp = client.get(f"{NPCS}/campaign/{cid}", headers=h)
    assert resp.status_code == 200, resp.text
    return [n["name"] for n in resp.json()]


def _detail(client, h, npc_id):
    return client.get(f"{NPCS}/{npc_id}", headers=h)


def _world_two_campaigns(client):
    """GM's world with campaigns A (player a) and B (player b). Returns (h_gm, wid, ca, cb, (h_a, uid_a), (h_b, uid_b))."""
    h_gm, _ = make_user(client, 1)
    h_a, uid_a = make_user(client, 2)
    h_b, uid_b = make_user(client, 3)
    wid = make_world(client, h_gm)
    ca = make_campaign_in_world(client, h_gm, wid, name="A")
    cb = make_campaign_in_world(client, h_gm, wid, name="B")
    invite_player(client, h_gm, ca, uid_a)
    invite_player(client, h_gm, cb, uid_b)
    return h_gm, wid, ca, cb, (h_a, uid_a), (h_b, uid_b)


class TestWhoSeesAPiece:
    def test_nothing_is_shared_by_default(self, client):
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        assert _names(client, h_a, ca) == []
        assert _detail(client, h_a, npc).status_code == 403
        assert _names(client, h_gm, ca) == ["Elara"]

    def test_campaign_grant_reaches_its_players(self, client):
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca)
        assert _names(client, h_a, ca) == ["Elara"]
        assert _detail(client, h_a, npc).status_code == 200

    def test_player_in_campaign_b_cannot_see_campaign_a_grant(self, client):
        h_gm, wid, ca, cb, _, (h_b, _) = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca)
        assert _names(client, h_b, cb) == []
        assert _detail(client, h_b, npc).status_code == 403

    def test_player_grant_reaches_only_that_player(self, client):
        h_gm, wid, ca, cb, (h_a, uid_a), (h_b, _) = _world_two_campaigns(client)
        h_a2, uid_a2 = make_user(client, 4)
        invite_player(client, h_gm, ca, uid_a2)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, user_id=uid_a)
        assert _names(client, h_a, ca) == ["Elara"]
        assert _names(client, h_a2, ca) == []
        assert _names(client, h_b, cb) == []

    def test_revoking_the_campaign_grant_keeps_the_player_grant(self, client):
        h_gm, wid, ca, _, (h_a, uid_a), _ = _world_two_campaigns(client)
        h_a2, uid_a2 = make_user(client, 4)
        invite_player(client, h_gm, ca, uid_a2)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca)
        share(client, h_gm, wid, "npc", npc, user_id=uid_a)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, piece=False, sections=[])  # revoke
        assert _names(client, h_a, ca) == ["Elara"]
        assert _names(client, h_a2, ca) == []

    def test_an_ended_campaigns_grants_still_apply(self, client):
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca)
        assert client.put(f"/api/gm/campaigns/{ca}", json={"status": "ended"}, headers=h_gm).status_code == 200
        assert _names(client, h_a, ca) == ["Elara"]
        assert _detail(client, h_a, npc).json()["revealed_sections"] == ALL_NPC_SECTIONS

    def test_a_removed_player_loses_the_campaign_grant(self, client):
        h_gm, wid, ca, _, (h_a, uid_a), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca)
        assert client.delete(f"/api/gm/campaigns/{ca}/players/{uid_a}", headers=h_gm).status_code == 204
        assert _detail(client, h_a, npc).status_code == 403


class TestGmMarks:
    """What the GM is told about sharing, so Player View can cut a page as a player gets it (Robert, 2026-12-28: an
    unshared backstory showed in the preview)."""

    def test_the_gm_is_told_which_sections_are_shared_and_a_player_is_not(self, client):
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        assert _detail(client, h_gm, npc).json()["shared_sections"] == []
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=["identity"])
        listed = client.get(f"{NPCS}/campaign/{ca}", headers=h_gm).json()[0]
        for body in (_detail(client, h_gm, npc).json(), listed):
            assert body["is_shared"] is True and body["shared_sections"] == ["identity"]
            assert body["section_fields"]["backstory"] == ["description", "backstory"]
            assert body["backstory"] == "Born in exile"  # the GM still gets everything
        theirs = _detail(client, h_a, npc).json()
        assert theirs["shared_sections"] is None and theirs["section_fields"] is None

    def test_locations_their_npc_cards_and_organizations_too(self, client):
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        base = f"/api/gm/campaigns/{ca}"
        loc = client.post(f"{base}/locations", json={"name": "Harbour"}, headers=h_gm).json()["id"]
        org = client.post(f"{base}/organizations", json={"name": "Guild"}, headers=h_gm).json()["id"]
        client.post(f"{base}/locations/{loc}/npcs", json={"npc_id": npc, "description": "Runs it"}, headers=h_gm)
        share(client, h_gm, wid, "location", loc, campaign_id=ca, sections=["lore"])
        share(client, h_gm, wid, "organization", org, campaign_id=ca, sections=["beliefs"])
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=["identity"])
        for url, sections in ((f"locations/{loc}", ["lore"]), (f"organizations/{org}", ["beliefs"])):
            one = client.get(f"{base}/{url}", headers=h_gm).json()
            row = client.get(f"{base}/{url.split('/')[0]}", headers=h_gm).json()[0]
            for body in (one, row):
                assert body["shared_sections"] == sections and body["section_fields"], url
            assert client.get(f"{base}/{url}", headers=h_a).json()["shared_sections"] is None
        card = client.get(f"{base}/locations/{loc}/npcs", headers=h_gm).json()[0]
        assert card["shared_sections"] == ["identity"] and "backstory" not in card["section_fields"]
        assert client.get(f"{base}/locations/{loc}/npcs", headers=h_a).json()[0]["shared_sections"] is None


class TestSections:
    def test_piece_without_sections_shows_only_the_name(self, client):
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=[])
        body = _detail(client, h_a, npc).json()
        assert body["name"] == "Elara"
        assert body["revealed_sections"] == []
        for field in ("race", "occupation", "summary", "appearance", "backstory", "voice", "gm_notes"):
            assert body[field] is None, field

    def test_section_hidden_while_the_piece_is_visible(self, client):
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=["identity"])
        for body in (_detail(client, h_a, npc).json(), client.get(f"{NPCS}/campaign/{ca}", headers=h_a).json()[0]):
            assert body["revealed_sections"] == ["identity"]
            assert body["race"] == "Elf" and body["summary"] == "Knows things"
            assert body["backstory"] is None and body["appearance"] is None and body["voice"] is None
            assert body["gm_notes"] is None
            assert body["is_shared"] is None  # a GM-only marker

    def test_a_section_grant_without_the_piece_shows_nothing(self, client):
        h_gm, wid, ca, _, (h_a, uid_a), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, user_id=uid_a, piece=False, sections=["backstory"])
        assert _detail(client, h_a, npc).status_code == 403

    def test_done_criterion_identity_to_the_campaign_backstory_to_one_player(self, client):
        """T2's 'done': identity revealed to campaign A, the backstory only to one of its players."""
        h_gm, wid, ca, _, (h_a, uid_a), _ = _world_two_campaigns(client)
        h_a2, uid_a2 = make_user(client, 4)
        invite_player(client, h_gm, ca, uid_a2)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=["identity"])
        share(client, h_gm, wid, "npc", npc, user_id=uid_a, piece=False, sections=["backstory"])

        a = _detail(client, h_a, npc).json()
        assert a["revealed_sections"] == ["identity", "backstory"]
        assert a["backstory"] == "Born in exile"
        a2 = _detail(client, h_a2, npc).json()
        assert a2["revealed_sections"] == ["identity"]
        assert a2["backstory"] is None

        # End the campaign: both still see what they saw.
        client.put(f"/api/gm/campaigns/{ca}", json={"status": "ended"}, headers=h_gm)
        assert _detail(client, h_a, npc).json()["backstory"] == "Born in exile"
        assert _detail(client, h_a2, npc).json()["revealed_sections"] == ["identity"]

    def test_gm_sees_everything_and_the_shared_marker(self, client):
        h_gm, wid, ca, _, _, _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        body = _detail(client, h_gm, npc).json()
        assert body["revealed_sections"] == ALL_NPC_SECTIONS
        assert body["gm_notes"] == "Double agent"
        assert body["is_shared"] is False
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=[])
        assert _detail(client, h_gm, npc).json()["is_shared"] is True


class TestGrantApi:
    def test_get_lists_grantees_with_their_sections(self, client):
        h_gm, wid, ca, _, (_, uid_a), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=["identity"])
        share(client, h_gm, wid, "npc", npc, user_id=uid_a, piece=False, sections=["stats", "backstory"])
        body = client.get(f"/api/gm/worlds/{wid}/grants/npc/{npc}", headers=h_gm).json()
        assert [s["key"] for s in body["sections"]] == ALL_NPC_SECTIONS
        assert body["grants"] == [
            {"grantee_type": "campaign", "grantee_id": ca, "name": "A", "campaign_status": "active",
             "piece": True, "sections": ["identity"], "can_edit": False},
            {"grantee_type": "user", "grantee_id": uid_a, "name": "user2", "campaign_status": None,
             "piece": False, "sections": ["backstory", "stats"], "can_edit": False},
        ]

    def test_setting_a_grantee_replaces_what_it_had(self, client):
        h_gm, wid, ca, _, _, _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca)
        body = share(client, h_gm, wid, "npc", npc, campaign_id=ca, sections=["appearance"])
        assert body["grants"][0]["sections"] == ["appearance"]
        body = share(client, h_gm, wid, "npc", npc, campaign_id=ca, piece=False, sections=[])
        assert body["grants"] == []

    def test_grantees_are_the_worlds_campaigns_and_players(self, client):
        h_gm, wid, ca, cb, (_, uid_a), (_, uid_b) = _world_two_campaigns(client)
        body = client.get(f"/api/gm/worlds/{wid}/grantees", headers=h_gm).json()
        assert [c["id"] for c in body["campaigns"]] == [ca, cb]
        assert body["campaigns"][0]["status"] == "active"
        assert sorted(p["id"] for p in body["players"]) == sorted([uid_a, uid_b])
        assert all(set(p) == {"id", "username"} for p in body["players"])  # never an email

    def test_players_cannot_read_or_write_grants(self, client):
        h_gm, wid, ca, _, (h_a, uid_a), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        assert client.get(f"/api/gm/worlds/{wid}/grants/npc/{npc}", headers=h_a).status_code == 403
        assert client.get(f"/api/gm/worlds/{wid}/grantees", headers=h_a).status_code == 403
        resp = client.put(f"/api/gm/worlds/{wid}/grants/npc/{npc}",
                          json={"grantee_type": "user", "grantee_id": uid_a, "piece": True}, headers=h_a)
        assert resp.status_code == 403

    def test_bad_grants_are_refused(self, client):
        h_gm, wid, ca, _, _, _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        url = f"/api/gm/worlds/{wid}/grants/npc/{npc}"
        assert client.put(url, json={"grantee_type": "campaign", "grantee_id": ca, "sections": ["gm_notes"]},
                          headers=h_gm).status_code == 422
        stranger_h, stranger = make_user(client, 9)
        other_world_campaign = make_campaign_in_world(client, stranger_h, make_world(client, stranger_h))
        assert client.put(url, json={"grantee_type": "campaign", "grantee_id": other_world_campaign, "piece": True},
                          headers=h_gm).status_code == 400
        assert client.put(url, json={"grantee_type": "user", "grantee_id": stranger, "piece": True},
                          headers=h_gm).status_code == 400
        assert client.get(f"/api/gm/worlds/{wid}/grants/spell/{npc}", headers=h_gm).status_code == 404

    def test_content_of_another_world_is_404(self, client):
        h_gm, wid, _, _, _, _ = _world_two_campaigns(client)
        other = make_world(client, h_gm, name="Other")
        npc = _npc(client, h_gm, other)
        assert client.get(f"/api/gm/worlds/{wid}/grants/npc/{npc}", headers=h_gm).status_code == 404

    def test_deleting_the_npc_deletes_its_grants(self, client):
        from gm.worlds.models import ContentGrant
        from tests.conftest import _SessionLocal
        h_gm, wid, ca, _, _, _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, campaign_id=ca)
        assert client.delete(f"{NPCS}/{npc}", headers=h_gm).status_code == 200
        with _SessionLocal() as db:
            assert db.query(ContentGrant).filter(ContentGrant.content_id == npc).count() == 0


class TestPlayerCreatedNpc:
    def _character(self, client, h, cid):
        resp = client.post("/api/characters", json={"name": "Vex", "race": "Elf", "char_class": "Rogue",
                                                    "campaign_id": cid}, headers=h)
        assert resp.status_code == 201, resp.text
        return resp.json()["id"]

    def test_the_creator_sees_it_and_the_campaign_only_when_the_character_was_shared(self, client):
        """T5: an NPC made from a sheet copies the character's sharing ONCE, at creation (gm/worlds/anchors.py)."""
        h_gm, wid, ca, _, (h_a, _), _ = _world_two_campaigns(client)
        h_a2, uid_a2 = make_user(client, 4)
        invite_player(client, h_gm, ca, uid_a2)
        char = self._character(client, h_a, ca)
        made = lambda name: client.post(f"/api/anchors/character/{char}/npc", json={"name": name},
                                        headers=h_a).json()["content_id"]
        private = made("Old Mentor")
        share_with_campaign(client, h_gm, "character", char, ca)
        public = made("Sister")
        assert _detail(client, h_a, private).json()["revealed_sections"] == ALL_NPC_SECTIONS
        assert _detail(client, h_a2, private).status_code == 403
        assert _detail(client, h_a2, public).status_code == 200


class TestCreateShared:
    def test_npc_created_shared_with_its_campaign(self, client):
        h_gm, wid, ca, cb, (h_a, _), (h_b, _) = _world_two_campaigns(client)
        resp = client.post(NPCS, json={"campaign_id": ca, "name": "Herald", "race": "Human",
                                       "share_with_campaign": True}, headers=h_gm)
        assert resp.status_code == 201, resp.text
        assert resp.json()["is_shared"] is True
        npc = resp.json()["id"]
        assert _detail(client, h_a, npc).json()["revealed_sections"] == ALL_NPC_SECTIONS
        assert _detail(client, h_b, npc).status_code == 403

    def test_share_with_campaign_needs_a_campaign(self, client):
        h_gm, wid, _, _, _, _ = _world_two_campaigns(client)
        resp = client.post(NPCS, json={"world_id": wid, "name": "X", "race": "Elf", "share_with_campaign": True},
                           headers=h_gm)
        assert resp.status_code == 422


class TestCanEditGrant:
    """Edit rights: per piece, per player (docs/tickets/player-legend-editing.md)."""

    def _put(self, client, h, wid, npc, **body):
        return client.put(f"/api/gm/worlds/{wid}/grants/npc/{npc}", json=body, headers=h)

    def test_a_player_piece_grant_carries_can_edit(self, client):
        h_gm, wid, ca, _, (_, uid_a), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        resp = self._put(client, h_gm, wid, npc, grantee_type="user", grantee_id=uid_a, piece=True,
                         sections=["identity"], can_edit=True)
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["editable"] is True
        assert [(g["grantee_id"], g["can_edit"]) for g in body["grants"]] == [(uid_a, True)]

    def test_resaving_without_can_edit_takes_it_away(self, client):
        h_gm, wid, _, _, (_, uid_a), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        share(client, h_gm, wid, "npc", npc, user_id=uid_a, can_edit=True)
        body = share(client, h_gm, wid, "npc", npc, user_id=uid_a, sections=["identity"])
        assert body["grants"][0]["can_edit"] is False

    def test_refused_on_a_campaign_a_section_only_grant_and_a_type_players_cannot_edit(self, client):
        h_gm, wid, ca, _, (_, uid_a), _ = _world_two_campaigns(client)
        npc = _npc(client, h_gm, wid)
        assert self._put(client, h_gm, wid, npc, grantee_type="campaign", grantee_id=ca, piece=True,
                         can_edit=True).status_code == 400
        assert self._put(client, h_gm, wid, npc, grantee_type="user", grantee_id=uid_a, piece=False,
                         sections=["identity"], can_edit=True).status_code == 400
        era_cal = client.post(f"/api/gm/worlds/{wid}/calendar", json={"name": "Cal"}, headers=h_gm)
        assert era_cal.status_code in (200, 201), era_cal.text
        era = client.post(f"/api/gm/worlds/{wid}/calendar/eras",
                          json={"name": "Age", "abbreviation": "AG", "direction": "ascending"}, headers=h_gm).json()["id"]
        resp = client.put(f"/api/gm/worlds/{wid}/grants/era/{era}", headers=h_gm,
                          json={"grantee_type": "user", "grantee_id": uid_a, "piece": True, "can_edit": True})
        assert resp.status_code == 400
        assert client.get(f"/api/gm/worlds/{wid}/grants/era/{era}", headers=h_gm).json()["editable"] is False


class TestRegistryGuard:
    def test_every_revealable_type_has_a_leak_test(self):
        """Adding a type to REVEALABLE_TYPES needs a `TestLeak<Type>` class in test_security_leaks.py."""
        source = (pathlib.Path(__file__).parent / "test_security_leaks.py").read_text(encoding="utf-8")
        classes = {n.name for n in ast.walk(ast.parse(source)) if isinstance(n, ast.ClassDef)}
        for content_type in REVEALABLE_TYPES:
            expected = "TestLeak" + "".join(part.capitalize() for part in content_type.split("_"))
            assert expected in classes, f"{content_type} is revealable but has no {expected} in test_security_leaks.py"

    def test_no_field_is_in_two_sections_and_gm_notes_is_in_none(self):
        for content_type, spec in REVEALABLE_TYPES.items():
            seen = {}
            for key, (_, fields) in spec.sections.items():
                for field in fields:
                    assert field not in seen, f"{content_type}.{field} in {seen[field]} and {key}"
                    assert field != "gm_notes"
                    assert hasattr(spec.model, field), f"{content_type}.{field} is not a column"
                    seen[field] = key

    def test_every_player_editable_type_resolves_its_fields(self):
        """Edit rights are derived from the registry: every field it names must be a real column, a piece field must
        not also be a section field, and gm_notes is never editable."""
        editable = [t for t, spec in REVEALABLE_TYPES.items() if spec.player_editable]
        assert set(editable) == {"npc", "location", "timeline_event", "organization"}
        for content_type in editable:
            spec = REVEALABLE_TYPES[content_type]
            section_fields = {f for _, fields in spec.sections.values() for f in fields}
            for f in (*spec.player_piece_fields, *spec.player_never_edits, *spec.references, *spec.file_fields):
                assert hasattr(spec.model, f), f"{content_type}.{f} is not a column"
            assert not set(spec.player_piece_fields) & section_fields
            assert "gm_notes" not in spec.player_piece_fields
            for ref_type in spec.references.values():
                assert ref_type in REVEALABLE_TYPES
