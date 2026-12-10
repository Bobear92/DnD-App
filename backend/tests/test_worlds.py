"""Worlds: a GM's world holds many campaigns and owns the shared content (docs/tickets/world-vs-campaign.md T1).

Covers the worlds CRUD and its auth, creating campaigns inside a world, and the point of the restructure: two
campaigns in one world share the same NPCs, locations, calendar and timeline.
"""
from tests.conftest import (
    invite_player, make_campaign, make_campaign_in_world, make_user, make_world, share_npc_with_campaign, world_of,
)

WORLDS = "/api/gm/worlds"


def _npc(client, headers, campaign_id, name="Elara", visible=True):
    resp = client.post("/api/gm/campaigns/npcs", json={
        "campaign_id": campaign_id, "name": name, "race": "Elf",
    }, headers=headers)
    assert resp.status_code == 201, resp.text
    if visible:
        share_npc_with_campaign(client, headers, resp.json()["id"], campaign_id)
    return resp.json()


def _npc_names(client, headers, campaign_id):
    resp = client.get(f"/api/gm/campaigns/npcs/campaign/{campaign_id}", headers=headers)
    assert resp.status_code == 200, resp.text
    return sorted(n["name"] for n in resp.json())


# ── Worlds CRUD ───────────────────────────────────────────────────────────────

class TestWorldCRUD:
    def test_any_user_can_create_a_world(self, client):
        h, uid = make_user(client, 1)
        resp = client.post(WORLDS, json={"name": "Yaara", "description": "A whole planet"}, headers=h)
        assert resp.status_code == 201
        data = resp.json()
        assert data["name"] == "Yaara"
        assert data["created_by"] == uid
        assert data["campaigns"] == []

    def test_create_requires_a_name(self, client):
        h, _ = make_user(client, 1)
        assert client.post(WORLDS, json={"name": ""}, headers=h).status_code == 422

    def test_create_requires_auth(self, client):
        assert client.post(WORLDS, json={"name": "Yaara"}).status_code in (401, 403)

    def test_gm_can_rename_world(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        resp = client.put(f"{WORLDS}/{wid}", json={"name": "Yaara Prime"}, headers=h)
        assert resp.status_code == 200
        assert resp.json()["name"] == "Yaara Prime"

    def test_player_cannot_update_world(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        wid = make_world(client, h_gm)
        cid = make_campaign_in_world(client, h_gm, wid)
        invite_player(client, h_gm, cid, uid_p)
        assert client.put(f"{WORLDS}/{wid}", json={"name": "Mine"}, headers=h_p).status_code == 403

    def test_outsider_cannot_read_world(self, client):
        h_gm, _ = make_user(client, 1)
        h_out, _ = make_user(client, 2)
        wid = make_world(client, h_gm)
        assert client.get(f"{WORLDS}/{wid}", headers=h_out).status_code == 403

    def test_missing_world_is_404(self, client):
        h, _ = make_user(client, 1)
        assert client.get(f"{WORLDS}/9999", headers=h).status_code == 404

    def test_gm_can_delete_an_empty_world(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        assert client.delete(f"{WORLDS}/{wid}", params={"confirm_name": "Yaara"}, headers=h).status_code == 204
        assert client.get(f"{WORLDS}/{wid}", headers=h).status_code == 404

    def test_world_with_campaigns_cannot_be_deleted(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        make_campaign_in_world(client, h, wid)
        assert client.delete(f"{WORLDS}/{wid}", params={"confirm_name": "Yaara"}, headers=h).status_code == 400

    def test_player_cannot_delete_world(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        wid = make_world(client, h_gm)
        cid = make_campaign_in_world(client, h_gm, wid)
        invite_player(client, h_gm, cid, uid_p)
        assert client.delete(f"{WORLDS}/{wid}", params={"confirm_name": "Yaara"}, headers=h_p).status_code == 403


# ── Campaigns inside worlds ───────────────────────────────────────────────────

class TestCampaignsInWorlds:
    def test_campaign_without_world_starts_a_new_world(self, client):
        h, uid = make_user(client, 1)
        cid = make_campaign(client, h, name="Lost Mines")
        camp = client.get(f"/api/gm/campaigns/{cid}", headers=h).json()
        assert camp["world_name"] == "Lost Mines"
        world = client.get(f"{WORLDS}/{camp['world_id']}", headers=h).json()
        assert world["created_by"] == uid
        assert [c["id"] for c in world["campaigns"]] == [cid]

    def test_gm_can_add_campaigns_to_their_world(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        c1 = make_campaign_in_world(client, h, wid, name="North")
        c2 = make_campaign_in_world(client, h, wid, name="South")
        world = client.get(f"{WORLDS}/{wid}", headers=h).json()
        assert [c["id"] for c in world["campaigns"]] == [c1, c2]
        assert world_of(client, h, c1) == world_of(client, h, c2) == wid

    def test_cannot_create_a_campaign_in_someone_elses_world(self, client):
        h_gm, _ = make_user(client, 1)
        h_other, _ = make_user(client, 2)
        wid = make_world(client, h_gm)
        resp = client.post("/api/gm/campaigns", json={"name": "Squat", "world_id": wid}, headers=h_other)
        assert resp.status_code == 403

    def test_campaign_in_missing_world_is_404(self, client):
        h, _ = make_user(client, 1)
        resp = client.post("/api/gm/campaigns", json={"name": "X", "world_id": 9999}, headers=h)
        assert resp.status_code == 404

    def test_world_survives_its_campaign_being_deleted(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        cid = make_campaign_in_world(client, h, wid)
        _npc(client, h, cid, "Keeper")
        assert client.delete(f"/api/gm/campaigns/{cid}", params={"confirm_name": "Second Campaign"}, headers=h).status_code == 204
        c2 = make_campaign_in_world(client, h, wid, name="Next")
        assert _npc_names(client, h, c2) == ["Keeper"]


# ── Listing worlds ────────────────────────────────────────────────────────────

class TestListWorlds:
    def test_gm_sees_their_worlds_with_every_campaign(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        make_campaign_in_world(client, h, wid, name="A")
        make_campaign_in_world(client, h, wid, name="B")
        worlds = client.get(WORLDS, headers=h).json()
        assert [w["id"] for w in worlds] == [wid]
        assert [c["name"] for c in worlds[0]["campaigns"]] == ["A", "B"]

    def test_player_sees_only_their_own_campaigns_in_a_world(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        wid = make_world(client, h_gm)
        mine = make_campaign_in_world(client, h_gm, wid, name="Mine")
        make_campaign_in_world(client, h_gm, wid, name="Not mine")
        invite_player(client, h_gm, mine, uid_p)
        worlds = client.get(WORLDS, headers=h_p).json()
        assert [w["id"] for w in worlds] == [wid]
        assert [c["name"] for c in worlds[0]["campaigns"]] == ["Mine"]

    def test_outsider_sees_no_worlds(self, client):
        h_gm, _ = make_user(client, 1)
        h_out, _ = make_user(client, 2)
        make_world(client, h_gm)
        assert client.get(WORLDS, headers=h_out).json() == []

    def test_list_round_trips_campaign_world_fields(self, client):
        """The campaign items inside a world carry world_id/world_name (TestXxxListFieldRoundTrip)."""
        h, _ = make_user(client, 1)
        wid = make_world(client, h, name="Yaara")
        make_campaign_in_world(client, h, wid, name="North")
        item = client.get(WORLDS, headers=h).json()[0]["campaigns"][0]
        assert item["world_id"] == wid
        assert item["world_name"] == "Yaara"


class TestCampaignListWorldFieldRoundTrip:
    """world_id / world_name must survive the campaign LIST schema, not only the detail."""

    def test_campaign_list_carries_world(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h, name="Yaara")
        cid = make_campaign_in_world(client, h, wid)
        row = next(c for c in client.get("/api/gm/campaigns", headers=h).json() if c["id"] == cid)
        assert row["world_id"] == wid
        assert row["world_name"] == "Yaara"


# ── Shared content: the point of the restructure ──────────────────────────────

class TestSharedWorldContent:
    def test_two_campaigns_share_npcs(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        c1 = make_campaign_in_world(client, h, wid, name="North")
        c2 = make_campaign_in_world(client, h, wid, name="South")
        npc = _npc(client, h, c1, "Elara")
        assert npc["world_id"] == wid
        assert _npc_names(client, h, c2) == ["Elara"]

    def test_players_of_different_campaigns_see_the_same_npc_once_shared_with_both(self, client):
        h_gm, _ = make_user(client, 1)
        h_a, uid_a = make_user(client, 2)
        h_b, uid_b = make_user(client, 3)
        wid = make_world(client, h_gm)
        c1 = make_campaign_in_world(client, h_gm, wid, name="North")
        c2 = make_campaign_in_world(client, h_gm, wid, name="South")
        invite_player(client, h_gm, c1, uid_a)
        invite_player(client, h_gm, c2, uid_b)
        npc = _npc(client, h_gm, c1, "Elara", visible=True)
        _npc(client, h_gm, c1, "Hidden", visible=False)
        assert _npc_names(client, h_a, c1) == ["Elara"]
        # Shared with North only (T2 grants): South's player does not see it until it is shared with South too.
        assert _npc_names(client, h_b, c2) == []
        share_npc_with_campaign(client, h_gm, npc["id"], c2)
        assert _npc_names(client, h_b, c2) == ["Elara"]
        assert client.get(f"/api/gm/campaigns/npcs/{npc['id']}", headers=h_b).status_code == 200

    def test_other_worlds_content_is_not_shared(self, client):
        h, _ = make_user(client, 1)
        c1 = make_campaign(client, h, name="World One")
        c2 = make_campaign(client, h, name="World Two")
        _npc(client, h, c1, "Elara")
        assert _npc_names(client, h, c2) == []

    def test_player_of_another_world_cannot_read_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        c1 = make_campaign(client, h_gm, name="World One")
        c2 = make_campaign(client, h_gm, name="World Two")
        invite_player(client, h_gm, c2, uid_p)
        npc = _npc(client, h_gm, c1, "Elara", visible=True)
        assert client.get(f"/api/gm/campaigns/npcs/{npc['id']}", headers=h_p).status_code == 403

    def test_locations_are_shared(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        c1 = make_campaign_in_world(client, h, wid, name="North")
        c2 = make_campaign_in_world(client, h, wid, name="South")
        resp = client.post(f"/api/gm/campaigns/{c1}/locations", json={"name": "Port Vael"}, headers=h)
        assert resp.status_code == 201, resp.text
        loc_id = resp.json()["id"]
        names = [l["name"] for l in client.get(f"/api/gm/campaigns/{c2}/locations", headers=h).json()]
        assert names == ["Port Vael"]
        assert client.get(f"/api/gm/campaigns/{c2}/locations/{loc_id}", headers=h).status_code == 200

    def test_one_calendar_per_world(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        c1 = make_campaign_in_world(client, h, wid, name="North")
        c2 = make_campaign_in_world(client, h, wid, name="South")
        resp = client.post(f"/api/gm/campaigns/{c1}/calendar", json={"name": "Yaara Reckoning"}, headers=h)
        assert resp.status_code == 201, resp.text
        assert resp.json()["world_id"] == wid
        assert client.get(f"/api/gm/campaigns/{c2}/calendar", headers=h).json()["name"] == "Yaara Reckoning"
        again = client.post(f"/api/gm/campaigns/{c2}/calendar", json={"name": "Second"}, headers=h)
        assert again.status_code == 409

    def test_timeline_is_shared(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        c1 = make_campaign_in_world(client, h, wid, name="North")
        c2 = make_campaign_in_world(client, h, wid, name="South")
        resp = client.post(f"/api/gm/campaigns/{c1}/timeline", json={"title": "The Sundering"}, headers=h)
        assert resp.status_code == 201, resp.text
        titles = [e["title"] for e in client.get(f"/api/gm/campaigns/{c2}/timeline", headers=h).json()]
        assert titles == ["The Sundering"]

    def test_sessions_stay_per_campaign(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        c1 = make_campaign_in_world(client, h, wid, name="North")
        c2 = make_campaign_in_world(client, h, wid, name="South")
        resp = client.post(f"/api/gm/campaigns/{c1}/sessions", json={"title": "Session 1"}, headers=h)
        assert resp.status_code == 201, resp.text
        assert client.get(f"/api/gm/campaigns/{c2}/sessions", headers=h).json() == []

    def test_session_in_one_campaign_can_link_a_world_npc_made_in_another(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        c1 = make_campaign_in_world(client, h, wid, name="North")
        c2 = make_campaign_in_world(client, h, wid, name="South")
        npc = _npc(client, h, c1, "Elara")
        sid = client.post(f"/api/gm/campaigns/{c2}/sessions", json={"title": "S1"}, headers=h).json()["id"]
        resp = client.post(f"/api/gm/campaigns/{c2}/sessions/{sid}/npcs", json={"npc_id": npc["id"]}, headers=h)
        assert resp.status_code == 201, resp.text

    def test_npc_player_relationship_is_per_world(self, client):
        """A player in any campaign of the NPC's world can be related to it; an outsider cannot."""
        h_gm, _ = make_user(client, 1)
        _, uid_p = make_user(client, 2)
        _, uid_out = make_user(client, 3)
        wid = make_world(client, h_gm)
        c1 = make_campaign_in_world(client, h_gm, wid, name="North")
        c2 = make_campaign_in_world(client, h_gm, wid, name="South")
        invite_player(client, h_gm, c2, uid_p)
        npc = _npc(client, h_gm, c1, "Elara")
        url = f"/api/gm/campaigns/npcs/{npc['id']}/player-relationships"
        ok = client.post(url, json={"user_id": uid_p, "relationship_type": "friendly"}, headers=h_gm)
        assert ok.status_code == 201, ok.text
        bad = client.post(url, json={"user_id": uid_out, "relationship_type": "friendly"}, headers=h_gm)
        assert bad.status_code == 400


# ── Building a world before any campaign exists (T1b) ─────────────────────────

class TestWorldLevelAddresses:
    """World content is mounted under /api/gm/worlds/{world_id}/... as well as under a campaign (main.py
    WORLD_CONTENT_ROUTERS), so the GM can build a world with no campaigns yet."""

    def test_every_world_content_route_exists_under_both_prefixes(self):
        import main
        paths = {r.path for r in main.app.routes}
        for _router, segment in main.WORLD_CONTENT_ROUTERS:
            camp = {p.split(f"/{segment}", 1)[1] for p in paths
                    if p.startswith(f"/api/gm/campaigns/{{campaign_id}}/{segment}")}
            world = {p.split(f"/{segment}", 1)[1] for p in paths
                     if p.startswith(f"/api/gm/worlds/{{world_id}}/{segment}")}
            assert camp and camp == world, segment

    def test_gm_builds_a_world_with_no_campaigns(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        base = f"/api/gm/worlds/{wid}"
        assert client.post(f"{base}/locations", json={"name": "Port Vael"}, headers=h).status_code == 201
        assert client.post(f"{base}/calendar", json={"name": "Yaara Reckoning"}, headers=h).status_code == 201
        assert client.post(f"{base}/timeline", json={"title": "The Sundering"}, headers=h).status_code == 201
        npc = client.post("/api/gm/campaigns/npcs", json={"world_id": wid, "name": "Elara", "race": "Elf"}, headers=h)
        assert npc.status_code == 201, npc.text
        assert npc.json()["world_id"] == wid
        assert [l["name"] for l in client.get(f"{base}/locations", headers=h).json()] == ["Port Vael"]
        assert [n["name"] for n in client.get(f"/api/gm/campaigns/npcs/world/{wid}", headers=h).json()] == ["Elara"]

    def test_a_later_campaign_sees_what_was_built_first(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        client.post(f"/api/gm/worlds/{wid}/locations", json={"name": "Port Vael"}, headers=h)
        client.post(f"/api/gm/worlds/{wid}/timeline", json={"title": "The Sundering"}, headers=h)
        client.post("/api/gm/campaigns/npcs", json={"world_id": wid, "name": "Elara", "race": "Elf"}, headers=h)
        cid = make_campaign_in_world(client, h, wid)
        assert [l["name"] for l in client.get(f"/api/gm/campaigns/{cid}/locations", headers=h).json()] == ["Port Vael"]
        assert [e["title"] for e in client.get(f"/api/gm/campaigns/{cid}/timeline", headers=h).json()] == ["The Sundering"]
        assert _npc_names(client, h, cid) == ["Elara"]

    def test_world_address_enforces_the_same_roles(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        h_out, _ = make_user(client, 3)
        wid = make_world(client, h_gm)
        cid = make_campaign_in_world(client, h_gm, wid)
        invite_player(client, h_gm, cid, uid_p)
        base = f"/api/gm/worlds/{wid}/locations"
        assert client.get(base, headers=h_p).status_code == 200
        assert client.get(base, headers=h_out).status_code == 403
        assert client.post(base, json={"name": "Squat"}, headers=h_p).status_code == 403
        npc = {"world_id": wid, "name": "X", "race": "Elf"}
        assert client.post("/api/gm/campaigns/npcs", json=npc, headers=h_p).status_code == 403
        assert client.get(f"/api/gm/campaigns/npcs/world/{wid}", headers=h_out).status_code == 403

    def test_player_sees_only_visible_rows_through_the_world_address(self, client):
        h_gm, _ = make_user(client, 1)
        h_p, uid_p = make_user(client, 2)
        wid = make_world(client, h_gm)
        cid = make_campaign_in_world(client, h_gm, wid)
        invite_player(client, h_gm, cid, uid_p)
        for name, visible in (("Elara", True), ("Hidden", False)):
            npc_id = client.post("/api/gm/campaigns/npcs", json={
                "world_id": wid, "name": name, "race": "Elf"}, headers=h_gm).json()["id"]
            if visible:
                share_npc_with_campaign(client, h_gm, npc_id, cid)
        names = [n["name"] for n in client.get(f"/api/gm/campaigns/npcs/world/{wid}", headers=h_p).json()]
        assert names == ["Elara"]

    def test_missing_world_is_404(self, client):
        h, _ = make_user(client, 1)
        assert client.get("/api/gm/worlds/9999/locations", headers=h).status_code == 404
        assert client.get("/api/gm/campaigns/npcs/world/9999", headers=h).status_code == 404
        resp = client.post("/api/gm/campaigns/npcs", json={"world_id": 9999, "name": "X", "race": "Elf"}, headers=h)
        assert resp.status_code == 404

    def test_npc_create_needs_exactly_one_scope(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        cid = make_campaign_in_world(client, h, wid)
        both = {"world_id": wid, "campaign_id": cid, "name": "X", "race": "Elf"}
        neither = {"name": "X", "race": "Elf"}
        assert client.post("/api/gm/campaigns/npcs", json=both, headers=h).status_code == 422
        assert client.post("/api/gm/campaigns/npcs", json=neither, headers=h).status_code == 422
