"""The player's view of a world (World vs campaign T7, docs/tickets/world-vs-campaign.md).

Robert, 2026-12-09: "The player should always have access to see the world they are in. The different campaigns just
help give permissions for the visibility of the world. They don't see the world through a campaign." So:
- the world address (`/api/gm/worlds/{id}/…`, NPCs by world) serves a PLAYER too, with everything shared with them or
  with any campaign of the world they are in — the same union as inside any one of their campaigns;
- `GET /api/characters/world/{id}` lists every character of the world they may read, whichever campaign it lives in,
  with the settings of those campaigns so a sheet renders;
- a player who can see a character of a campaign they are NOT in may read that campaign's homebrew (its sheet needs
  the rules) — and only while they can see it.
"""
from shared.enums import OwnerType
from players.races.models import Race
from tests.conftest import (
    invite_player, make_campaign_in_world, make_user, make_world, share,
)
from tests.test_security_leaks import _insert

NPCS = "/api/gm/campaigns/npcs"


def _world(client):
    """GM's world with campaigns A (players p, q) and B (player r). p is not in B.
    Returns (h_gm, wid, ca, cb, (h_p, uid_p), (h_q, uid_q), (h_r, uid_r))."""
    h_gm, _ = make_user(client, 1)
    h_p, uid_p = make_user(client, 2)
    h_q, uid_q = make_user(client, 3)
    h_r, uid_r = make_user(client, 4)
    wid = make_world(client, h_gm)
    ca = make_campaign_in_world(client, h_gm, wid, name="Alpha")
    cb = make_campaign_in_world(client, h_gm, wid, name="Beta")
    invite_player(client, h_gm, ca, uid_p)
    invite_player(client, h_gm, ca, uid_q)
    invite_player(client, h_gm, cb, uid_r)
    return h_gm, wid, ca, cb, (h_p, uid_p), (h_q, uid_q), (h_r, uid_r)


def _character(client, h, cid, name, **fields):
    r = client.post("/api/characters", headers=h, json={"name": name, "race": "Human", "char_class": "Fighter",
                                                        "campaign_id": cid, **fields})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _world_chars(client, h, wid):
    resp = client.get(f"/api/characters/world/{wid}", headers=h)
    assert resp.status_code == 200, resp.text
    return resp.json()


def _unshare(client, h_gm, wid, content_type, content_id, **grantee):
    share(client, h_gm, wid, content_type, content_id, piece=False, sections=[], **grantee)


class TestWorldCharacters:
    def test_gm_sees_every_character_with_its_campaign(self, client):
        h_gm, wid, ca, cb, (h_p, _), _, (h_r, _) = _world(client)
        mine = _character(client, h_p, ca, "Aldric")
        theirs = _character(client, h_r, cb, "Bryn")
        body = _world_chars(client, h_gm, wid)
        assert {c["id"]: c["campaign_id"] for c in body["characters"]} == {mine: ca, theirs: cb}
        assert {c["id"] for c in body["campaigns"]} == {ca, cb}
        assert all(c["is_shared"] is False for c in body["characters"])

    def test_player_sees_own_and_shared_across_campaigns(self, client):
        h_gm, wid, ca, cb, (h_p, uid_p), (h_q, _), (h_r, _) = _world(client)
        mine = _character(client, h_p, ca, "Aldric")
        hidden_a = _character(client, h_q, ca, "Quiet Quill")
        shared_b = _character(client, h_r, cb, "Bryn")
        hidden_b = _character(client, h_r, cb, "Shadow Vex")
        share(client, h_gm, wid, "character", shared_b, user_id=uid_p)
        body = _world_chars(client, h_p, wid)
        ids = {c["id"] for c in body["characters"]}
        assert ids == {mine, shared_b}
        assert hidden_a not in ids and hidden_b not in ids and "Shadow Vex" not in str(body)
        # Only the campaigns the listed characters come from — with the settings a sheet needs
        assert {c["id"]: c["edition"] for c in body["campaigns"]} == {ca: "5e", cb: "5e"}

    def test_a_campaign_grant_reaches_its_players_wherever_the_character_lives(self, client):
        h_gm, wid, ca, cb, (h_p, _), (h_q, _), (h_r, _) = _world(client)
        bryn = _character(client, h_r, cb, "Bryn")
        share(client, h_gm, wid, "character", bryn, campaign_id=ca)
        for h in (h_p, h_q):
            assert bryn in {c["id"] for c in _world_chars(client, h, wid)["characters"]}

    def test_private_notes_never_listed(self, client):
        h_gm, wid, ca, cb, (h_p, uid_p), _, (h_r, _) = _world(client)
        bryn = _character(client, h_r, cb, "Bryn", personal_notes="I am the heir")
        client.put(f"/api/characters/{bryn}", json={"gm_notes": "doomed"}, headers=h_gm)
        share(client, h_gm, wid, "character", bryn, user_id=uid_p)
        resp = client.get(f"/api/characters/world/{wid}", headers=h_p)
        assert "doomed" not in resp.text and "heir" not in resp.text
        row = resp.json()["characters"][0]
        assert row["is_shared"] is None

    def test_an_ended_campaign_still_counts(self, client):
        h_gm, wid, ca, cb, (h_p, _), _, (h_r, _) = _world(client)
        mine = _character(client, h_p, ca, "Aldric")
        assert client.put(f"/api/gm/campaigns/{ca}", json={"status": "ended"}, headers=h_gm).status_code == 200
        assert mine in {c["id"] for c in _world_chars(client, h_p, wid)["characters"]}

    def test_stranger_and_missing_world(self, client):
        _, wid, _, _, _, _, _ = _world(client)
        h_x, _ = make_user(client, 9)
        assert client.get(f"/api/characters/world/{wid}", headers=h_x).status_code == 403
        assert client.get("/api/characters/world/999999", headers=h_x).status_code == 404

    def test_another_world_never_listed(self, client):
        h_gm, wid, ca, _, (h_p, _), _, _ = _world(client)
        other = make_world(client, h_gm, name="Elsewhere")
        oc = make_campaign_in_world(client, h_gm, other, name="Other")
        _character(client, h_gm, oc, "Far Away")
        assert "Far Away" not in str(_world_chars(client, h_gm, wid))


class TestReadingAnotherCampaignsRules:
    """A shared character from campaign B renders for a player of A, so they read B's homebrew — only while shared."""

    def test_rules_open_only_while_a_character_is_visible(self, client):
        h_gm, wid, ca, cb, (h_p, uid_p), _, (h_r, _) = _world(client)
        race = _insert(Race, OwnerType.campaign, cb, "Beta Homebrew Race")
        bryn = _character(client, h_r, cb, "Bryn")
        assert client.get("/races", params={"campaign_id": cb}, headers=h_p).status_code == 403
        assert client.get(f"/races/{race}", headers=h_p).status_code == 403

        share(client, h_gm, wid, "character", bryn, user_id=uid_p)
        listed = client.get("/races", params={"campaign_id": cb}, headers=h_p)
        assert listed.status_code == 200 and "Beta Homebrew Race" in listed.text
        assert client.get(f"/races/{race}", headers=h_p).status_code == 200
        # Reading is all it opens
        assert client.put(f"/races/{race}", json={"name": "Stolen"}, headers=h_p).status_code == 403

        _unshare(client, h_gm, wid, "character", bryn, user_id=uid_p)
        assert client.get("/races", params={"campaign_id": cb}, headers=h_p).status_code == 403

    def test_owning_a_character_is_not_enough_once_removed(self, client):
        """Security review: a player removed from B who still plays in A keeps their character in B — owning it must
        not keep B's homebrew open. Only a share does."""
        h_gm, wid, ca, cb, (h_p, uid_p), _, _ = _world(client)
        invite_player(client, h_gm, cb, uid_p)
        _insert(Race, OwnerType.campaign, cb, "Beta Homebrew Race")
        mine = _character(client, h_p, cb, "Left Behind")
        assert client.get("/races", params={"campaign_id": cb}, headers=h_p).status_code == 200
        assert client.delete(f"/api/gm/campaigns/{cb}/players/{uid_p}", headers=h_gm).status_code == 204
        assert client.get("/races", params={"campaign_id": cb}, headers=h_p).status_code == 403
        share(client, h_gm, wid, "character", mine, user_id=uid_p)
        assert client.get("/races", params={"campaign_id": cb}, headers=h_p).status_code == 200

    def test_a_campaigns_description_only_to_its_members(self, client):
        h_gm, wid, ca, cb, (h_p, uid_p), _, (h_r, _) = _world(client)
        client.put(f"/api/gm/campaigns/{cb}", json={"description": "The heist at the end"}, headers=h_gm)
        client.put(f"/api/gm/campaigns/{ca}", json={"description": "Our table"}, headers=h_gm)
        _character(client, h_p, ca, "Aldric")
        share(client, h_gm, wid, "character", _character(client, h_r, cb, "Bryn"), user_id=uid_p)
        by_id = {c["id"]: c for c in _world_chars(client, h_p, wid)["campaigns"]}
        assert by_id[cb]["description"] is None and by_id[cb]["edition"] == "5e"
        assert by_id[ca]["description"] == "Our table"
        assert "The heist" in str(_world_chars(client, h_gm, wid))

    def test_a_stranger_stays_out(self, client):
        h_gm, wid, ca, cb, _, _, (h_r, _) = _world(client)
        _character(client, h_r, cb, "Bryn")
        h_x, _ = make_user(client, 9)
        assert client.get("/races", params={"campaign_id": cb}, headers=h_x).status_code == 403
        assert client.get("/races", params={"campaign_id": 999999}, headers=h_x).status_code == 403


class TestTheWorldAddressServesPlayers:
    """The world pages show a player the union of what any of their campaigns, or they themselves, were given."""

    def test_npcs_by_world(self, client):
        h_gm, wid, ca, cb, (h_p, uid_p), _, _ = _world(client)
        invite_player(client, h_gm, cb, uid_p)  # p plays in both A and B
        names = {}
        for name in ("To A", "To B", "To P", "Secret"):
            r = client.post(NPCS, json={"world_id": wid, "name": name, "race": "Elf", "gm_notes": "gm only"}, headers=h_gm)
            assert r.status_code == 201, r.text
            names[name] = r.json()["id"]
        share(client, h_gm, wid, "npc", names["To A"], campaign_id=ca)
        share(client, h_gm, wid, "npc", names["To B"], campaign_id=cb)
        share(client, h_gm, wid, "npc", names["To P"], user_id=uid_p)
        assert client.put(f"/api/gm/campaigns/{cb}", json={"status": "ended"}, headers=h_gm).status_code == 200
        resp = client.get(f"{NPCS}/world/{wid}", headers=h_p)
        assert resp.status_code == 200, resp.text
        assert {n["name"] for n in resp.json()} == {"To A", "To B", "To P"}
        assert "gm only" not in resp.text
        # The same union inside either campaign
        for cid in (ca, cb):
            assert {n["name"] for n in client.get(f"{NPCS}/campaign/{cid}", headers=h_p).json()} == \
                {"To A", "To B", "To P"}

    def test_locations_and_timeline_by_world(self, client):
        h_gm, wid, ca, cb, (h_p, _), _, _ = _world(client)
        base = f"/api/gm/worlds/{wid}"
        shown = client.post(f"{base}/locations", json={"name": "Port Town"}, headers=h_gm).json()["id"]
        client.post(f"{base}/locations", json={"name": "Hidden Vault"}, headers=h_gm)
        share(client, h_gm, wid, "location", shown, campaign_id=ca)
        ev = client.post(f"{base}/timeline", json={"title": "The Flood"}, headers=h_gm).json()["id"]
        client.post(f"{base}/timeline", json={"title": "Secret Pact"}, headers=h_gm)
        share(client, h_gm, wid, "timeline_event", ev, campaign_id=ca)

        locs = client.get(f"{base}/locations", headers=h_p)
        assert locs.status_code == 200, locs.text
        assert "Port Town" in locs.text and "Hidden Vault" not in locs.text
        events = client.get(f"{base}/timeline", headers=h_p)
        assert events.status_code == 200, events.text
        assert "The Flood" in events.text and "Secret Pact" not in events.text
        assert client.get(f"{base}/calendar", headers=h_p).status_code != 403  # a world may have no calendar yet (404)

    def test_a_player_of_another_world_is_refused(self, client):
        h_gm, wid, _, _, _, _, _ = _world(client)
        h_x, _ = make_user(client, 9)
        assert client.get(f"{NPCS}/world/{wid}", headers=h_x).status_code == 403
        assert client.get(f"/api/gm/worlds/{wid}/locations", headers=h_x).status_code == 403
        assert client.get(f"/api/gm/worlds/{wid}/timeline", headers=h_x).status_code == 403
