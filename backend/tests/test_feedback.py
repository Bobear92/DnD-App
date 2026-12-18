"""Feedback-button reports (feedback/, docs/tickets/feedback-button.md T1).

  - TestSubmit: any logged-in user sends one; names resolved on the server; links the sender cannot see are dropped.
  - TestValidation / TestThrottle: kind and message limits (422); 10 an hour per user (429).
  - TestAdminOnly: a GM who is not admin, and a player, get 403 on every admin route; logged-out gets 401/403.
  - TestTriage: list newest first, done hidden by default, PATCH status + note, DELETE.
  - TestOutlivesDeletes: a report survives deleting its campaign and then its world — links NULL, names intact.
  - TestFeedbackListFieldRoundTrip: every field written comes back on the LIST.
  - TestScreenshots (T4): the sender attaches ≤ 3 images (5 MB, images only) to their own report; Delete removes the
    files; they survive the report's world/campaign delete.
  - TestSnapshot (T5): the page's record (character / NPC / location / organization / session) as the sender reads it, never with
    gm_notes / personal_notes; none for a record they cannot see; the list carries only its summary.
"""
import os
from pathlib import Path

import pytest

from auth import rate_limit
from tests.conftest import (
    invite_player, make_admin, make_campaign_in_world, make_user, make_world, share_npc_with_campaign,
    share_with_campaign,
)
from tests.test_characters import CHAR_PAYLOAD

SUBMIT = "/api/feedback"
ADMIN = "/api/admin/feedback"


def _send(client, h, **body):
    return client.post(SUBMIT, json={"kind": "bug", "message": "The sheet broke", **body}, headers=h)


def _sent(client, h, **body) -> int:
    r = _send(client, h, **body)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _admin_row(client, h_admin, report_id, status=None):
    rows = client.get(ADMIN, params={"status": status} if status else None, headers=h_admin).json()
    return next(r for r in rows if r["id"] == report_id)


@pytest.fixture
def table(client):
    """A GM's world + campaign with a player in it and the player's character."""
    h_gm, uid_gm = make_user(client, 1)
    h_p, uid_p = make_user(client, 2)
    wid = make_world(client, h_gm, name="Yaara")
    cid = make_campaign_in_world(client, h_gm, wid, name="Doomed")
    invite_player(client, h_gm, cid, uid_p)
    char = client.post("/api/characters", json={**CHAR_PAYLOAD, "campaign_id": cid}, headers=h_p).json()
    h_admin, _ = make_admin(client)
    return {"h_gm": h_gm, "h_p": h_p, "uid_p": uid_p, "world": wid, "campaign": cid, "character": char["id"],
            "character_name": char["name"], "h_admin": h_admin}


class TestSubmit:
    def test_round_trip_with_names_resolved(self, client, table):
        rid = _sent(client, table["h_p"], world_id=table["world"], campaign_id=table["campaign"],
                    character_id=table["character"], context={"route": "/campaigns/1/characters/2"})
        row = _admin_row(client, table["h_admin"], rid)
        assert row["user_name"] == "user2"
        assert (row["world_name"], row["campaign_name"], row["character_name"]) == (
            "Yaara", "Doomed", table["character_name"])
        assert (row["world_id"], row["campaign_id"], row["character_id"]) == (
            table["world"], table["campaign"], table["character"])
        assert row["status"] == "new" and row["kind"] == "bug"
        assert row["context"] == {"route": "/campaigns/1/characters/2"}

    def test_sender_receipt_has_no_admin_fields(self, client, table):
        body = _send(client, table["h_p"]).json()
        assert set(body) == {"id", "kind", "created_at"}

    def test_no_links_is_fine(self, client, table):
        row = _admin_row(client, table["h_admin"], _sent(client, table["h_p"]))
        assert (row["world_id"], row["campaign_id"], row["character_id"]) == (None, None, None)

    def test_a_character_alone_fills_its_campaign_and_world(self, client, table):
        row = _admin_row(client, table["h_admin"], _sent(client, table["h_p"], character_id=table["character"]))
        assert (row["world_name"], row["campaign_name"]) == ("Yaara", "Doomed")

    def test_links_the_sender_cannot_see_are_dropped(self, client, table):
        h_out, _ = make_user(client, 3)  # in no campaign of this world
        rid = _sent(client, h_out, world_id=table["world"], campaign_id=table["campaign"],
                    character_id=table["character"])
        row = _admin_row(client, table["h_admin"], rid)
        assert (row["world_id"], row["campaign_id"], row["character_id"]) == (None, None, None)
        assert (row["world_name"], row["campaign_name"], row["character_name"]) == (None, None, None)

    def test_a_player_cannot_name_an_unshared_character(self, client, table):
        h_p2, uid_p2 = make_user(client, 4)
        invite_player(client, table["h_gm"], table["campaign"], uid_p2)
        row = _admin_row(client, table["h_admin"], _sent(client, h_p2, character_id=table["character"],
                                                         campaign_id=table["campaign"]))
        assert row["character_id"] is None and row["character_name"] is None
        assert row["campaign_name"] == "Doomed"  # they ARE in the campaign

    def test_missing_ids_are_dropped(self, client, table):
        row = _admin_row(client, table["h_admin"], _sent(client, table["h_p"], world_id=99999, campaign_id=99999,
                                                         character_id=99999))
        assert (row["world_id"], row["campaign_id"], row["character_id"]) == (None, None, None)

    def test_world_comes_from_the_campaign_not_the_client(self, client, table):
        other_world = make_world(client, table["h_gm"], name="Elsewhere")
        row = _admin_row(client, table["h_admin"], _sent(client, table["h_gm"], world_id=other_world,
                                                         campaign_id=table["campaign"]))
        assert row["world_id"] == table["world"] and row["world_name"] == "Yaara"

    def test_logged_out_cannot_send(self, client):
        assert client.post(SUBMIT, json={"kind": "bug", "message": "x"}).status_code in (401, 403)


class TestValidation:
    def test_message_over_5000_is_422(self, client, table):
        assert _send(client, table["h_p"], message="x" * 5001).status_code == 422
        assert _send(client, table["h_p"], message="x" * 5000).status_code == 201

    def test_empty_message_is_422(self, client, table):
        assert _send(client, table["h_p"], message="").status_code == 422

    def test_unknown_kind_is_422(self, client, table):
        assert _send(client, table["h_p"], kind="rant").status_code == 422

    def test_huge_context_is_422(self, client, table):
        assert _send(client, table["h_p"], context={"blob": "x" * 30_000}).status_code == 422


class TestThrottle:
    def test_eleventh_in_an_hour_is_429(self, client, table):
        for _ in range(rate_limit.FEEDBACK.limit):
            assert _send(client, table["h_p"]).status_code == 201
        r = _send(client, table["h_p"])
        assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0
        assert _send(client, table["h_gm"]).status_code == 201  # per user, not global

    def test_a_rejected_report_does_not_count(self, client, table):
        for _ in range(rate_limit.FEEDBACK.limit):
            assert _send(client, table["h_p"], message="").status_code == 422
        assert _send(client, table["h_p"]).status_code == 201


class TestAdminOnly:
    @pytest.mark.parametrize("who", ["h_gm", "h_p"])
    def test_non_admins_get_403_everywhere(self, client, table, who):
        rid = _sent(client, table["h_p"])
        h = table[who]
        assert client.get(ADMIN, headers=h).status_code == 403
        assert client.patch(f"{ADMIN}/{rid}", json={"status": "seen"}, headers=h).status_code == 403
        assert client.delete(f"{ADMIN}/{rid}", headers=h).status_code == 403
        assert _admin_row(client, table["h_admin"], rid)["status"] == "new"  # untouched

    def test_logged_out_is_refused(self, client, table):
        rid = _sent(client, table["h_p"])
        assert client.get(ADMIN).status_code in (401, 403)
        assert client.patch(f"{ADMIN}/{rid}", json={"status": "seen"}).status_code in (401, 403)
        assert client.delete(f"{ADMIN}/{rid}").status_code in (401, 403)


class TestTriage:
    def test_newest_first(self, client, table):
        first, second = _sent(client, table["h_p"]), _sent(client, table["h_p"])
        ids = [r["id"] for r in client.get(ADMIN, headers=table["h_admin"]).json()]
        assert ids.index(second) < ids.index(first)

    def test_done_is_hidden_unless_asked(self, client, table):
        h = table["h_admin"]
        rid = _sent(client, table["h_p"])
        r = client.patch(f"{ADMIN}/{rid}", json={"status": "done", "admin_note": "fixed in 0.7"}, headers=h)
        assert r.status_code == 200 and r.json()["status"] == "done" and r.json()["admin_note"] == "fixed in 0.7"
        assert rid not in [x["id"] for x in client.get(ADMIN, headers=h).json()]
        assert rid in [x["id"] for x in client.get(ADMIN, params={"status": "done"}, headers=h).json()]

    def test_status_filter(self, client, table):
        h = table["h_admin"]
        seen, new = _sent(client, table["h_p"]), _sent(client, table["h_p"])
        client.patch(f"{ADMIN}/{seen}", json={"status": "seen"}, headers=h)
        assert [x["id"] for x in client.get(ADMIN, params={"status": "seen"}, headers=h).json()] == [seen]
        assert [x["id"] for x in client.get(ADMIN, params={"status": "new"}, headers=h).json()] == [new]

    def test_note_alone_keeps_the_status(self, client, table):
        rid = _sent(client, table["h_p"])
        r = client.patch(f"{ADMIN}/{rid}", json={"admin_note": "repro'd"}, headers=table["h_admin"])
        assert r.json()["status"] == "new" and r.json()["admin_note"] == "repro'd"

    def test_bad_status_is_422(self, client, table):
        rid = _sent(client, table["h_p"])
        assert client.patch(f"{ADMIN}/{rid}", json={"status": "gone"}, headers=table["h_admin"]).status_code == 422
        assert client.get(ADMIN, params={"status": "gone"}, headers=table["h_admin"]).status_code == 422

    def test_delete(self, client, table):
        h = table["h_admin"]
        rid = _sent(client, table["h_p"])
        assert client.delete(f"{ADMIN}/{rid}", headers=h).status_code == 204
        assert rid not in [x["id"] for x in client.get(ADMIN, headers=h).json()]
        assert client.delete(f"{ADMIN}/{rid}", headers=h).status_code == 404
        assert client.patch(f"{ADMIN}/{rid}", json={"status": "seen"}, headers=h).status_code == 404


class TestOutlivesDeletes:
    def test_campaign_then_world_delete_keeps_the_report(self, client, table):
        rid = _sent(client, table["h_p"], campaign_id=table["campaign"], character_id=table["character"])
        h_gm, h = table["h_gm"], table["h_admin"]
        assert client.delete(f"/api/gm/campaigns/{table['campaign']}", params={"confirm_name": "Doomed"},
                             headers=h_gm).status_code == 204
        row = _admin_row(client, h, rid)
        assert (row["campaign_id"], row["character_id"], row["world_id"]) == (None, None, table["world"])
        assert client.delete(f"/api/gm/worlds/{table['world']}", params={"confirm_name": "Yaara"},
                             headers=h_gm).status_code == 204
        row = _admin_row(client, h, rid)
        assert (row["world_id"], row["campaign_id"], row["character_id"]) == (None, None, None)
        assert (row["world_name"], row["campaign_name"], row["character_name"]) == (
            "Yaara", "Doomed", table["character_name"])
        assert row["message"] == "The sheet broke"


class TestFeedbackListFieldRoundTrip:
    def test_every_written_field_comes_back_on_the_list(self, client, table):
        h = table["h_admin"]
        rid = _sent(client, table["h_p"], kind="suggestion", message="Add dark mode",
                    world_id=table["world"], campaign_id=table["campaign"], character_id=table["character"],
                    context={"route": "/x", "viewport": [1280, 800], "version": "abc123"})
        client.patch(f"{ADMIN}/{rid}", json={"status": "seen", "admin_note": "nice"}, headers=h)
        row = _admin_row(client, h, rid)
        expected = {
            "kind": "suggestion", "message": "Add dark mode", "status": "seen", "admin_note": "nice",
            "user_id": table["uid_p"], "user_name": "user2",
            "world_id": table["world"], "world_name": "Yaara",
            "campaign_id": table["campaign"], "campaign_name": "Doomed",
            "character_id": table["character"], "character_name": table["character_name"],
            "context": {"route": "/x", "viewport": [1280, 800], "version": "abc123"},
        }
        assert {k: row[k] for k in expected} == expected
        assert row["created_at"] and row["updated_at"]


UPLOADS = Path(os.environ["UPLOADS_DIR"])
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


def _attach(client, h, rid, *, data=PNG, name="shot.png", ctype="image/png"):
    return client.post(f"{SUBMIT}/{rid}/screenshots", files={"file": (name, data, ctype)}, headers=h)


def _on_disk(key: str) -> bool:
    return (UPLOADS / key[len("uploads/"):]).is_file()


class TestScreenshots:
    def test_attach_up_to_three(self, client, table):
        rid = _sent(client, table["h_p"])
        for n in range(1, 4):
            r = _attach(client, table["h_p"], rid)
            assert r.status_code == 201, r.text
            assert len(r.json()["screenshots"]) == n
        assert _attach(client, table["h_p"], rid).status_code == 400  # the 4th
        keys = _admin_row(client, table["h_admin"], rid)["screenshots"]
        assert len(keys) == 3 and all(k.startswith(f"uploads/feedback/{rid}/") and _on_disk(k) for k in keys)

    def test_only_images(self, client, table):
        rid = _sent(client, table["h_p"])
        assert _attach(client, table["h_p"], rid, name="x.html", ctype="text/html").status_code == 400
        assert _attach(client, table["h_p"], rid, name="x.gif", ctype="image/gif").status_code == 400

    def test_over_5mb_is_refused(self, client, table):
        rid = _sent(client, table["h_p"])
        assert _attach(client, table["h_p"], rid, data=b"0" * (5 * 1024 * 1024 + 1)).status_code == 400
        assert _admin_row(client, table["h_admin"], rid)["screenshots"] == []

    def test_only_the_sender_can_attach(self, client, table):
        rid = _sent(client, table["h_p"])
        assert _attach(client, table["h_gm"], rid).status_code == 404
        assert _attach(client, table["h_admin"], rid).status_code == 404
        assert _attach(client, table["h_p"], 99999).status_code == 404
        assert client.post(f"{SUBMIT}/{rid}/screenshots", files={"file": ("s.png", PNG, "image/png")}
                           ).status_code in (401, 403)

    def test_delete_removes_the_files(self, client, table):
        rid = _sent(client, table["h_p"])
        key = _attach(client, table["h_p"], rid).json()["screenshots"][0]
        assert _on_disk(key)
        assert client.delete(f"{ADMIN}/{rid}", headers=table["h_admin"]).status_code == 204
        assert not _on_disk(key) and not (UPLOADS / "feedback" / str(rid)).exists()

    def test_screenshots_survive_the_world_delete(self, client, table):
        rid = _sent(client, table["h_p"], campaign_id=table["campaign"])
        key = _attach(client, table["h_p"], rid).json()["screenshots"][0]
        h_gm = table["h_gm"]
        assert client.delete(f"/api/gm/campaigns/{table['campaign']}", params={"confirm_name": "Doomed"},
                             headers=h_gm).status_code == 204
        assert client.delete(f"/api/gm/worlds/{table['world']}", params={"confirm_name": "Yaara"},
                             headers=h_gm).status_code == 204
        assert _on_disk(key)
        assert _admin_row(client, table["h_admin"], rid)["screenshots"] == [key]


def _full(client, table, rid):
    r = client.get(f"{ADMIN}/{rid}", headers=table["h_admin"])
    assert r.status_code == 200, r.text
    return r.json()


def _keys_anywhere(value) -> set:
    if isinstance(value, dict):
        return set(value) | set().union(*(_keys_anywhere(v) for v in value.values()))
    if isinstance(value, list):
        return set().union(*(_keys_anywhere(v) for v in value))
    return set()


class TestSnapshot:
    def test_character_snapshot_strips_private_notes_even_for_the_gm(self, client, table):
        cid = table["character"]
        assert client.put(f"/api/characters/{cid}", json={"personal_notes": "my secret",
                                                          "character_data": {"note": {"gm_notes": "deep"}}},
                          headers=table["h_p"]).status_code == 200
        assert client.put(f"/api/characters/{cid}", json={"gm_notes": "gm secret"},
                          headers=table["h_gm"]).status_code == 200
        for h in (table["h_gm"], table["h_p"]):
            snap = _full(client, table, _sent(client, h, campaign_id=table["campaign"], character_id=cid))["snapshot"]
            assert (snap["type"], snap["id"], snap["name"]) == ("character", cid, table["character_name"])
            assert snap["data"]["character_data"]["note"] == {}
            assert not _keys_anywhere(snap) & {"gm_notes", "personal_notes"}
            assert "my secret" not in str(snap) and "gm secret" not in str(snap)

    def test_no_snapshot_of_a_character_they_cannot_see(self, client, table):
        h_p2, uid_p2 = make_user(client, 4)
        invite_player(client, table["h_gm"], table["campaign"], uid_p2)
        row = _full(client, table, _sent(client, h_p2, campaign_id=table["campaign"],
                                         character_id=table["character"]))
        assert row["snapshot"] is None and row["character_id"] is None

    def test_npc_snapshot_only_when_shared(self, client, table):
        npc = client.post("/api/gm/campaigns/npcs", json={"campaign_id": table["campaign"], "name": "Captain Vey",
                                                          "race": "Elf", "gm_notes": "traitor"}, headers=table["h_gm"]).json()["id"]
        hidden = _full(client, table, _sent(client, table["h_p"], campaign_id=table["campaign"], npc_id=npc))
        assert hidden["snapshot"] is None
        share_npc_with_campaign(client, table["h_gm"], npc, table["campaign"])
        snap = _full(client, table, _sent(client, table["h_p"], campaign_id=table["campaign"], npc_id=npc))["snapshot"]
        assert (snap["type"], snap["id"], snap["name"]) == ("npc", npc, "Captain Vey")
        gm_snap = _full(client, table, _sent(client, table["h_gm"], campaign_id=table["campaign"],
                                             npc_id=npc))["snapshot"]
        assert "traitor" not in str(gm_snap) and "gm_notes" not in _keys_anywhere(gm_snap)

    def test_location_snapshot_reads_in_the_reports_world(self, client, table):
        loc = client.post(f"/api/gm/worlds/{table['world']}/locations", json={"name": "Lair", "gm_notes": "trap"},
                          headers=table["h_gm"]).json()["id"]
        snap = _full(client, table, _sent(client, table["h_gm"], world_id=table["world"],
                                          location_id=loc))["snapshot"]
        assert (snap["type"], snap["name"]) == ("location", "Lair") and "trap" not in str(snap)
        # No world on the report (the sender can see none) → no location snapshot either
        h_out, _ = make_user(client, 5)
        assert _full(client, table, _sent(client, h_out, world_id=table["world"], location_id=loc))["snapshot"] is None

    def test_organization_snapshot_as_the_sender_reads_it(self, client, table):
        org = client.post(f"/api/gm/worlds/{table['world']}/organizations",
                          json={"name": "Ashen Hand", "summary": "Rebels", "goals": "Burn the keep", "gm_notes": "doomed"},
                          headers=table["h_gm"]).json()["id"]
        ids = {"campaign_id": table["campaign"], "organization_id": org}
        assert _full(client, table, _sent(client, table["h_p"], **ids))["snapshot"] is None  # not shared yet
        share_with_campaign(client, table["h_gm"], "organization", org, table["campaign"], sections=["details"])
        snap = _full(client, table, _sent(client, table["h_p"], **ids))["snapshot"]
        assert (snap["type"], snap["id"], snap["name"]) == ("organization", org, "Ashen Hand")
        assert snap["data"]["summary"] == "Rebels" and "Burn the keep" not in str(snap)
        gm_snap = _full(client, table, _sent(client, table["h_gm"], **ids))["snapshot"]
        assert gm_snap["data"]["goals"] == "Burn the keep"
        assert "doomed" not in str(gm_snap) and "gm_notes" not in _keys_anywhere(gm_snap)

    def test_session_snapshot(self, client, table):
        s = client.post(f"/api/gm/campaigns/{table['campaign']}/sessions",
                        json={"title": "S1", "gm_notes": "ambush", "share_with_campaign": True},
                        headers=table["h_gm"]).json()["id"]
        snap = _full(client, table, _sent(client, table["h_p"], campaign_id=table["campaign"],
                                          session_id=s))["snapshot"]
        assert (snap["type"], snap["id"], snap["name"]) == ("session", s, "S1") and "ambush" not in str(snap)

    def test_the_page_record_wins_over_the_character(self, client, table):
        loc = client.post(f"/api/gm/worlds/{table['world']}/locations", json={"name": "Lair"},
                          headers=table["h_gm"]).json()["id"]
        share_with_campaign(client, table["h_gm"], "location", loc, table["campaign"])
        snap = _full(client, table, _sent(client, table["h_p"], campaign_id=table["campaign"],
                                          character_id=table["character"], location_id=loc))["snapshot"]
        assert snap["type"] == "location"

    def test_list_carries_the_summary_not_the_data(self, client, table):
        rid = _sent(client, table["h_p"], character_id=table["character"])
        row = _admin_row(client, table["h_admin"], rid)
        assert "snapshot" not in row
        assert row["snapshot_summary"] == {"type": "character", "id": table["character"],
                                           "name": table["character_name"]}
        assert _admin_row(client, table["h_admin"], _sent(client, table["h_p"]))["snapshot_summary"] is None

    def test_get_one_is_admin_only(self, client, table):
        rid = _sent(client, table["h_p"])
        for h in (table["h_gm"], table["h_p"]):
            assert client.get(f"{ADMIN}/{rid}", headers=h).status_code == 403
        assert client.get(f"{ADMIN}/99999", headers=table["h_admin"]).status_code == 404
