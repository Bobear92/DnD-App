"""The ONE create path from a starting point — gm/worlds/anchors.py (docs/tickets/player-legend-editing.md T3).

A player creates world content only from a starting point they own: their own character or an NPC they can edit. The
matrix (`PAIRS`) runs every case over every starting point × every content type in `ANCHORS`, so a type onboarded in a
later ticket (T4 events, T5 NPCs) is covered by adding its rows — never by a copy of these tests.

The world: the GM; p1 (the starting point's owner / editor) and p2 in campaign C1; p3 only in campaign C2. The
starting point is shared with C1, so p2 sees it (and cannot manage it) and p3 does not.
"""
import pytest

from gm.worlds import anchors
from gm.worlds.visibility import REVEALABLE_TYPES
from tests.conftest import make_campaign, make_campaign_in_world, make_user, invite_player, share, world_of
from tests.test_characters import make_character

PAIRS = [(a, t) for a, spec in anchors.ANCHORS.items() for t in spec.links]
# Each content type's quick-create body and how to read the piece back.
QUICK = {"location": {"name": "Millhaven"}}


def _piece_url(wid, content_type, content_id):
    return {"location": f"/api/gm/worlds/{wid}/locations/{content_id}"}[content_type]


def _create_url(wid, content_type):
    """The GM's own create route for the type."""
    return {"location": f"/api/gm/worlds/{wid}/locations"}[content_type]


class _World:
    def __init__(self, client):
        self.client = client
        self.h_gm, self.u_gm = make_user(client, 1)
        self.h1, self.u1 = make_user(client, 2)
        self.h2, self.u2 = make_user(client, 3)
        self.h3, self.u3 = make_user(client, 4)
        self.c1 = make_campaign(client, self.h_gm)
        self.wid = world_of(client, self.h_gm, self.c1)
        self.c2 = make_campaign_in_world(client, self.h_gm, self.wid)
        invite_player(client, self.h_gm, self.c1, self.u1)
        invite_player(client, self.h_gm, self.c1, self.u2)
        invite_player(client, self.h_gm, self.c2, self.u3)

    def starting_point(self, anchor_type, shared=True):
        """A starting point p1 may manage, shared (all of it) with C1 when `shared`."""
        if anchor_type == "character":
            anchor_id = make_character(self.client, self.h1, self.c1)
        else:
            anchor_id = self.client.post("/api/gm/campaigns/npcs", json={
                "world_id": self.wid, "name": "Legend", "race": "Elf"}, headers=self.h_gm).json()["id"]
            share(self.client, self.h_gm, self.wid, "npc", anchor_id, user_id=self.u1, can_edit=True)
        if shared:
            self.share_anchor(anchor_type, anchor_id)
        return anchor_id

    def share_anchor(self, anchor_type, anchor_id):
        share(self.client, self.h_gm, self.wid, anchor_type, anchor_id, campaign_id=self.c1)

    def create(self, h, anchor_type, anchor_id, content_type, body=None, link_description="Born here"):
        return self.client.post(f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}",
                                json={**(body or QUICK[content_type]), "link_description": link_description},
                                headers=h)

    def links(self, h, anchor_type, anchor_id, content_type):
        return self.client.get(f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}", headers=h)


@pytest.fixture
def world(client):
    return _World(client)


class TestRegistry:
    def test_every_anchor_links_every_creatable_type(self):
        """A content type is onboarded for every starting point at once — never for one of them."""
        for anchor_type, spec in anchors.ANCHORS.items():
            assert set(spec.links) == set(anchors.CREATABLE), anchor_type
            for content_type, link in spec.links.items():
                # A player removes only their own links, so every link table must record who made it.
                assert link.creator_col and hasattr(link.model, link.creator_col), (anchor_type, content_type)
        for content_type, creatable in anchors.CREATABLE.items():
            assert creatable.delete is not None, content_type

    def test_every_creatable_type_is_player_editable_with_its_quick_fields(self):
        for content_type, creatable in anchors.CREATABLE.items():
            spec = REVEALABLE_TYPES[content_type]
            assert spec.player_editable, content_type
            assert creatable.name_field in spec.player_piece_fields
            for field in creatable.quick_fields:
                assert hasattr(spec.model, field), (content_type, field)
            assert hasattr(spec.model, "created_by_user_id"), content_type

    def test_every_creatable_type_has_a_matrix_body(self):
        assert set(QUICK) == set(anchors.CREATABLE)

    def test_starting_points_are_revealable_types(self):
        """Their sharing is read through grants, so each must be a registry type."""
        assert set(anchors.ANCHORS) <= set(REVEALABLE_TYPES)


@pytest.mark.parametrize("anchor_type,content_type", PAIRS)
class TestCreateMatrix:
    def test_no_right_on_the_starting_point_is_403(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        assert world.create(world.h2, anchor_type, anchor_id, content_type).status_code == 403
        assert world.create(world.h3, anchor_type, anchor_id, content_type).status_code == 403

    def test_the_creator_gets_edit_rights(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        made = world.create(world.h1, anchor_type, anchor_id, content_type)
        assert made.status_code == 201, made.text
        assert made.json()["can_edit"] is True and made.json()["can_unlink"] is True
        piece = world.client.get(_piece_url(world.wid, content_type, made.json()["content_id"]), headers=world.h1).json()
        assert piece["can_edit"] is True and piece["can_delete"] is True

    def test_shared_like_the_starting_point_and_with_no_one_else(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        cid = world.create(world.h1, anchor_type, anchor_id, content_type).json()["content_id"]
        url = _piece_url(world.wid, content_type, cid)
        seen = world.client.get(url, headers=world.h2)
        assert seen.status_code == 200
        assert seen.json()["can_edit"] is False  # edit rights are never copied
        assert set(seen.json()["revealed_sections"]) == set(REVEALABLE_TYPES[content_type].sections)
        assert world.client.get(url, headers=world.h3).status_code == 403

    def test_sharing_is_copied_once_not_kept_in_step(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type, shared=False)
        cid = world.create(world.h1, anchor_type, anchor_id, content_type).json()["content_id"]
        world.share_anchor(anchor_type, anchor_id)
        assert world.client.get(_piece_url(world.wid, content_type, cid), headers=world.h2).status_code == 403

    def test_the_link_exists_and_lists_for_whoever_sees_the_starting_point(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        made = world.create(world.h1, anchor_type, anchor_id, content_type).json()
        for h in (world.h1, world.h2, world.h_gm):
            listed = world.links(h, anchor_type, anchor_id, content_type).json()
            assert [(x["content_id"], x["description"]) for x in listed] == [(made["content_id"], "Born here")]
        assert world.links(world.h2, anchor_type, anchor_id, content_type).json()[0]["can_unlink"] is False
        assert world.links(world.h3, anchor_type, anchor_id, content_type).status_code == 403

    def test_a_first_revision_is_written(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        cid = world.create(world.h1, anchor_type, anchor_id, content_type).json()["content_id"]
        history = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/{content_type}/{cid}", headers=world.h_gm)
        assert [r["editor_user_id"] for r in history.json()] == [world.u1]

    def test_the_gm_may_create_from_it_and_gets_no_grant(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        made = world.create(world.h_gm, anchor_type, anchor_id, content_type)
        assert made.status_code == 201, made.text
        url = _piece_url(world.wid, content_type, made.json()["content_id"])
        assert world.client.get(url, headers=world.h2).status_code == 200  # still shared like the starting point
        assert world.client.get(url, headers=world.h1).json()["can_edit"] is False

    def test_a_quick_create_needs_its_fields(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        empty = {k: "  " for k in anchors.CREATABLE[content_type].quick_fields}
        assert world.create(world.h1, anchor_type, anchor_id, content_type, body=empty).status_code == 400

    def test_link_an_invisible_piece_is_403(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        hidden = world.client.post(_create_url(world.wid, content_type), json=QUICK[content_type],
                                   headers=world.h_gm).json()["id"]  # the GM's, shared with no one
        resp = world.client.post(f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}/existing",
                                 json={"content_id": hidden}, headers=world.h1)
        assert resp.status_code == 403

    def test_linking_an_existing_piece_grants_no_edit_rights(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        gm_piece = world.create(world.h_gm, anchor_type, anchor_id, content_type).json()["content_id"]
        other = world.starting_point(anchor_type)
        linked = world.client.post(f"/api/anchors/{anchor_type}/{other}/{content_type}/existing",
                                   json={"content_id": gm_piece, "link_description": "Visited"}, headers=world.h1)
        assert linked.status_code == 201, linked.text
        assert linked.json()["can_edit"] is False
        put = world.client.put(_piece_url(world.wid, content_type, gm_piece), json={"name": "Mine"}, headers=world.h1)
        assert put.status_code == 403
        dup = world.client.post(f"/api/anchors/{anchor_type}/{other}/{content_type}/existing",
                                json={"content_id": gm_piece}, headers=world.h1)
        assert dup.status_code == 409

    def test_delete_by_its_creator_or_the_gm_only(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        cid = world.create(world.h1, anchor_type, anchor_id, content_type).json()["content_id"]
        url = _piece_url(world.wid, content_type, cid)
        assert world.client.get(url, headers=world.h2).json()["can_delete"] is False
        assert world.client.delete(url, headers=world.h2).status_code == 403
        assert world.client.delete(url, headers=world.h1).status_code == 200
        # A real delete: the link goes; its last text stays in the history, which the GM still reads.
        assert world.links(world.h1, anchor_type, anchor_id, content_type).json() == []
        history = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/{content_type}/{cid}", headers=world.h_gm)
        assert history.status_code == 200 and len(history.json()) == 1

    def test_a_gm_unlink_keeps_the_piece(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        made = world.create(world.h1, anchor_type, anchor_id, content_type).json()
        base = f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}"
        assert world.client.delete(f"{base}/{made['id']}", headers=world.h2).status_code == 403
        assert world.client.delete(f"{base}/{made['id']}", headers=world.h_gm).status_code == 204
        assert world.links(world.h1, anchor_type, anchor_id, content_type).json() == []
        assert world.client.get(_piece_url(world.wid, content_type, made["content_id"]),
                                headers=world.h1).status_code == 200

    def test_a_player_removing_their_untouched_piece_deletes_it(self, world, anchor_type, content_type):
        """Robert, 2026-12-11: their own link to a piece only they have worked on — removing it deletes the piece."""
        anchor_id = world.starting_point(anchor_type)
        made = world.create(world.h1, anchor_type, anchor_id, content_type).json()
        assert made["unlink_deletes"] is True
        world.client.put(_piece_url(world.wid, content_type, made["content_id"]), json={"name": "Renamed"},
                         headers=world.h1)  # their own edit never blocks it
        base = f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}"
        assert world.client.delete(f"{base}/{made['id']}", headers=world.h1).status_code == 204
        assert world.links(world.h1, anchor_type, anchor_id, content_type).json() == []
        assert world.client.get(_piece_url(world.wid, content_type, made["content_id"]),
                                headers=world.h_gm).status_code == 404

    def test_once_someone_else_edits_it_the_link_stays(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        made = world.create(world.h1, anchor_type, anchor_id, content_type).json()
        world.client.put(_piece_url(world.wid, content_type, made["content_id"]), json={"gm_notes": "Mine"},
                         headers=world.h_gm)
        listed = world.links(world.h1, anchor_type, anchor_id, content_type).json()[0]
        assert (listed["can_unlink"], listed["unlink_deletes"]) == (False, False)
        base = f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}"
        resp = world.client.delete(f"{base}/{made['id']}", headers=world.h1)
        assert resp.status_code == 403 and resp.json()["detail"].startswith("This link stays")
        assert len(world.links(world.h1, anchor_type, anchor_id, content_type).json()) == 1

    def test_a_link_to_someone_elses_piece_stays(self, world, anchor_type, content_type):
        """Linked by the player themselves, but the piece is the GM's: the link stays on their sheet / legend."""
        anchor_id = world.starting_point(anchor_type)
        gm_piece = world.client.post(_create_url(world.wid, content_type), json=QUICK[content_type],
                                     headers=world.h_gm).json()["id"]
        share(world.client, world.h_gm, world.wid, content_type, gm_piece, user_id=world.u1)
        linked = world.client.post(f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}/existing",
                                   json={"content_id": gm_piece}, headers=world.h1).json()
        assert linked["can_unlink"] is False
        base = f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}"
        assert world.client.delete(f"{base}/{linked['id']}", headers=world.h1).status_code == 403
        assert world.client.get(_piece_url(world.wid, content_type, gm_piece), headers=world.h_gm).status_code == 200


class TestStartingPointRules:
    def test_a_frozen_character_is_403(self, world):
        char = world.starting_point("character")
        world.client.put(f"/api/characters/{char}", json={"is_frozen": True}, headers=world.h_gm)
        assert world.create(world.h1, "character", char, "location").status_code == 403

    def test_an_ended_campaign_is_403(self, world):
        char = world.starting_point("character")
        world.client.put(f"/api/gm/campaigns/{world.c1}", json={"status": "ended"}, headers=world.h_gm)
        assert world.create(world.h1, "character", char, "location").status_code == 403

    def test_the_owner_sees_what_the_gm_made_from_their_sheet(self, world):
        char = world.starting_point("character", shared=False)
        cid = world.create(world.h_gm, "character", char, "location").json()["content_id"]
        assert world.client.get(_piece_url(world.wid, "location", cid), headers=world.h1).status_code == 200
        assert world.client.get(_piece_url(world.wid, "location", cid), headers=world.h2).status_code == 403

    def test_a_player_never_removes_a_link_the_gm_made(self, world):
        for anchor_type in anchors.ANCHORS:
            anchor_id = world.starting_point(anchor_type)
            gm_link = world.create(world.h_gm, anchor_type, anchor_id, "location").json()
            own = world.create(world.h1, anchor_type, anchor_id, "location").json()
            assert gm_link["can_unlink"] is True  # the GM's own reading
            listed = {x["id"]: x["can_unlink"] for x in world.links(world.h1, anchor_type, anchor_id, "location").json()}
            assert listed == {gm_link["id"]: False, own["id"]: True}, anchor_type
            base = f"/api/anchors/{anchor_type}/{anchor_id}/location"
            assert world.client.delete(f"{base}/{gm_link['id']}", headers=world.h1).status_code == 403
            assert world.client.delete(f"{base}/{own['id']}", headers=world.h1).status_code == 204

    def test_an_npc_link_is_the_location_npc_row(self, world):
        """From an NPC, the link is the existing location ↔ NPC link: the location's page lists the legend."""
        npc = world.starting_point("npc")
        cid = world.create(world.h1, "npc", npc, "location").json()["content_id"]
        npcs = world.client.get(f"/api/gm/worlds/{world.wid}/locations/{cid}/npcs", headers=world.h1).json()
        assert [(n["npc_id"], n["description"]) for n in npcs] == [(npc, "Born here")]

    def test_unknown_starting_point_or_type_is_404(self, world):
        char = world.starting_point("character")
        assert world.create(world.h1, "spell", char, "location").status_code == 404
        resp = world.client.post(f"/api/anchors/character/{char}/session", json={"name": "x"}, headers=world.h1)
        assert resp.status_code == 404

    def test_a_moved_copy_keeps_its_location_links(self, world):
        char = world.starting_point("character")
        made = world.create(world.h1, "character", char, "location").json()
        invite_player(world.client, world.h_gm, world.c2, world.u1)
        moved = world.client.post(f"/api/characters/{char}/move", json={"campaign_id": world.c2},
                                  headers=world.h_gm).json()
        copy = moved["new_character_id"]
        listed = world.links(world.h1, "character", copy, "location").json()
        assert [x["content_id"] for x in listed] == [made["content_id"]]


class TestLocationEditHistory:
    def test_the_creator_edits_only_the_visible_sections_and_not_the_tree(self, world):
        char = world.starting_point("character")
        cid = world.create(world.h1, "character", char, "location").json()["content_id"]
        url = _piece_url(world.wid, "location", cid)
        ok = world.client.put(url, json={"name": "Millhaven Vale", "history": "Founded by elves"}, headers=world.h1)
        assert ok.status_code == 200, ok.text
        assert ok.json()["history"] == "Founded by elves"
        for body in ({"gm_notes": "x"}, {"is_unknown": True}, {"parent_location_id": cid}):
            assert world.client.put(url, json=body, headers=world.h1).status_code == 403, body

    def test_every_save_is_a_revision_the_gm_included(self, world):
        char = world.starting_point("character")
        cid = world.create(world.h1, "character", char, "location").json()["content_id"]
        url = _piece_url(world.wid, "location", cid)
        world.client.put(url, json={"history": "Old"}, headers=world.h1)
        world.client.put(url, json={"gm_notes": "Secret"}, headers=world.h_gm)
        history = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/location/{cid}", headers=world.h_gm).json()
        assert [r["editor_user_id"] for r in history] == [world.u_gm, world.u1, world.u1]  # newest first
        # The player reads the history without the GM's notes.
        mine = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/location/{cid}", headers=world.h1).json()
        assert all(r["snapshot"]["gm_notes"] is None for r in mine)

    def test_a_gm_created_location_starts_its_history(self, world):
        made = world.client.post(f"/api/gm/worlds/{world.wid}/locations", json={"name": "Town"}, headers=world.h_gm)
        history = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/location/{made.json()['id']}",
                                   headers=world.h_gm).json()
        assert len(history) == 1

    def test_an_unplaced_player_location_is_unsorted_for_the_gm(self, world):
        char = world.starting_point("character")
        cid = world.create(world.h1, "character", char, "location").json()["content_id"]
        gm = world.client.get(_piece_url(world.wid, "location", cid), headers=world.h_gm).json()
        assert (gm["parent_location_id"], gm["is_top_level"], gm["is_unknown"]) == (None, False, False)
        assert gm["can_edit"] is True and gm["can_delete"] is True


class TestPlayerDeleteIsBlockedOnceSomeoneElseEdits:
    """Robert, 2026-12-11: a player deletes what they made only until someone else — the GM or another player — has
    changed it. Their own saves never block it."""

    def _made(self, world):
        char = world.starting_point("character")
        cid = world.create(world.h1, "character", char, "location").json()["content_id"]
        return cid, _piece_url(world.wid, "location", cid)

    def _assert_blocked(self, world, url):
        assert world.client.get(url, headers=world.h1).json()["can_delete"] is False
        resp = world.client.delete(url, headers=world.h1)
        assert resp.status_code == 403 and "ask the GM" in resp.json()["detail"]
        # The GM still may.
        assert world.client.delete(url, headers=world.h_gm).status_code == 200

    def test_their_own_saves_do_not_block_it(self, world):
        _, url = self._made(world)
        world.client.put(url, json={"history": "Mine"}, headers=world.h1)
        world.client.put(url, json={"rumors": "Still mine"}, headers=world.h1)
        assert world.client.get(url, headers=world.h1).json()["can_delete"] is True
        assert world.client.delete(url, headers=world.h1).status_code == 200

    def test_a_gm_save_blocks_it(self, world):
        _, url = self._made(world)
        assert world.client.put(url, json={"gm_notes": "Mine now"}, headers=world.h_gm).status_code == 200
        self._assert_blocked(world, url)

    def test_another_players_save_blocks_it(self, world):
        cid, url = self._made(world)
        share(world.client, world.h_gm, world.wid, "location", cid, user_id=world.u2, can_edit=True)
        assert world.client.put(url, json={"history": "Theirs"}, headers=world.h2).status_code == 200
        self._assert_blocked(world, url)

    def test_a_gm_map_blocks_it(self, world):
        import io
        from tests.test_security_leaks import TINY_PNG
        cid, url = self._made(world)
        up = world.client.post(f"{url}/maps", data={"name": "Plan"},
                               files={"file": ("m.png", io.BytesIO(TINY_PNG), "image/png")}, headers=world.h_gm)
        assert up.status_code in (200, 201), up.text
        self._assert_blocked(world, url)

    def test_a_restore_by_the_gm_blocks_it(self, world):
        cid, url = self._made(world)
        world.client.put(url, json={"history": "v2"}, headers=world.h1)
        history = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/location/{cid}", headers=world.h_gm).json()
        oldest = history[-1]["id"]
        restore = world.client.post(f"/api/gm/worlds/{world.wid}/revisions/location/{cid}/{oldest}/restore",
                                    headers=world.h_gm)
        assert restore.status_code == 200, restore.text
        self._assert_blocked(world, url)


class TestOwnerSeesNoGmOnlyText:
    def test_what_the_gm_made_from_their_sheet_hides_the_gm_notes(self, world):
        """Robert, 2026-12-11: the owner sees what the GM made from their sheet — never what only the GM sees."""
        char = world.starting_point("character", shared=False)
        cid = world.create(world.h_gm, "character", char, "location").json()["content_id"]
        url = _piece_url(world.wid, "location", cid)
        world.client.put(url, json={"gm_notes": "The village hides a cult", "history": "Old"}, headers=world.h_gm)
        seen = world.client.get(url, headers=world.h1).json()
        assert seen["history"] == "Old" and seen["gm_notes"] is None
        mine = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/location/{cid}", headers=world.h1).json()
        assert all(r["snapshot"]["gm_notes"] is None for r in mine)
