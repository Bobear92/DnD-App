from tests.conftest import register, auth_headers, invite_player

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def make_user(client, n=1):
    """Register user N and return their auth headers + user id."""
    email = f"user{n}@example.com"
    username = f"user{n}"
    register(client, email=email, username=username)
    headers = auth_headers(client, email=email)
    resp = client.get("/api/auth/me", headers=headers)
    return headers, resp.json()["id"]


def create_campaign(client, headers, name="Test Campaign", description="A test campaign"):
    return client.post("/api/gm/campaigns", json={"name": name, "description": description}, headers=headers)


# ---------------------------------------------------------------------------
# Creating campaigns
# ---------------------------------------------------------------------------

class TestCreateCampaign:
    def test_any_authenticated_user_can_create(self, client):
        headers, _ = make_user(client, 1)
        resp = create_campaign(client, headers)
        assert resp.status_code == 201
        data = resp.json()
        assert data["name"] == "Test Campaign"

    def test_creator_becomes_gm(self, client):
        headers, user_id = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        detail = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers).json()
        gm_member = next(m for m in detail["members"] if m["user"]["id"] == user_id)
        assert gm_member["role"] == "gm"

    def test_unauthenticated_cannot_create(self, client):
        resp = create_campaign(client, {})
        assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Listing campaigns
# ---------------------------------------------------------------------------

class TestListCampaigns:
    def test_list_includes_created_by(self, client):
        """created_by must be in the list response so the frontend can compute userRole."""
        headers, user_id = make_user(client, 1)
        create_campaign(client, headers)
        resp = client.get("/api/gm/campaigns", headers=headers).json()
        assert "created_by" in resp[0]
        assert resp[0]["created_by"] == user_id

    def test_user_sees_only_their_campaigns(self, client):
        h1, _ = make_user(client, 1)
        h2, _ = make_user(client, 2)
        create_campaign(client, h1, name="Campaign A")
        create_campaign(client, h2, name="Campaign B")

        resp1 = client.get("/api/gm/campaigns", headers=h1).json()
        resp2 = client.get("/api/gm/campaigns", headers=h2).json()

        assert len(resp1) == 1 and resp1[0]["name"] == "Campaign A"
        assert len(resp2) == 1 and resp2[0]["name"] == "Campaign B"

    def test_player_sees_campaign_they_were_invited_to(self, client):
        h1, _ = make_user(client, 1)
        h2, uid2 = make_user(client, 2)
        campaign_id = create_campaign(client, h1).json()["id"]
        invite_player(client, h1, campaign_id, uid2)

        resp = client.get("/api/gm/campaigns", headers=h2).json()
        assert any(c["id"] == campaign_id for c in resp)

    def test_player_does_not_see_uninvited_campaigns(self, client):
        h1, _ = make_user(client, 1)
        h2, _ = make_user(client, 2)
        create_campaign(client, h1)

        resp = client.get("/api/gm/campaigns", headers=h2).json()
        assert resp == []


# ---------------------------------------------------------------------------
# Getting a specific campaign
# ---------------------------------------------------------------------------

class TestGetCampaign:
    def test_gm_can_get_own_campaign(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        resp = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers)
        assert resp.status_code == 200

    def test_non_member_gets_403(self, client):
        h1, _ = make_user(client, 1)
        h2, _ = make_user(client, 2)
        campaign_id = create_campaign(client, h1).json()["id"]
        resp = client.get(f"/api/gm/campaigns/{campaign_id}", headers=h2)
        assert resp.status_code == 403

    def test_missing_campaign_gets_404(self, client):
        headers, _ = make_user(client, 1)
        resp = client.get("/api/gm/campaigns/99999", headers=headers)
        assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Updating campaigns
# ---------------------------------------------------------------------------

class TestUpdateCampaign:
    def test_gm_can_update(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        resp = client.put(
            f"/api/gm/campaigns/{campaign_id}",
            json={"name": "Renamed"},
            headers=headers,
        )
        assert resp.status_code == 200
        assert resp.json()["name"] == "Renamed"

    def test_non_gm_cannot_update(self, client):
        h1, _ = make_user(client, 1)
        h2, uid2 = make_user(client, 2)
        campaign_id = create_campaign(client, h1).json()["id"]
        # Invite player so they can see the campaign but not edit it
        invite_player(client, h1, campaign_id, uid2)
        resp = client.put(
            f"/api/gm/campaigns/{campaign_id}",
            json={"name": "Hacked"},
            headers=h2,
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Currency type setting
# ---------------------------------------------------------------------------

class TestCampaignCurrency:
    def test_currency_type_defaults_to_standard(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        detail = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers).json()
        assert detail["currency_type"] == "standard"

    def test_gm_can_set_currency_type(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        resp = client.put(
            f"/api/gm/campaigns/{campaign_id}",
            json={"currency_type": "full"},
            headers=headers,
        )
        assert resp.status_code == 200
        assert resp.json()["currency_type"] == "full"

    def test_currency_type_in_list(self, client):
        """currency_type must be in the list response so the frontend context picks it up."""
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"currency_type": "full"}, headers=headers)
        resp = client.get("/api/gm/campaigns", headers=headers).json()
        assert resp[0]["currency_type"] == "full"


class TestCampaignStartingEquipment:
    def test_defaults_to_equipment(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        detail = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers).json()
        assert detail["starting_equipment"] == "equipment"

    def test_gm_can_set_mode(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        for mode in ("equipment_or_gold", "none", "equipment"):
            resp = client.put(f"/api/gm/campaigns/{campaign_id}", json={"starting_equipment": mode}, headers=headers)
            assert resp.status_code == 200
            assert resp.json()["starting_equipment"] == mode

    def test_in_list(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"starting_equipment": "none"}, headers=headers)
        resp = client.get("/api/gm/campaigns", headers=headers).json()
        assert resp[0]["starting_equipment"] == "none"


class TestCampaignAsiFeatMode:
    def test_defaults_to_asi_or_feat(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        detail = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers).json()
        assert detail["asi_feat_mode"] == "asi_or_feat"

    def test_gm_can_set_mode(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        for mode in ("asi_only", "asi_and_feat", "asi_or_feat"):
            resp = client.put(f"/api/gm/campaigns/{campaign_id}", json={"asi_feat_mode": mode}, headers=headers)
            assert resp.status_code == 200
            assert resp.json()["asi_feat_mode"] == mode

    def test_in_list(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"asi_feat_mode": "asi_only"}, headers=headers)
        resp = client.get("/api/gm/campaigns", headers=headers).json()
        assert resp[0]["asi_feat_mode"] == "asi_only"


class TestCampaignMode:
    """World-building mode hides the rules features in the frontend; the backend only stores it."""

    def test_defaults_to_full(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        detail = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers).json()
        assert detail["campaign_mode"] == "full"

    def test_can_create_in_worldbuilding_mode(self, client):
        headers, _ = make_user(client, 1)
        resp = client.post("/api/gm/campaigns", json={"name": "Lore", "campaign_mode": "worldbuilding"}, headers=headers)
        assert resp.status_code in (200, 201)
        assert resp.json()["campaign_mode"] == "worldbuilding"

    def test_gm_can_toggle_back_and_forth(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        for mode in ("worldbuilding", "full", "worldbuilding"):
            resp = client.put(f"/api/gm/campaigns/{campaign_id}", json={"campaign_mode": mode}, headers=headers)
            assert resp.status_code == 200
            assert resp.json()["campaign_mode"] == mode

    def test_toggle_preserves_rules_settings(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"asi_feat_mode": "asi_only"}, headers=headers)
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"campaign_mode": "worldbuilding"}, headers=headers)
        resp = client.put(f"/api/gm/campaigns/{campaign_id}", json={"campaign_mode": "full"}, headers=headers)
        assert resp.json()["asi_feat_mode"] == "asi_only"

    def test_rejects_unknown_mode(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        resp = client.put(f"/api/gm/campaigns/{campaign_id}", json={"campaign_mode": "bogus"}, headers=headers)
        assert resp.status_code == 422

    def test_player_cannot_change_mode(self, client):
        gm_headers, _ = make_user(client, 1)
        player_headers, player_id = make_user(client, 2)
        campaign_id = create_campaign(client, gm_headers).json()["id"]
        invite_player(client, gm_headers, campaign_id, player_id)
        resp = client.put(f"/api/gm/campaigns/{campaign_id}", json={"campaign_mode": "worldbuilding"}, headers=player_headers)
        assert resp.status_code == 403

    def test_in_list(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"campaign_mode": "worldbuilding"}, headers=headers)
        resp = client.get("/api/gm/campaigns", headers=headers).json()
        assert resp[0]["campaign_mode"] == "worldbuilding"


class TestCampaignStatus:
    """active | ended (World vs campaign T2). An ended campaign is read-only — no invites, no character changes — but
    keeps its members, so what was shared with it stays visible (test_content_grants.py). The GM can reopen it."""

    def _ended(self, client):
        gm_headers, _ = make_user(client, 1)
        player_headers, player_id = make_user(client, 2)
        campaign_id = create_campaign(client, gm_headers).json()["id"]
        invite_player(client, gm_headers, campaign_id, player_id)
        char = client.post("/api/characters", json={"name": "Vex", "race": "Elf", "char_class": "Rogue",
                                                    "campaign_id": campaign_id}, headers=player_headers)
        assert char.status_code == 201, char.text
        resp = client.put(f"/api/gm/campaigns/{campaign_id}", json={"status": "ended"}, headers=gm_headers)
        assert resp.status_code == 200 and resp.json()["status"] == "ended"
        return gm_headers, player_headers, campaign_id, char.json()["id"]

    def test_defaults_to_active_in_detail_and_list(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        assert client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers).json()["status"] == "active"
        assert client.get("/api/gm/campaigns", headers=headers).json()[0]["status"] == "active"

    def test_ended_round_trips_through_the_list(self, client):
        gm_headers, _, _, _ = self._ended(client)
        assert client.get("/api/gm/campaigns", headers=gm_headers).json()[0]["status"] == "ended"

    def test_rejects_unknown_status_and_players(self, client):
        gm_headers, _ = make_user(client, 1)
        player_headers, player_id = make_user(client, 2)
        campaign_id = create_campaign(client, gm_headers).json()["id"]
        invite_player(client, gm_headers, campaign_id, player_id)
        url = f"/api/gm/campaigns/{campaign_id}"
        assert client.put(url, json={"status": "paused"}, headers=gm_headers).status_code == 422
        assert client.put(url, json={"status": "ended"}, headers=player_headers).status_code == 403

    def test_ended_campaign_is_read_only(self, client):
        gm_headers, player_headers, campaign_id, char_id = self._ended(client)
        _, newcomer = make_user(client, 3)
        resp = client.post(f"/api/gm/campaigns/{campaign_id}/invites", json={"user_id": newcomer}, headers=gm_headers)
        assert resp.status_code == 400
        resp = client.post("/api/characters", json={"name": "Two", "race": "Elf", "char_class": "Rogue",
                                                     "campaign_id": campaign_id}, headers=player_headers)
        assert resp.status_code == 400
        for h in (player_headers, gm_headers):
            assert client.put(f"/api/characters/{char_id}", json={"name": "X"}, headers=h).status_code == 400
        assert client.delete(f"/api/characters/{char_id}", headers=player_headers).status_code == 400
        # Reading still works.
        assert client.get(f"/api/characters/{char_id}", headers=player_headers).status_code == 200

    def test_a_pending_invite_cannot_be_accepted_once_ended(self, client):
        gm_headers, _ = make_user(client, 1)
        _, player_id = make_user(client, 2)
        campaign_id = create_campaign(client, gm_headers).json()["id"]
        invite = client.post(f"/api/gm/campaigns/{campaign_id}/invites", json={"user_id": player_id},
                             headers=gm_headers).json()["id"]
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"status": "ended"}, headers=gm_headers)
        from shared.security import create_access_token
        player_headers = {"Authorization": f"Bearer {create_access_token(data={'sub': str(player_id)})}"}
        assert client.post(f"/api/gm/campaigns/invites/{invite}/accept", headers=player_headers).status_code == 400

    def test_reopening_allows_changes_again(self, client):
        gm_headers, player_headers, campaign_id, char_id = self._ended(client)
        client.put(f"/api/gm/campaigns/{campaign_id}", json={"status": "active"}, headers=gm_headers)
        assert client.put(f"/api/characters/{char_id}", json={"name": "X"}, headers=player_headers).status_code == 200


# ---------------------------------------------------------------------------
# Deleting campaigns
# ---------------------------------------------------------------------------

class TestDeleteCampaign:
    def test_gm_can_delete(self, client):
        headers, _ = make_user(client, 1)
        campaign_id = create_campaign(client, headers).json()["id"]
        resp = client.delete(f"/api/gm/campaigns/{campaign_id}", params={"confirm_name": "Test Campaign"}, headers=headers)
        assert resp.status_code == 204

        # Confirm it's gone
        get_resp = client.get(f"/api/gm/campaigns/{campaign_id}", headers=headers)
        assert get_resp.status_code == 404

    def test_non_gm_cannot_delete(self, client):
        h1, _ = make_user(client, 1)
        h2, _ = make_user(client, 2)
        campaign_id = create_campaign(client, h1).json()["id"]
        resp = client.delete(f"/api/gm/campaigns/{campaign_id}", params={"confirm_name": "Test Campaign"}, headers=h2)
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Player management
# ---------------------------------------------------------------------------

class TestPlayerManagement:
    def test_gm_can_remove_player(self, client):
        h1, _ = make_user(client, 1)
        h2, uid2 = make_user(client, 2)
        campaign_id = create_campaign(client, h1).json()["id"]
        invite_player(client, h1, campaign_id, uid2)

        resp = client.delete(f"/api/gm/campaigns/{campaign_id}/players/{uid2}", headers=h1)
        assert resp.status_code == 204

        # Player no longer sees the campaign
        campaigns = client.get("/api/gm/campaigns", headers=h2).json()
        assert not any(c["id"] == campaign_id for c in campaigns)


# ---------------------------------------------------------------------------
# User search (for GM invite flow)
# ---------------------------------------------------------------------------

class TestUserSearch:
    def test_search_by_username(self, client):
        h1, _ = make_user(client, 1)
        make_user(client, 2)  # username: user2
        resp = client.get("/api/auth/users/search?q=user2", headers=h1)
        assert resp.status_code == 200
        data = resp.json()
        assert any(u["username"] == "user2" for u in data)

    def test_search_never_matches_or_returns_email(self, client):
        # Security (T2): any logged-in user can search, so emails must not be matchable or returned.
        h1, _ = make_user(client, 1)
        make_user(client, 2)  # email: user2@example.com
        assert client.get("/api/auth/users/search?q=example.com", headers=h1).json() == []
        results = client.get("/api/auth/users/search?q=user2", headers=h1).json()
        assert results and all(set(u) == {"id", "username"} for u in results)

    def test_search_excludes_self(self, client):
        h1, uid1 = make_user(client, 1)
        resp = client.get("/api/auth/users/search?q=user1", headers=h1)
        assert resp.status_code == 200
        assert not any(u["id"] == uid1 for u in resp.json())

    def test_search_works_from_one_character(self, client):
        # T3: the invite list fills from the first letter typed.
        h1, _ = make_user(client, 1)
        make_user(client, 2)
        resp = client.get("/api/auth/users/search?q=u", headers=h1)
        assert resp.status_code == 200
        assert [u["username"] for u in resp.json()] == ["user2"]

    def test_search_requires_a_query(self, client):
        h1, _ = make_user(client, 1)
        assert client.get("/api/auth/users/search?q=", headers=h1).status_code == 422

    def test_search_returns_at_most_ten(self, client):
        h1, _ = make_user(client, 1)
        for n in range(2, 14):
            make_user(client, n)
        assert len(client.get("/api/auth/users/search?q=u", headers=h1).json()) == 10

    def test_search_requires_auth(self, client):
        resp = client.get("/api/auth/users/search?q=user")
        assert resp.status_code == 401

    def test_search_returns_partial_match(self, client):
        h1, _ = make_user(client, 1)
        make_user(client, 2)
        make_user(client, 3)
        resp = client.get("/api/auth/users/search?q=user", headers=h1)
        assert resp.status_code == 200
        # Should match user2 and user3 (user1 excluded as self)
        usernames = {u["username"] for u in resp.json()}
        assert "user2" in usernames
        assert "user3" in usernames

    def test_search_response_shape(self, client):
        h1, _ = make_user(client, 1)
        make_user(client, 2)
        resp = client.get("/api/auth/users/search?q=user2", headers=h1)
        u = resp.json()[0]
        assert set(u) == {"id", "username"}  # no email (security, post-deploy T2)
