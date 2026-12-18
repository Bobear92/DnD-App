"""Members of an organization (docs/systems/organizations.md › Members): NPCs and characters with a role.

  - TestMemberCrud: add, change, remove, from either end; validation; one membership per person.
  - TestMemberListFieldRoundTrip: every field written is read back from BOTH lists.
  - TestMemberOrder: the GM's order.
  - TestMemberRoles: only the GM manages, never across worlds, both addresses.
  - TestMovedCharacter: a move copies memberships; the organization lists the current version only.
(What a player may read, from every side, is in test_security_leaks.py TestLeakOrganizationMember.)
"""
import pytest

from tests.conftest import (
    _SessionLocal, invite_player, make_campaign, make_campaign_in_world, make_user, make_world, share, world_of,
)


def _orgs(wid):
    return f"/api/gm/worlds/{wid}/organizations"


def _org(client, h, wid, name="The Ashen Hand", **fields):
    r = client.post(_orgs(wid), json={"name": name, **fields}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _npc(client, h, wid, name="Mira"):
    r = client.post("/api/gm/campaigns/npcs", json={"name": name, "race": "Human", "world_id": wid}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _character(client, h, cid, name="Aldric"):
    r = client.post("/api/characters", json={"name": name, "race": "Human", "char_class": "Fighter",
                                             "campaign_id": cid}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _add(client, h, wid, org, person_type, person_id, **fields):
    r = client.post(f"{_orgs(wid)}/{org}/members",
                    json={"person_type": person_type, "person_id": person_id, **fields}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _members(client, h, wid, org):
    r = client.get(f"{_orgs(wid)}/{org}/members", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _memberships(client, h, wid, person_type, person_id):
    r = client.get(f"{_orgs(wid)}/memberships/{person_type}/{person_id}", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _names(rows):
    return [m["person"]["name"] for m in rows]


def _setup(client):
    """A GM, a player of their campaign, an organization: (h_gm, h_p, uid_p, cid, wid, org)."""
    h_gm, _ = make_user(client, 1)
    h_p, uid_p = make_user(client, 2)
    cid = make_campaign(client, h_gm)
    invite_player(client, h_gm, cid, uid_p)
    wid = world_of(client, h_gm, cid)
    return h_gm, h_p, uid_p, cid, wid, _org(client, h_gm, wid)


class TestMemberCrud:
    def test_add_change_remove(self, client):
        h, h_p, _, cid, wid, org = _setup(client)
        npc, char = _npc(client, h, wid), _character(client, h_p, cid)
        made = _add(client, h, wid, org, "npc", npc, role="  Leader ")
        assert made["role"] == "Leader" and made["is_secret"] is False and made["gm_note"] is None  # starts visible
        assert made["person"] == {"type": "npc", "id": npc, "name": "Mira", "image_path": None, "campaign_id": None}
        spy = _add(client, h, wid, org, "character", char, role="Clerk", is_secret=True, gm_note="The spymaster")
        assert spy["person"]["campaign_id"] == cid

        url = f"{_orgs(wid)}/{org}/members/{spy['id']}"
        changed = client.put(url, json={"is_secret": False}, headers=h).json()
        assert changed["is_secret"] is False
        assert changed["role"] == "Clerk" and changed["gm_note"] == "The spymaster"  # what is not sent is kept
        assert client.put(url, json={"role": " ", "gm_note": None}, headers=h).json()["role"] is None

        assert client.delete(url, headers=h).status_code == 200
        assert _names(_members(client, h, wid, org)) == ["Mira"]
        assert _memberships(client, h, wid, "character", char) == []
        assert client.delete(url, headers=h).status_code == 404

    def test_one_membership_per_person(self, client):
        h, _, _, _, wid, org = _setup(client)
        npc = _npc(client, h, wid)
        _add(client, h, wid, org, "npc", npc)
        again = client.post(f"{_orgs(wid)}/{org}/members", json={"person_type": "npc", "person_id": npc}, headers=h)
        assert again.status_code == 409 and "already" in again.json()["detail"]
        _add(client, h, wid, _org(client, h, wid, "The Council"), "npc", npc)  # another organization is fine
        assert [m["organization"]["name"] for m in _memberships(client, h, wid, "npc", npc)] == [
            "The Ashen Hand", "The Council"]

    @pytest.mark.parametrize("bad", [
        {}, {"person_type": "npc"}, {"person_id": 1}, {"person_type": "location", "person_id": 1},
        {"person_type": "npc", "person_id": 1, "role": "x" * 201},
        {"person_type": "npc", "person_id": 1, "is_secret": None}])
    def test_add_validation(self, client, bad):
        h, _, _, _, wid, org = _setup(client)
        assert client.post(f"{_orgs(wid)}/{org}/members", json=bad, headers=h).status_code == 422

    def test_secret_cannot_be_cleared(self, client):
        h, _, _, _, wid, org = _setup(client)
        m = _add(client, h, wid, org, "npc", _npc(client, h, wid))
        assert client.put(f"{_orgs(wid)}/{org}/members/{m['id']}", json={"is_secret": None}, headers=h).status_code == 422

    def test_deleting_an_end_takes_the_membership(self, client):
        from gm.campaigns.campaign_tools.organizations.models import OrganizationMember
        h, h_p, _, cid, wid, org = _setup(client)
        npc, char, other = _npc(client, h, wid), _character(client, h_p, cid), _npc(client, h, wid, "Tomas")
        for kind, pid in (("npc", npc), ("character", char), ("npc", other)):
            _add(client, h, wid, org, kind, pid)
        assert client.delete(f"/api/gm/campaigns/npcs/{npc}", headers=h).status_code in (200, 204)
        assert client.delete(f"/api/characters/{char}", headers=h).status_code in (200, 204)
        assert _names(_members(client, h, wid, org)) == ["Tomas"]
        assert client.delete(f"{_orgs(wid)}/{org}", headers=h).status_code == 200
        assert _memberships(client, h, wid, "npc", other) == []
        with _SessionLocal() as db:
            assert db.query(OrganizationMember).count() == 0


class TestMemberListFieldRoundTrip:
    def test_every_field_comes_back_from_both_ends(self, client):
        h, _, _, _, wid, org = _setup(client)
        client.put(f"{_orgs(wid)}/{org}", json={"org_type": "Resistance"}, headers=h)
        npc = _npc(client, h, wid)
        png = {"file": ("e.png", b"\x89PNG\r\n\x1a\n", "image/png")}
        assert client.post(f"{_orgs(wid)}/{org}/image", files=png, headers=h).status_code == 200
        assert client.post(f"/api/gm/campaigns/npcs/{npc}/image", files=png, headers=h).status_code == 200
        _add(client, h, wid, org, "npc", npc, role="Leader", is_secret=True, gm_note="Wavering")
        [row] = _members(client, h, wid, org)
        assert (row["role"], row["is_secret"], row["gm_note"]) == ("Leader", True, "Wavering")
        assert row["organization"]["name"] == "The Ashen Hand" and row["organization"]["org_type"] == "Resistance"
        assert row["organization"]["image_path"].startswith("uploads/organizations/")
        assert row["person"]["name"] == "Mira" and row["person"]["image_path"].startswith("uploads/npcs/")
        assert _memberships(client, h, wid, "npc", npc) == [row]


class TestMemberOrder:
    def test_added_last_and_reordered(self, client):
        h, _, _, _, wid, org = _setup(client)
        ids = [_add(client, h, wid, org, "npc", _npc(client, h, wid, n))["id"] for n in ("Zed", "Ada", "Moe")]
        assert _names(_members(client, h, wid, org)) == ["Zed", "Ada", "Moe"]  # not by name: as added
        url = f"{_orgs(wid)}/{org}/members/order"
        moved = client.put(url, json={"member_ids": [ids[2], ids[0], ids[1]]}, headers=h)
        assert moved.status_code == 200 and _names(moved.json()) == ["Moe", "Zed", "Ada"]
        _add(client, h, wid, org, "npc", _npc(client, h, wid, "Bea"))
        assert _names(_members(client, h, wid, org)) == ["Moe", "Zed", "Ada", "Bea"]

    def test_a_list_that_is_out_of_date_is_refused(self, client):
        h, _, _, _, wid, org = _setup(client)
        a, b = [_add(client, h, wid, org, "npc", _npc(client, h, wid, n))["id"] for n in ("A", "B")]
        for ids in ([a], [a, a], [a, b, b], [a, b + 99], []):
            r = client.put(f"{_orgs(wid)}/{org}/members/order", json={"member_ids": ids}, headers=h)
            assert r.status_code == 409, ids
        assert _names(_members(client, h, wid, org)) == ["A", "B"]


class TestMemberRoles:
    def _writes(self, client, h, base, org, member_id, npc):
        url = f"{base}/{org}/members"
        return [client.post(url, json={"person_type": "npc", "person_id": npc}, headers=h),
                client.put(f"{url}/order", json={"member_ids": [member_id]}, headers=h),
                client.put(f"{url}/{member_id}", json={"role": "Mine"}, headers=h),
                client.delete(f"{url}/{member_id}", headers=h)]

    def test_a_player_never_manages_and_learns_nothing_from_the_refusal(self, client):
        """Also with "Can edit" on both ends: "already a member" would give a secret one away."""
        h, h_p, uid_p, cid, wid, org = _setup(client)
        npc, free = _npc(client, h, wid), _npc(client, h, wid, "Tomas")
        m = _add(client, h, wid, org, "npc", npc, is_secret=True)
        share(client, h, wid, "organization", org, user_id=uid_p, can_edit=True)
        share(client, h, wid, "npc", npc, user_id=uid_p, can_edit=True)
        share(client, h, wid, "npc", free, user_id=uid_p, can_edit=True)
        for base in (_orgs(wid), f"/api/gm/campaigns/{cid}/organizations"):
            refusals = (self._writes(client, h_p, base, org, m["id"], npc)
                        + self._writes(client, h_p, base, org, m["id"] + 99, free))
            assert {r.status_code for r in refusals} == {403}
            assert len({r.text for r in refusals}) == 1
        assert _members(client, h, wid, org) == [m]

    def test_an_outsider_and_no_login_are_refused(self, client):
        h, _, _, _, wid, org = _setup(client)
        h_out, _ = make_user(client, 3)
        npc = _npc(client, h, wid)
        m = _add(client, h, wid, org, "npc", npc)
        for url in (f"{_orgs(wid)}/{org}/members", f"{_orgs(wid)}/memberships/npc/{npc}"):
            assert client.get(url, headers=h_out).status_code == 403
            assert client.get(url).status_code in (401, 403)
        assert {r.status_code for r in self._writes(client, h_out, _orgs(wid), org, m["id"], npc)} == {403}

    def test_never_across_worlds(self, client):
        h, _, _, _, wid, org = _setup(client)
        h_b, _ = make_user(client, 4)
        wid_b = make_world(client, h_b)
        npc, npc_b, org_b = _npc(client, h, wid), _npc(client, h_b, wid_b), _org(client, h_b, wid_b)
        m = _add(client, h, wid, org, "npc", npc)
        # world A's organization, member and NPC through world B's address
        assert {r.status_code for r in self._writes(client, h_b, _orgs(wid_b), org, m["id"], npc_b)} == {404}
        assert client.get(f"{_orgs(wid_b)}/{org}/members", headers=h_b).status_code == 404
        assert client.get(f"{_orgs(wid_b)}/memberships/npc/{npc}", headers=h_b).status_code == 404
        # another world's person cannot join, nor a member be reached through another organization
        for person_type, pid in (("npc", npc), ("character", 999999)):
            r = client.post(f"{_orgs(wid_b)}/{org_b}/members", json={"person_type": person_type, "person_id": pid},
                            headers=h_b)
            assert r.status_code == 404
        other = _org(client, h, wid, "Other")
        assert client.delete(f"{_orgs(wid)}/{other}/members/{m['id']}", headers=h).status_code == 404


class TestMovedCharacter:
    def _move(self, client, h, char, cid):
        r = client.post(f"/api/characters/{char}/move", json={"campaign_id": cid}, headers=h)
        assert r.status_code == 200, r.text
        return r.json()["new_character_id"]

    def test_the_copy_is_the_member_and_the_original_keeps_it_on_its_sheet(self, client):
        h, h_p, uid_p, cid, wid, org = _setup(client)
        beta = make_campaign_in_world(client, h, wid, name="Beta")
        invite_player(client, h, beta, uid_p)
        char = _character(client, h_p, cid)
        _add(client, h, wid, org, "character", char, role="Spy", is_secret=True, gm_note="Doubting")
        _add(client, h, wid, org, "npc", _npc(client, h, wid))
        new = self._move(client, h, char, beta)
        listed = _members(client, h, wid, org)
        assert [(m["person"]["type"], m["person"]["id"]) for m in listed][0] == ("character", new)  # its place is kept
        assert len(listed) == 2
        assert (listed[0]["role"], listed[0]["is_secret"], listed[0]["gm_note"]) == ("Spy", True, "Doubting")
        for sheet in (char, new):
            assert [m["role"] for m in _memberships(client, h, wid, "character", sheet)] == ["Spy"]
        # reordering deals in what is listed
        r = client.put(f"{_orgs(wid)}/{org}/members/order", json={"member_ids": [m["id"] for m in listed[::-1]]}, headers=h)
        assert r.status_code == 200 and [m["id"] for m in r.json()] == [m["id"] for m in listed[::-1]]
        # the copy is deleted: the original is the current version again
        client.delete(f"/api/characters/{new}", headers=h)
        assert char in [m["person"]["id"] for m in _members(client, h, wid, org) if m["person"]["type"] == "character"]

    def test_an_older_version_cannot_join(self, client):
        h, h_p, uid_p, cid, wid, org = _setup(client)
        beta = make_campaign_in_world(client, h, wid, name="Beta")
        char = _character(client, h_p, cid)
        self._move(client, h, char, beta)
        r = client.post(f"{_orgs(wid)}/{org}/members", json={"person_type": "character", "person_id": char}, headers=h)
        assert r.status_code == 400 and "older version" in r.json()["detail"]
