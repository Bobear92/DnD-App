"""Organizations (docs/systems/organizations.md): world content like NPCs and locations.

  - TestOrganizationCrud: the GM makes, edits, lists and deletes them; validation.
  - TestOrganizationListFieldRoundTrip: every field written is read back from the LIST.
  - TestOrganizationRoles: who may read and write, through both addresses, and never across worlds.
  - TestOrganizationSharing: nothing is shared until the GM shares it; a section at a time.
  - TestOrganizationPlayerEdits: a player with "Can edit" changes only what they can see.
  - TestOrganizationHistory: versions, restore, and what a delete leaves.
  - TestOrganizationEmblem: upload, replace, remove, who may.
(What a player must never see is in test_security_leaks.py TestLeakOrganization.)
"""
import io
import os
from pathlib import Path

import pytest

from tests.conftest import invite_player, make_campaign, make_campaign_in_world, make_user, make_world, share, world_of

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 20
UPLOADS = Path(os.environ["UPLOADS_DIR"])

FULL = {
    "name": "The Ashen Hand", "org_type": "Resistance", "status": "secret", "summary": "They want the crown gone.",
    "description": "Cells of five.", "goals": "Free the city", "beliefs": "No kings", "methods": "Sabotage",
    "gm_notes": "Led by the duke",
}


def _base(cid):
    return f"/api/gm/campaigns/{cid}/organizations"


def _create(client, h, cid, **fields):
    r = client.post(_base(cid), json={"name": "The Council", **fields}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _setup(client):
    """A GM, a player of their campaign, and the world: (h_gm, h_p, uid_p, cid, wid)."""
    h_gm, _ = make_user(client, 1)
    h_p, uid_p = make_user(client, 2)
    cid = make_campaign(client, h_gm)
    invite_player(client, h_gm, cid, uid_p)
    return h_gm, h_p, uid_p, cid, world_of(client, h_gm, cid)


def _upload(client, h, url, data=PNG, mime="image/png"):
    return client.post(f"{url}/image", files={"file": ("e.png", io.BytesIO(data), mime)}, headers=h)


class TestOrganizationCrud:
    def test_create_read_update_delete(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        org = _create(client, h, cid, **FULL)
        assert {k: org[k] for k in FULL} == FULL
        assert org["is_shared"] is False and org["can_edit"] is True and org["editable_fields"] is None
        url = f"{_base(cid)}/{org['id']}"
        updated = client.put(url, json={"status": "disbanded", "goals": None}, headers=h)
        assert updated.status_code == 200, updated.text
        assert updated.json()["status"] == "disbanded" and updated.json()["goals"] is None
        assert updated.json()["beliefs"] == "No kings"  # what is not sent is kept
        assert client.delete(url, headers=h).status_code == 200
        assert client.get(url, headers=h).status_code == 404

    def test_only_the_name_is_required(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        org = _create(client, h, cid)
        assert org["org_type"] is None and org["status"] is None

    @pytest.mark.parametrize("bad", [{}, {"name": ""}, {"name": "   "}, {"name": "x" * 201},
                                     {"name": "A", "status": "asleep"}, {"name": "A", "org_type": "x" * 101}])
    def test_create_validation(self, client, bad):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        assert client.post(_base(cid), json=bad, headers=h).status_code == 422

    @pytest.mark.parametrize("name", [None, "", "  "])
    def test_the_name_cannot_be_cleared(self, client, name):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        org = _create(client, h, cid)
        assert client.put(f"{_base(cid)}/{org['id']}", json={"name": name}, headers=h).status_code == 422

    def test_list_is_sorted_by_name(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        for name in ("Watch", "Arcanum", "Guild"):
            _create(client, h, cid, name=name)
        assert [o["name"] for o in client.get(_base(cid), headers=h).json()] == ["Arcanum", "Guild", "Watch"]


class TestOrganizationListFieldRoundTrip:
    def test_every_field_comes_back_in_the_list(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        org = _create(client, h, cid, **FULL)
        assert _upload(client, h, f"{_base(cid)}/{org['id']}").status_code == 200
        [row] = client.get(_base(cid), headers=h).json()
        assert {k: row[k] for k in FULL} == FULL
        assert row["image_path"].startswith("uploads/organizations/")
        assert row["is_shared"] is False and row["revealed_sections"] == ["details", "beliefs", "members"]


class TestOrganizationRoles:
    def test_one_list_for_every_campaign_and_the_world(self, client):
        h, _ = make_user(client, 1)
        wid = make_world(client, h)
        made = client.post(f"/api/gm/worlds/{wid}/organizations", json={"name": "The Council"}, headers=h)
        assert made.status_code == 201, made.text
        for cid in (make_campaign_in_world(client, h, wid, name="North"), make_campaign_in_world(client, h, wid, name="S")):
            assert [o["id"] for o in client.get(_base(cid), headers=h).json()] == [made.json()["id"]]

    def test_a_player_cannot_write(self, client):
        h_gm, h_p, uid_p, cid, wid = _setup(client)
        org = _create(client, h_gm, cid)
        share(client, h_gm, wid, "organization", org["id"], user_id=uid_p)
        url = f"{_base(cid)}/{org['id']}"
        assert client.post(_base(cid), json={"name": "Mine"}, headers=h_p).status_code == 403
        assert client.put(url, json={"name": "Mine"}, headers=h_p).status_code == 403
        assert client.delete(url, headers=h_p).status_code == 403
        assert _upload(client, h_p, url).status_code == 403
        assert client.delete(f"{url}/image", headers=h_p).status_code == 403

    def test_an_outsider_and_no_login_are_refused(self, client):
        h_gm, _, _, cid, wid = _setup(client)
        h_out, _ = make_user(client, 3)
        org = _create(client, h_gm, cid)
        for base in (_base(cid), f"/api/gm/worlds/{wid}/organizations"):
            assert client.get(base, headers=h_out).status_code == 403
            assert client.get(f"{base}/{org['id']}", headers=h_out).status_code == 403
            assert client.get(base).status_code in (401, 403)

    def test_never_reached_through_another_world(self, client):
        """The GM of world B cannot read or change world A's organization by putting its id under their own address."""
        h_a, _ = make_user(client, 1)
        h_b, _ = make_user(client, 2)
        cid_a, cid_b = make_campaign(client, h_a), make_campaign(client, h_b)
        org = _create(client, h_a, cid_a)
        url = f"{_base(cid_b)}/{org['id']}"
        assert client.get(url, headers=h_b).status_code == 404
        assert client.put(url, json={"name": "Mine"}, headers=h_b).status_code == 404
        assert client.delete(url, headers=h_b).status_code == 404
        assert _upload(client, h_b, url).status_code == 404
        assert client.get(f"{_base(cid_a)}/{org['id']}", headers=h_a).json()["name"] == "The Council"


class TestOrganizationSharing:
    def test_starts_hidden_then_shows_one_section(self, client):
        h_gm, h_p, _, cid, wid = _setup(client)
        org = _create(client, h_gm, cid, **FULL)
        url = f"{_base(cid)}/{org['id']}"
        assert client.get(_base(cid), headers=h_p).json() == []
        assert client.get(url, headers=h_p).status_code == 403
        share(client, h_gm, wid, "organization", org["id"], campaign_id=cid, sections=["details"])
        for seen in (client.get(url, headers=h_p).json(), client.get(_base(cid), headers=h_p).json()[0]):
            assert seen["summary"] == FULL["summary"] and seen["org_type"] == "Resistance"
            assert seen["goals"] is seen["beliefs"] is seen["methods"] is seen["gm_notes"] is None
            assert seen["revealed_sections"] == ["details"]
            assert seen["is_shared"] is None and seen["can_edit"] is False
        assert client.get(url, headers=h_gm).json()["is_shared"] is True


class TestOrganizationPlayerEdits:
    def test_only_the_name_and_shared_sections(self, client):
        h_gm, h_p, uid_p, cid, wid = _setup(client)
        org = _create(client, h_gm, cid, **FULL)
        share(client, h_gm, wid, "organization", org["id"], user_id=uid_p, sections=["beliefs"], can_edit=True)
        url = f"{_base(cid)}/{org['id']}"
        seen = client.get(url, headers=h_p).json()
        assert seen["editable_fields"] == ["beliefs", "goals", "methods", "name"]
        assert client.put(url, json={"goals": "Win"}, headers=h_p).status_code == 200
        for refused in ({"summary": "x"}, {"gm_notes": "x"}):
            assert client.put(url, json=refused, headers=h_p).status_code == 403
        assert _upload(client, h_p, url).status_code == 403  # the emblem is part of Details
        assert client.delete(url, headers=h_p).status_code == 403
        # Sending the whole form back never writes a hidden section's blanks over the GM's text.
        form = {k: seen[k] for k in FULL}
        assert client.put(url, json={**form, "goals": "Win twice"}, headers=h_p).status_code == 200
        gm_sees = client.get(url, headers=h_gm).json()
        assert {k: gm_sees[k] for k in FULL} == {**FULL, "goals": "Win twice"}

    def test_the_emblem_with_details_shared(self, client):
        h_gm, h_p, uid_p, cid, wid = _setup(client)
        org = _create(client, h_gm, cid)
        share(client, h_gm, wid, "organization", org["id"], user_id=uid_p, sections=["details"], can_edit=True)
        assert _upload(client, h_p, f"{_base(cid)}/{org['id']}").status_code == 200


class TestOrganizationHistory:
    def test_restore_an_older_version(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        wid = world_of(client, h, cid)
        org = _create(client, h, cid, **FULL)
        url = f"{_base(cid)}/{org['id']}"
        client.put(url, json={"name": "Renamed", "status": "active", "goals": "Changed"}, headers=h)
        history = f"/api/gm/worlds/{wid}/revisions/organization/{org['id']}"
        versions = client.get(history, headers=h).json()
        assert [v["snapshot"]["name"] for v in versions] == ["Renamed", FULL["name"]]
        r = client.post(f"{history}/{versions[1]['id']}/restore", headers=h)
        assert r.status_code == 200, r.text
        now = client.get(url, headers=h).json()
        assert {k: now[k] for k in FULL} == FULL

    def test_delete_takes_grants_and_files_and_keeps_the_text_for_the_gm(self, client):
        from gm.worlds.models import ContentGrant
        from tests.conftest import _SessionLocal
        h_gm, h_p, _, cid, wid = _setup(client)
        org = _create(client, h_gm, cid, **FULL)
        url = f"{_base(cid)}/{org['id']}"
        key = _upload(client, h_gm, url).json()["image_path"]
        share(client, h_gm, wid, "organization", org["id"], campaign_id=cid)
        assert client.delete(url, headers=h_gm).status_code == 200
        assert not (UPLOADS / key.removeprefix("uploads/")).exists()
        with _SessionLocal() as db:
            assert db.query(ContentGrant).filter(ContentGrant.content_type == "organization").count() == 0
        history = f"/api/gm/worlds/{wid}/revisions/organization/{org['id']}"
        assert client.get(history, headers=h_gm).json()[0]["snapshot"]["goals"] == FULL["goals"]
        assert client.get(history, headers=h_p).status_code == 404


class TestOrganizationEmblem:
    def test_upload_replace_remove(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        url = f"{_base(cid)}/{_create(client, h, cid)['id']}"
        first = _upload(client, h, url).json()["image_path"]
        second = _upload(client, h, url).json()["image_path"]
        on_disk = lambda key: (UPLOADS / key.removeprefix("uploads/")).exists()
        assert first != second and not on_disk(first) and on_disk(second)
        assert client.delete(f"{url}/image", headers=h).json()["image_path"] is None
        assert not on_disk(second)

    def test_images_only(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        url = f"{_base(cid)}/{_create(client, h, cid)['id']}"
        assert _upload(client, h, url, b"<html>", "text/html").status_code == 400

    def test_the_emblem_is_not_writable_as_a_field(self, client):
        h, _ = make_user(client, 1)
        cid = make_campaign(client, h)
        url = f"{_base(cid)}/{_create(client, h, cid)['id']}"
        client.put(url, json={"image_path": "uploads/npcs/1/1/stolen.png"}, headers=h)
        assert client.get(url, headers=h).json()["image_path"] is None
