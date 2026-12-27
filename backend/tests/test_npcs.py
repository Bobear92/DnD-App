import pytest

from gm.campaigns.campaign_tools.npcs.models import NPCRelationship
from tests.conftest import _SessionLocal, make_user, make_campaign, invite_player, share_npc_with_campaign, share_with_campaign

NPC_PAYLOAD = {
    "name": "Gareth the Blacksmith",
    "race": "Human",
    "occupation": "Blacksmith",
    "alignment": "Neutral Good",
}


def make_npc(client, gm_headers, campaign_id, *, visible=False, name="Gareth the Blacksmith", **kwargs):
    payload = {
        **NPC_PAYLOAD,
        "campaign_id": campaign_id,
        "name": name,
        **kwargs,
    }
    resp = client.post("/api/gm/campaigns/npcs", json=payload, headers=gm_headers)
    assert resp.status_code == 201, resp.text
    npc_id = resp.json()["id"]
    if visible:
        share_npc_with_campaign(client, gm_headers, npc_id, campaign_id)
    return npc_id


# ── Create ─────────────────────────────────────────────────────────────────────

class TestCreateNPC:
    def test_gm_can_create_npc(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        resp = client.post(
            "/api/gm/campaigns/npcs",
            json={**NPC_PAYLOAD, "campaign_id": campaign_id},
            headers=h,
        )
        assert resp.status_code == 201
        assert resp.json()["name"] == "Gareth the Blacksmith"
        assert resp.json()["is_shared"] is False

    def test_gm_can_create_npc_with_all_new_fields(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        payload = {
            **NPC_PAYLOAD,
            "campaign_id": campaign_id,
            "age": "mid-40s",
            "gender": "Male",
            "height": "6'2\"",
            "weight": "220 lbs",
            "appearance": "Broad shoulders, scarred hands",
            "voice": "Gruff baritone",
            "personality_traits": "Speaks little, means every word",
            "ideals": "Hard work",
            "bonds": "Owes a debt to the local militia",
            "flaws": "Stubborn to a fault",
            "languages": ["Common", "Dwarvish"],
            "status": "alive",
            "theme_music_url": "https://open.spotify.com/track/example",
            "gm_notes": "Secret: informant for the thieves guild",
        }
        resp = client.post("/api/gm/campaigns/npcs", json=payload, headers=h)
        assert resp.status_code == 201
        data = resp.json()
        assert data["age"] == "mid-40s"
        assert data["languages"] == ["Common", "Dwarvish"]
        assert data["status"] == "alive"
        assert data["gm_notes"] == "Secret: informant for the thieves guild"

    @pytest.mark.parametrize("race", [{}, {"race": ""}, {"race": None}])
    def test_only_a_name_is_needed(self, client, race):
        # The New NPC form sends "" for an empty Race, the session page's form null. Both were a 422 in v0.9.0.
        h, _ = make_user(client, 1)
        body = {"name": "Bob", "campaign_id": make_campaign(client, h), **race}
        resp = client.post("/api/gm/campaigns/npcs", json=body, headers=h)
        assert resp.status_code == 201, resp.text
        assert resp.json()["race"] == ""

    @pytest.mark.parametrize("race", ["", None])
    def test_race_can_be_cleared_and_is_kept_when_not_sent(self, client, race):
        h, _ = make_user(client, 1)
        npc_id = make_npc(client, h, make_campaign(client, h))
        url = f"/api/gm/campaigns/npcs/{npc_id}"
        assert client.put(url, json={"occupation": "Smith"}, headers=h).json()["race"] == "Human"
        resp = client.put(url, json={"race": race}, headers=h)
        assert resp.status_code == 200, resp.text
        assert resp.json()["race"] == ""

    def test_player_cannot_create_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        resp = client.post(
            "/api/gm/campaigns/npcs",
            json={**NPC_PAYLOAD, "campaign_id": campaign_id},
            headers=h_player,
        )
        assert resp.status_code == 403

    def test_non_member_cannot_create_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_other, _ = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        resp = client.post(
            "/api/gm/campaigns/npcs",
            json={**NPC_PAYLOAD, "campaign_id": campaign_id},
            headers=h_other,
        )
        assert resp.status_code == 403


# ── List ───────────────────────────────────────────────────────────────────────

class TestListNPCs:
    def test_gm_sees_all_npcs(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        make_npc(client, h, campaign_id, visible=False, name="Hidden NPC")
        make_npc(client, h, campaign_id, visible=True, name="Visible NPC")

        resp = client.get(f"/api/gm/campaigns/npcs/campaign/{campaign_id}", headers=h)
        assert resp.status_code == 200
        assert len(resp.json()) == 2

    def test_player_sees_only_visible_npcs(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)

        make_npc(client, h_gm, campaign_id, visible=False, name="Hidden NPC")
        make_npc(client, h_gm, campaign_id, visible=True, name="Visible NPC")

        resp = client.get(f"/api/gm/campaigns/npcs/campaign/{campaign_id}", headers=h_player)
        assert resp.status_code == 200
        names = [n["name"] for n in resp.json()]
        assert "Visible NPC" in names
        assert "Hidden NPC" not in names

    def test_non_member_cannot_list_npcs(self, client):
        h_gm, _ = make_user(client, 1)
        h_other, _ = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        make_npc(client, h_gm, campaign_id)
        resp = client.get(f"/api/gm/campaigns/npcs/campaign/{campaign_id}", headers=h_other)
        assert resp.status_code == 403


# ── Get ────────────────────────────────────────────────────────────────────────

class TestGetNPC:
    def test_gm_can_get_hidden_npc(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id, visible=False)
        resp = client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h)
        assert resp.status_code == 200

    def test_player_cannot_get_hidden_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id, visible=False)
        resp = client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h_player)
        assert resp.status_code == 403

    def test_player_can_get_visible_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id, visible=True)
        resp = client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h_player)
        assert resp.status_code == 200


# ── gm_notes visibility ────────────────────────────────────────────────────────

class TestGMNotesVisibility:
    def test_gm_sees_gm_notes(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id, visible=True,
                          gm_notes="Secret: this NPC is the spy")
        resp = client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h)
        assert resp.status_code == 200
        assert resp.json()["gm_notes"] == "Secret: this NPC is the spy"

    def test_player_does_not_see_gm_notes(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id, visible=True,
                          gm_notes="Secret: this NPC is the spy")

        resp = client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h_player)
        assert resp.status_code == 200
        assert resp.json()["gm_notes"] is None

    def test_player_list_does_not_include_gm_notes(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        make_npc(client, h_gm, campaign_id, visible=True, gm_notes="Hidden info")

        resp = client.get(f"/api/gm/campaigns/npcs/campaign/{campaign_id}", headers=h_player)
        assert resp.status_code == 200
        for npc in resp.json():
            assert npc["gm_notes"] is None


# ── Update ─────────────────────────────────────────────────────────────────────

class TestUpdateNPC:
    def test_gm_can_update_npc(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id)
        resp = client.put(f"/api/gm/campaigns/npcs/{npc_id}", json={"name": "Renamed"}, headers=h)
        assert resp.status_code == 200
        assert resp.json()["name"] == "Renamed"

    def test_gm_can_update_new_fields(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id)
        resp = client.put(
            f"/api/gm/campaigns/npcs/{npc_id}",
            json={"languages": ["Common", "Elvish"], "status": "dead", "voice": "Raspy"},
            headers=h,
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["languages"] == ["Common", "Elvish"]
        assert data["status"] == "dead"
        assert data["voice"] == "Raspy"

    def test_player_cannot_update_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id, visible=True)
        resp = client.put(f"/api/gm/campaigns/npcs/{npc_id}", json={"name": "Hacked"}, headers=h_player)
        assert resp.status_code == 403


# ── Delete ─────────────────────────────────────────────────────────────────────

class TestDeleteNPC:
    def test_gm_can_delete_npc(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id)
        resp = client.delete(f"/api/gm/campaigns/npcs/{npc_id}", headers=h)
        assert resp.status_code == 200

    def test_player_cannot_delete_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id, visible=True)
        resp = client.delete(f"/api/gm/campaigns/npcs/{npc_id}", headers=h_player)
        assert resp.status_code == 403


# ── Sharing (grants; the full matrix is tests/test_content_grants.py) ─────────

class TestNPCSharing:
    def test_is_shared_follows_the_grants(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id)
        assert client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h).json()["is_shared"] is False

        share_npc_with_campaign(client, h, npc_id, campaign_id)
        assert client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h).json()["is_shared"] is True

        share_npc_with_campaign(client, h, npc_id, campaign_id, piece=False, sections=[])
        assert client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h).json()["is_shared"] is False

    def test_the_old_visibility_toggle_is_gone(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id)
        assert client.patch(f"/api/gm/campaigns/npcs/{npc_id}/visibility", headers=h).status_code in (404, 405)

    def test_player_cannot_share(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id, visible=True)
        world_id = client.get(f"/api/gm/campaigns/npcs/{npc_id}", headers=h_gm).json()["world_id"]
        resp = client.put(f"/api/gm/worlds/{world_id}/grants/npc/{npc_id}",
                          json={"grantee_type": "user", "grantee_id": uid_player, "piece": True}, headers=h_player)
        assert resp.status_code == 403


# ── Last known location ────────────────────────────────────────────────────────

def make_location(client, gm_headers, campaign_id, name="The Forge"):
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/locations",
        json={"name": name},
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    # Shared with the campaign so players can open it (grants; nothing is shared by default).
    share_with_campaign(client, gm_headers, "location", resp.json()["id"], campaign_id)
    return resp.json()["id"]


class TestLastKnownLocation:
    def test_npc_with_last_known_location_appears_in_location_npc_list(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        loc_id = make_location(client, h, campaign_id)
        npc_id = make_npc(client, h, campaign_id, visible=True,
                          last_known_location_id=loc_id,
                          last_seen_notes="Spotted at the forge last night")

        resp = client.get(
            f"/api/gm/campaigns/{campaign_id}/locations/{loc_id}/npcs",
            headers=h,
        )
        assert resp.status_code == 200
        npcs = resp.json()
        npc_ids = [n["npc_id"] for n in npcs]
        assert npc_id in npc_ids
        last_seen = next(n for n in npcs if n["npc_id"] == npc_id)
        assert last_seen["source"] == "last_seen"
        assert last_seen["description"] == "Spotted at the forge last night"

    def test_linked_npc_not_duplicated_when_also_last_seen(self, client):
        """NPC manually linked to a location AND set as last_seen should appear once."""
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        loc_id = make_location(client, h, campaign_id)
        npc_id = make_npc(client, h, campaign_id, visible=True,
                          last_known_location_id=loc_id)

        # Also manually link the NPC
        client.post(
            f"/api/gm/campaigns/{campaign_id}/locations/{loc_id}/npcs",
            json={"npc_id": npc_id, "description": "Works here"},
            headers=h,
        )

        resp = client.get(
            f"/api/gm/campaigns/{campaign_id}/locations/{loc_id}/npcs",
            headers=h,
        )
        assert resp.status_code == 200
        npc_entries = [n for n in resp.json() if n["npc_id"] == npc_id]
        assert len(npc_entries) == 1
        assert npc_entries[0]["source"] == "linked"

    def test_player_does_not_see_hidden_last_seen_npc(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        loc_id = make_location(client, h_gm, campaign_id)
        make_npc(client, h_gm, campaign_id, visible=False,
                 last_known_location_id=loc_id)

        resp = client.get(
            f"/api/gm/campaigns/{campaign_id}/locations/{loc_id}/npcs",
            headers=h_player,
        )
        assert resp.status_code == 200
        assert resp.json() == []


# ── NPC Relationships ──────────────────────────────────────────────────────────
# An NPC-to-NPC relationship is a link from NPC a's starting-point block (gm/worlds/anchors.py, T5): its label is
# "how it is linked" and lands in relationship_type. The matrix in tests/test_anchors.py covers rights; these pin the
# relationship-specific rules.

def _rel_url(npc_a):
    return f"/api/anchors/npc/{npc_a}/npc"


def _link(client, h, npc_a, npc_b, label="ally"):
    return client.post(f"{_rel_url(npc_a)}/existing", json={"content_id": npc_b, "link_description": label},
                       headers=h)


class TestNPCRelationships:
    def test_gm_links_lists_and_unlinks(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_a = make_npc(client, h, campaign_id, name="Aldric")
        npc_b = make_npc(client, h, campaign_id, name="Mira")
        resp = _link(client, h, npc_a, npc_b, "rival")
        assert resp.status_code == 201, resp.text
        assert resp.json()["name"] == "Mira" and resp.json()["description"] == "rival"
        with _SessionLocal() as db:
            rel = db.query(NPCRelationship).filter_by(npc_a_id=npc_a).one()
            assert rel.relationship_type == "rival" and rel.npc_b_id == npc_b
        assert [r["content_id"] for r in client.get(_rel_url(npc_a), headers=h).json()] == [npc_b]
        # It goes both ways (Robert, 2026-12-12): B's page lists A, with the same label and link id
        from_b = client.get(_rel_url(npc_b), headers=h).json()
        assert [(r["id"], r["content_id"], r["description"]) for r in from_b] == [(resp.json()["id"], npc_a, "rival")]
        # ... so B → A is the same relationship
        assert _link(client, h, npc_b, npc_a, "rival").status_code == 409
        # Removed from B's side, it is gone from both
        assert client.delete(f"{_rel_url(npc_b)}/{resp.json()['id']}", headers=h).status_code == 204
        assert client.get(_rel_url(npc_a), headers=h).json() == []
        assert client.get(_rel_url(npc_b), headers=h).json() == []
        assert client.get(f"/api/gm/campaigns/npcs/{npc_b}", headers=h).status_code == 200  # the NPC stays

    def test_a_label_is_optional_and_bounded(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_a = make_npc(client, h, campaign_id, name="Aldric")
        npc_b = make_npc(client, h, campaign_id, name="Mira")
        assert _link(client, h, npc_a, npc_b, "x" * 101).status_code == 400
        assert _link(client, h, npc_a, npc_b, None).status_code == 201

    def test_cannot_link_an_npc_to_itself(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_a = make_npc(client, h, campaign_id)
        assert _link(client, h, npc_a, npc_a).status_code == 400

    def test_cannot_add_duplicate_relationship(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_a = make_npc(client, h, campaign_id, name="Aldric")
        npc_b = make_npc(client, h, campaign_id, name="Mira")
        assert _link(client, h, npc_a, npc_b).status_code == 201
        assert _link(client, h, npc_a, npc_b, "enemy").status_code == 409

    def test_player_views_but_cannot_add_without_edit_rights(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_a = make_npc(client, h_gm, campaign_id, name="Aldric", visible=True)
        npc_b = make_npc(client, h_gm, campaign_id, name="Mira", visible=True)
        _link(client, h_gm, npc_a, npc_b)
        assert client.get(_rel_url(npc_a), headers=h_player).status_code == 200
        assert _link(client, h_player, npc_b, npc_a).status_code == 403


# ── NPC–Player Relationships ───────────────────────────────────────────────────

class TestNPCPlayerRelationships:
    def test_gm_can_add_player_relationship(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id)

        resp = client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships",
            json={"user_id": uid_player, "relationship_type": "friendly",
                  "description": "Saved the player's life"},
            headers=h_gm,
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["user_id"] == uid_player
        assert data["relationship_type"] == "friendly"
        assert "campaign_id" not in data  # per world now, not per campaign

    def test_gm_can_list_player_relationships(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id)
        client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships",
            json={"user_id": uid_player, "relationship_type": "hostile"},
            headers=h_gm,
        )

        resp = client.get(f"/api/gm/campaigns/npcs/{npc_id}/player-relationships", headers=h_gm)
        assert resp.status_code == 200
        assert len(resp.json()) == 1

    def test_gm_can_delete_player_relationship(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id)
        rel = client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships",
            json={"user_id": uid_player, "relationship_type": "friendly"},
            headers=h_gm,
        ).json()

        resp = client.delete(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships/{rel['id']}",
            headers=h_gm,
        )
        assert resp.status_code == 200

    def test_cannot_add_non_member_as_player_relationship(self, client):
        h_gm, _ = make_user(client, 1)
        h_other, uid_other = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        npc_id = make_npc(client, h_gm, campaign_id)

        resp = client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships",
            json={"user_id": uid_other, "relationship_type": "friendly"},
            headers=h_gm,
        )
        assert resp.status_code == 400

    def test_cannot_add_duplicate_player_relationship(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id)
        client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships",
            json={"user_id": uid_player, "relationship_type": "friendly"},
            headers=h_gm,
        )
        resp = client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships",
            json={"user_id": uid_player, "relationship_type": "hostile"},
            headers=h_gm,
        )
        assert resp.status_code == 409

    def test_player_cannot_add_player_relationship(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id, visible=True)

        resp = client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/player-relationships",
            json={"user_id": uid_player, "relationship_type": "friendly"},
            headers=h_player,
        )
        assert resp.status_code == 403


class TestNPCMusic:
    def _tiny_mp3(self):
        import io
        return io.BytesIO(b"ID3\x03\x00\x00\x00fake-mp3-bytes")

    def test_gm_can_upload_music(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id)

        resp = client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/music",
            files={"file": ("theme.mp3", self._tiny_mp3(), "audio/mpeg")},
            headers=h,
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["theme_music_url"].startswith("uploads/music/npcs/")

    def test_player_cannot_upload_music(self, client):
        h_gm, _ = make_user(client, 1)
        h_player, uid_player = make_user(client, 2)
        campaign_id = make_campaign(client, h_gm)
        invite_player(client, h_gm, campaign_id, uid_player)
        npc_id = make_npc(client, h_gm, campaign_id)

        resp = client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/music",
            files={"file": ("theme.mp3", self._tiny_mp3(), "audio/mpeg")},
            headers=h_player,
        )
        assert resp.status_code == 403

    def test_delete_music_clears_url(self, client):
        h, _ = make_user(client, 1)
        campaign_id = make_campaign(client, h)
        npc_id = make_npc(client, h, campaign_id)
        client.post(
            f"/api/gm/campaigns/npcs/{npc_id}/music",
            files={"file": ("theme.mp3", self._tiny_mp3(), "audio/mpeg")},
            headers=h,
        )

        resp = client.delete(f"/api/gm/campaigns/npcs/{npc_id}/music", headers=h)
        assert resp.status_code == 200, resp.text
        assert resp.json()["theme_music_url"] is None
