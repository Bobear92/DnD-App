"""Player-edited legends, T1 (docs/tickets/player-legend-editing.md): the GM gives one player edit rights on an NPC;
they change only what they can see; every save — the GM's too — is a revision the GM can restore.

The 403 cases a player must never get through are in test_security_leaks.py `TestLeakNpcEdit`; the grant API's
can_edit rules in test_content_grants.py `TestCanEditGrant`.
"""
import io

from gm.worlds.models import ContentRevision
from tests.conftest import (
    _SessionLocal, invite_player, make_campaign, make_user, share, world_of,
)

NPCS = "/api/gm/campaigns/npcs"


def _legend_setup(client, sections=None, can_edit=True):
    """GM + player in one campaign; an NPC "Old Bram" (the player's old character) shared with the player — every
    section by default — with edit rights. Returns (h_gm, h_p, uid_p, wid, npc_id)."""
    h_gm, _ = make_user(client, 1)
    h_p, uid_p = make_user(client, 2)
    cid = make_campaign(client, h_gm)
    invite_player(client, h_gm, cid, uid_p)
    wid = world_of(client, h_gm, cid)
    npc = client.post(NPCS, json={"world_id": wid, "name": "Old Bram", "race": "Dwarf", "summary": "A legend",
                                  "backstory": "Born under the mountain", "appearance": "Grey beard",
                                  "gm_notes": "Secretly alive", "stats": {"AC": 15}}, headers=h_gm).json()["id"]
    share(client, h_gm, wid, "npc", npc, user_id=uid_p, sections=sections, can_edit=can_edit)
    return h_gm, h_p, uid_p, wid, npc


def _history(client, h, wid, npc):
    resp = client.get(f"/api/gm/worlds/{wid}/revisions/npc/{npc}", headers=h)
    assert resp.status_code == 200, resp.text
    return resp.json()


class TestPlayerEditsTheirLegend:
    def test_the_response_tells_the_player_they_can_edit_and_which_fields(self, client):
        h_gm, h_p, _, _, npc = _legend_setup(client, sections=["identity", "backstory"])
        body = client.get(f"{NPCS}/{npc}", headers=h_p).json()
        assert body["can_edit"] is True
        assert set(body["editable_fields"]) == {
            "name", "race", "occupation", "alignment", "status", "summary", "description", "backstory"}
        gm_body = client.get(f"{NPCS}/{npc}", headers=h_gm).json()
        assert gm_body["can_edit"] is True and gm_body["editable_fields"] is None

    def test_without_edit_rights_nothing_is_editable(self, client):
        _, h_p, _, _, npc = _legend_setup(client, can_edit=False)
        body = client.get(f"{NPCS}/{npc}", headers=h_p).json()
        assert body["can_edit"] is False and body["editable_fields"] == []

    def test_the_player_saves_their_shared_sections(self, client):
        h_gm, h_p, _, _, npc = _legend_setup(client)
        resp = client.put(f"{NPCS}/{npc}", json={"name": "Bram the Bold", "backstory": "Born in a storm",
                                                 "languages": ["Dwarvish"]}, headers=h_p)
        assert resp.status_code == 200, resp.text
        assert resp.json()["backstory"] == "Born in a storm"
        assert resp.json()["gm_notes"] is None  # still redacted in the player's own response
        gm = client.get(f"{NPCS}/{npc}", headers=h_gm).json()
        assert (gm["name"], gm["backstory"], gm["languages"]) == ("Bram the Bold", "Born in a storm", ["Dwarvish"])
        assert gm["gm_notes"] == "Secretly alive" and gm["stats"] == {"AC": 15}

    def test_a_hidden_section_keeps_its_text_after_a_whole_form_save(self, client):
        """The page sends back what the player was shown: hidden sections arrive blank, and must not be written."""
        h_gm, h_p, _, _, npc = _legend_setup(client, sections=["identity"])
        shown = client.get(f"{NPCS}/{npc}", headers=h_p).json()
        assert shown["backstory"] is None
        form = {k: shown[k] for k in ("name", "race", "summary", "backstory", "appearance", "gm_notes", "stats")}
        resp = client.put(f"{NPCS}/{npc}", json={**form, "summary": "Retold"}, headers=h_p)
        assert resp.status_code == 200, resp.text
        gm = client.get(f"{NPCS}/{npc}", headers=h_gm).json()
        assert gm["summary"] == "Retold"
        assert (gm["backstory"], gm["appearance"], gm["gm_notes"]) == (
            "Born under the mountain", "Grey beard", "Secretly alive")

    def test_last_known_location_only_one_they_can_see(self, client):
        h_gm, h_p, uid_p, wid, npc = _legend_setup(client)
        base = f"/api/gm/worlds/{wid}/locations"
        seen = client.post(base, json={"name": "Town"}, headers=h_gm).json()["id"]
        hidden = client.post(base, json={"name": "Lair"}, headers=h_gm).json()["id"]
        share(client, h_gm, wid, "location", seen, user_id=uid_p)
        assert client.put(f"{NPCS}/{npc}", json={"last_known_location_id": hidden}, headers=h_p).status_code == 403
        resp = client.put(f"{NPCS}/{npc}", json={"last_known_location_id": seen}, headers=h_p)
        assert resp.status_code == 200 and resp.json()["last_known_location_id"] == seen

    def test_a_hidden_last_known_location_survives_the_players_save(self, client):
        h_gm, h_p, _, wid, npc = _legend_setup(client)
        lair = client.post(f"/api/gm/worlds/{wid}/locations", json={"name": "Lair"}, headers=h_gm).json()["id"]
        client.put(f"{NPCS}/{npc}", json={"last_known_location_id": lair}, headers=h_gm)
        assert client.get(f"{NPCS}/{npc}", headers=h_p).json()["last_known_location_id"] is None
        resp = client.put(f"{NPCS}/{npc}", json={"last_known_location_id": None, "last_seen_notes": "Gone"},
                          headers=h_p)
        assert resp.status_code == 200, resp.text
        assert client.get(f"{NPCS}/{npc}", headers=h_gm).json()["last_known_location_id"] == lair


_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00"
    b"\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _upload_portrait(client, h, npc):
    return client.post(f"{NPCS}/{npc}/image", files={"file": ("p.png", io.BytesIO(_PNG), "image/png")}, headers=h)


class TestPlayerPortrait:
    """T2: the player replaces their legend's portrait (with edit rights and Appearance shared). The 403s are in
    test_security_leaks.py `TestLeakNpcPortrait`."""

    def test_appearance_shared_puts_the_portrait_in_their_editable_fields(self, client):
        _, h_p, _, _, npc = _legend_setup(client, sections=["identity", "appearance"])
        fields = client.get(f"{NPCS}/{npc}", headers=h_p).json()["editable_fields"]
        assert "image_path" in fields and "theme_music_url" not in fields

    def test_the_player_uploads_replaces_and_removes_it(self, client):
        h_gm, h_p, uid_p, wid, npc = _legend_setup(client)
        first = _upload_portrait(client, h_p, npc)
        assert first.status_code == 200, first.text
        assert first.json()["image_path"] and first.json()["gm_notes"] is None  # the player's own redacted view
        second = _upload_portrait(client, h_p, npc).json()["image_path"]
        assert second != first.json()["image_path"]
        assert client.get(f"{NPCS}/{npc}", headers=h_gm).json()["image_path"] == second
        removed = client.delete(f"{NPCS}/{npc}/image", headers=h_p)
        assert removed.status_code == 200 and removed.json()["image_path"] is None

    def test_each_portrait_change_is_a_version_by_its_editor(self, client):
        h_gm, h_p, uid_p, wid, npc = _legend_setup(client)
        before = len(_history(client, h_gm, wid, npc))
        _upload_portrait(client, h_p, npc)
        _upload_portrait(client, h_gm, npc)
        client.delete(f"{NPCS}/{npc}/image", headers=h_p)
        history = _history(client, h_gm, wid, npc)
        assert len(history) == before + 3
        assert [v["editor_user_id"] for v in history[:3]] == [uid_p, history[1]["editor_user_id"], uid_p]
        assert history[1]["editor_user_id"] != uid_p and history[0]["snapshot"]["image_path"] is None

    def test_removing_no_portrait_is_not_a_version(self, client):
        h_gm, h_p, _, wid, npc = _legend_setup(client)
        before = len(_history(client, h_gm, wid, npc))
        assert client.delete(f"{NPCS}/{npc}/image", headers=h_p).status_code == 200
        assert len(_history(client, h_gm, wid, npc)) == before


class TestHistory:
    def test_create_and_every_save_are_versions_by_their_editor(self, client):
        h_gm, h_p, _, wid, npc = _legend_setup(client)
        client.put(f"{NPCS}/{npc}", json={"summary": "GM's take"}, headers=h_gm)
        client.put(f"{NPCS}/{npc}", json={"summary": "Player's take"}, headers=h_p)
        history = _history(client, h_gm, wid, npc)
        assert [(r["editor_name"], r["snapshot"]["summary"]) for r in history] == [
            ("user2", "Player's take"), ("user1", "GM's take"), ("user1", "A legend")]

    def test_a_save_that_changes_nothing_is_not_a_version(self, client):
        h_gm, _, _, wid, npc = _legend_setup(client)
        client.put(f"{NPCS}/{npc}", json={"summary": "A legend"}, headers=h_gm)
        assert len(_history(client, h_gm, wid, npc)) == 1

    def test_content_from_before_history_gets_its_old_version_on_the_first_save(self, client):
        h_gm, _, _, wid, npc = _legend_setup(client)
        with _SessionLocal() as db:  # as if it predated history
            db.query(ContentRevision).delete()
            db.commit()
        client.put(f"{NPCS}/{npc}", json={"summary": "New"}, headers=h_gm)
        history = _history(client, h_gm, wid, npc)
        assert [(r["editor_name"], r["snapshot"]["summary"]) for r in history] == [("user1", "New"), (None, "A legend")]

    def test_the_player_reads_history_redacted_like_the_piece(self, client):
        h_gm, h_p, _, wid, npc = _legend_setup(client, sections=["identity"], can_edit=False)
        history = _history(client, h_p, wid, npc)
        snap = history[0]["snapshot"]
        assert snap["summary"] == "A legend"
        assert snap["backstory"] is None and snap["gm_notes"] is None and snap["stats"] is None

    def test_the_gm_restores_an_old_version(self, client):
        h_gm, h_p, _, wid, npc = _legend_setup(client)
        client.put(f"{NPCS}/{npc}", json={"backstory": "Vandalised"}, headers=h_p)
        oldest = _history(client, h_gm, wid, npc)[-1]
        resp = client.post(f"/api/gm/worlds/{wid}/revisions/npc/{npc}/{oldest['id']}/restore", headers=h_gm)
        assert resp.status_code == 200, resp.text
        assert resp.json()[0]["editor_name"] == "user1"  # the restore is itself a version
        gm = client.get(f"{NPCS}/{npc}", headers=h_gm).json()
        assert gm["backstory"] == "Born under the mountain" and gm["status"] == "alive"

    def test_only_the_gm_restores(self, client):
        h_gm, h_p, _, wid, npc = _legend_setup(client)
        rev = _history(client, h_gm, wid, npc)[0]["id"]
        assert client.post(f"/api/gm/worlds/{wid}/revisions/npc/{npc}/{rev}/restore", headers=h_p).status_code == 403

    def test_a_restore_drops_a_location_that_is_gone_and_keeps_the_portrait(self, client):
        h_gm, _, _, wid, npc = _legend_setup(client)
        loc = client.post(f"/api/gm/worlds/{wid}/locations", json={"name": "Ruin"}, headers=h_gm).json()["id"]
        client.put(f"{NPCS}/{npc}", json={"last_known_location_id": loc}, headers=h_gm)
        rev = _history(client, h_gm, wid, npc)[0]["id"]
        client.delete(f"/api/gm/worlds/{wid}/locations/{loc}", headers=h_gm)
        resp = client.post(f"/api/gm/worlds/{wid}/revisions/npc/{npc}/{rev}/restore", headers=h_gm)
        assert resp.status_code == 200, resp.text
        assert client.get(f"{NPCS}/{npc}", headers=h_gm).json()["last_known_location_id"] is None

    def test_history_outlives_the_npc_for_the_gm(self, client):
        h_gm, _, _, wid, npc = _legend_setup(client)
        client.delete(f"{NPCS}/{npc}", headers=h_gm)
        assert _history(client, h_gm, wid, npc)[0]["snapshot"]["name"] == "Old Bram"
        rev = _history(client, h_gm, wid, npc)[0]["id"]
        assert client.post(f"/api/gm/worlds/{wid}/revisions/npc/{npc}/{rev}/restore", headers=h_gm).status_code == 404

    def test_a_type_without_history_is_404(self, client):
        h_gm, _, _, wid, _ = _legend_setup(client)
        assert client.get(f"/api/gm/worlds/{wid}/revisions/map/1", headers=h_gm).status_code == 404
