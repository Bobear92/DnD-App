"""An organization's places and events (docs/systems/organizations.md › Places and events), read from the location's and
the event's side. Making and removing them is the starting-point path: the whole matrix is in test_anchors.py.

  - TestBothSides: one link, both pages; unlink and every delete clear it.
  - TestLinkedListFieldRoundTrip: every field written is read back from the reverse list.
  - TestLeakOrganizationLink: what a player may read from either side.
"""
import pytest

from tests.conftest import (
    invite_player, make_campaign, make_campaign_in_world, make_user, make_world, share, world_of,
)

KINDS = ("location", "timeline_event")


class _Linked:
    """An organization linked to one location and one event; players P and Q in the campaign, nothing shared."""

    def __init__(self, client):
        self.client = client
        self.h_gm, _ = make_user(client, 1)
        self.h_p, self.u_p = make_user(client, 2)
        self.cid = make_campaign(client, self.h_gm)
        invite_player(client, self.h_gm, self.cid, self.u_p)
        self.wid = world_of(client, self.h_gm, self.cid)
        self.base = f"/api/gm/worlds/{self.wid}"
        self.org = self.make("organizations", name="The Ashen Hand", org_type="Cult")
        self.piece = {"location": self.make("locations", name="Old Mill"),
                      "timeline_event": self.make("timeline", title="The Founding")}
        self.link = {k: self.link_to(self.org, k, "Headquarters") for k in KINDS}

    def make(self, segment, **body):
        r = self.client.post(f"{self.base}/{segment}", json=body, headers=self.h_gm)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def link_to(self, org, kind, description=None):
        r = self.client.post(f"/api/anchors/organization/{org}/{kind}/existing",
                             json={"content_id": self.piece[kind], "link_description": description}, headers=self.h_gm)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def share(self, kind, content_id, **kwargs):
        share(self.client, self.h_gm, self.wid, kind, content_id, campaign_id=self.cid, **kwargs)

    def from_org(self, h, kind):
        return self.client.get(f"/api/anchors/organization/{self.org}/{kind}", headers=h)

    def from_piece(self, h, kind, base=None):
        return self.client.get(f"{base or self.base}/organizations/linked/{kind}/{self.piece[kind]}", headers=h)


@pytest.fixture
def linked(client):
    return _Linked(client)


@pytest.mark.parametrize("kind", KINDS)
class TestBothSides:
    def test_one_link_shows_on_both_pages_and_unlink_clears_both(self, linked, kind):
        assert [x["content_id"] for x in linked.from_org(linked.h_gm, kind).json()] == [linked.piece[kind]]
        assert [x["organization"]["id"] for x in linked.from_piece(linked.h_gm, kind).json()] == [linked.org]
        url = f"/api/anchors/organization/{linked.org}/{kind}/{linked.link[kind]}"
        assert linked.client.delete(url, headers=linked.h_gm).status_code == 204
        assert linked.from_org(linked.h_gm, kind).json() == linked.from_piece(linked.h_gm, kind).json() == []

    def test_deleting_either_end_clears_the_link(self, linked, kind):
        segment = {"location": "locations", "timeline_event": "timeline"}[kind]
        second = linked.make("organizations", name="Second")
        linked.link_to(second, kind)
        linked.client.delete(f"{linked.base}/organizations/{linked.org}", headers=linked.h_gm)
        assert [x["organization"]["name"] for x in linked.from_piece(linked.h_gm, kind).json()] == ["Second"]
        r = linked.client.delete(f"{linked.base}/{segment}/{linked.piece[kind]}", headers=linked.h_gm)
        assert r.status_code in (200, 204), r.text
        assert linked.client.get(f"/api/anchors/organization/{second}/{kind}", headers=linked.h_gm).json() == []

    def test_listed_by_name(self, linked, kind):
        linked.link_to(linked.make("organizations", name="Aldermen"), kind)
        names = [x["organization"]["name"] for x in linked.from_piece(linked.h_gm, kind).json()]
        assert names == ["Aldermen", "The Ashen Hand"]

    def test_never_across_worlds(self, linked, kind):
        other = make_world(linked.client, linked.h_gm, name="Elsewhere")
        assert linked.from_piece(linked.h_gm, kind, base=f"/api/gm/worlds/{other}").status_code == 404
        foreign = linked.client.post(f"/api/gm/worlds/{other}/organizations", json={"name": "Far"},
                                     headers=linked.h_gm).json()["id"]
        r = linked.client.post(f"/api/anchors/organization/{foreign}/{kind}/existing",
                               json={"content_id": linked.piece[kind]}, headers=linked.h_gm)
        assert r.status_code == 404

    def test_an_unknown_kind_is_refused(self, linked, kind):
        assert linked.client.get(f"{linked.base}/organizations/linked/npc/1", headers=linked.h_gm).status_code == 422


@pytest.mark.parametrize("kind", KINDS)
class TestLinkedListFieldRoundTrip:
    def test_every_field_at_both_addresses(self, linked, kind):
        image = linked.client.post(f"{linked.base}/organizations/{linked.org}/image",
                                   files={"file": ("e.png", b"\x89PNG", "image/png")}, headers=linked.h_gm).json()["image_path"]
        want = {"id": linked.link[kind], "description": "Headquarters", "is_shared": False,
                "organization": {"id": linked.org, "name": "The Ashen Hand", "org_type": "Cult", "image_path": image}}
        for base in (linked.base, f"/api/gm/campaigns/{linked.cid}"):
            assert linked.from_piece(linked.h_gm, kind, base=base).json() == [want]
        linked.share("organization", linked.org)
        assert linked.from_piece(linked.h_gm, kind).json()[0]["is_shared"] is True


@pytest.mark.parametrize("kind", KINDS)
class TestLeakOrganizationLink:
    """A player reads the link only when both ends are shared with them; whatever is left out leaves no trace."""

    def test_both_ends_shared_shows_on_both_sides(self, linked, kind):
        linked.share("organization", linked.org)
        linked.share(kind, linked.piece[kind])
        assert [x["content_id"] for x in linked.from_org(linked.h_p, kind).json()] == [linked.piece[kind]]
        [row] = linked.from_piece(linked.h_p, kind).json()
        assert (row["organization"]["name"], row["is_shared"]) == ("The Ashen Hand", None)

    def test_a_hidden_organization_is_not_named_on_the_piece(self, linked, kind):
        linked.share(kind, linked.piece[kind])
        for base in (linked.base, f"/api/gm/campaigns/{linked.cid}"):
            r = linked.from_piece(linked.h_p, kind, base=base)
            assert r.status_code == 200 and r.json() == []
        assert linked.from_org(linked.h_p, kind).status_code == 403

    def test_a_hidden_piece_is_not_named_on_the_organization(self, linked, kind):
        linked.share("organization", linked.org)
        assert linked.from_org(linked.h_p, kind).json() == []
        r = linked.from_piece(linked.h_p, kind)
        assert r.status_code == 403 and "Ashen" not in r.text

    def test_an_unshared_type_and_emblem_stay_blank(self, linked, kind):
        linked.client.post(f"{linked.base}/organizations/{linked.org}/image",
                           files={"file": ("e.png", b"\x89PNG", "image/png")}, headers=linked.h_gm)
        linked.share("organization", linked.org, sections=[])
        linked.share(kind, linked.piece[kind])
        [row] = linked.from_piece(linked.h_p, kind).json()
        assert row["organization"]["org_type"] is None and row["organization"]["image_path"] is None

    def test_sharing_with_one_campaign_does_not_reach_another(self, linked, kind):
        linked.share("organization", linked.org)
        linked.share(kind, linked.piece[kind])
        h_b, u_b = make_user(linked.client, 5)
        other = make_campaign_in_world(linked.client, linked.h_gm, linked.wid, name="Other")
        invite_player(linked.client, linked.h_gm, other, u_b)
        assert linked.from_piece(h_b, kind).status_code == 403
        h_out, _ = make_user(linked.client, 6)
        assert linked.from_piece(h_out, kind).status_code == 403
        assert linked.from_org(h_out, kind).status_code == 403

    def test_a_reader_without_edit_rights_cannot_link_or_unlink(self, linked, kind):
        linked.share("organization", linked.org)
        linked.share(kind, linked.piece[kind])
        url = f"/api/anchors/organization/{linked.org}/{kind}"
        assert linked.client.post(f"{url}/existing", json={"content_id": linked.piece[kind]},
                                  headers=linked.h_p).status_code == 403
        assert linked.client.delete(f"{url}/{linked.link[kind]}", headers=linked.h_p).status_code == 403
