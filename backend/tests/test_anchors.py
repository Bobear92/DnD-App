"""The ONE create path from a starting point — gm/worlds/anchors.py (docs/tickets/player-legend-editing.md T3).

A player creates world content only from a starting point they own: their own character, or an NPC or organization
they can edit. The matrix (`PAIRS`) runs every case over every starting point × every content type in `ANCHORS`, so a type onboarded in a
later ticket (T4 events, T5 NPCs) is covered by adding its rows — never by a copy of these tests.

The world: the GM; p1 (the starting point's owner / editor) and p2 in campaign C1; p3 only in campaign C2. The
starting point is shared with C1, so p2 sees it (and cannot manage it) and p3 does not. Its calendar has two eras:
`era` shared with C1 and `hidden_era` shared with no one (an event is dated only in an era the player sees).
"""
import pytest

from gm.worlds import anchors
from gm.worlds.visibility import REVEALABLE_TYPES
from tests.conftest import make_campaign, make_campaign_in_world, make_user, invite_player, share, world_of
from tests.test_characters import make_character

PAIRS = [(a, t) for a, spec in anchors.ANCHORS.items() for t, link in spec.links.items() if not link.create_only]
# (a character's organizations are create-only: TestOrganizationFromTheSheet)
# Each content type's quick-create body (in this world) and how to read the piece back.
QUICK = {
    "location": lambda w: {"name": "Millhaven"},
    "timeline_event": lambda w: {"title": "Born", "era_id": w.era, "year": 12},
    "npc": lambda w: {"name": "Old Mentor"},
    "organization": lambda w: {"name": "The Lantern Crew"},
}
# Where each type lives: its world-scoped segment, or (NPCs) its own routes.
_SEGMENT = {"location": "locations", "timeline_event": "timeline", "npc": None, "organization": "organizations"}
# What the GM's own create route needs beyond the quick fields.
_GM_EXTRA = {"npc": lambda w: {"world_id": w.wid, "race": "Human"}}


def _piece_url(wid, content_type, content_id):
    if _SEGMENT[content_type] is None:
        return f"/api/gm/campaigns/{content_type}s/{content_id}"
    return f"/api/gm/worlds/{wid}/{_SEGMENT[content_type]}/{content_id}"


def _create_url(wid, content_type):
    """The GM's own create route for the type."""
    if _SEGMENT[content_type] is None:
        return f"/api/gm/campaigns/{content_type}s"
    return f"/api/gm/worlds/{wid}/{_SEGMENT[content_type]}"


def _rename(content_type, value):
    return {anchors.CREATABLE[content_type].name_field: value}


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
        cal = f"/api/gm/worlds/{self.wid}/calendar"
        assert client.post(cal, json={"name": "Cal"}, headers=self.h_gm).status_code == 201
        self.era = self._era(cal, "Age of Reckoning", "AR")
        self.hidden_era = self._era(cal, "Hidden Age", "HA")
        share(client, self.h_gm, self.wid, "era", self.era, campaign_id=self.c1)

    def _era(self, cal, name, abbreviation):
        body = {"name": name, "abbreviation": abbreviation, "direction": "ascending"}
        eras = self.client.get(cal, headers=self.h_gm).json()["eras"]
        if eras:  # a later era is anchored to the first
            body.update(anchor_era_id=eras[0]["id"], anchor_era_year=1, anchor_this_year=1)
        r = self.client.post(f"{cal}/eras", json=body, headers=self.h_gm)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def quick(self, content_type):
        return QUICK[content_type](self)

    def gm_body(self, content_type):
        """A body for the GM's own create route (_create_url)."""
        extra = _GM_EXTRA.get(content_type)
        return {**self.quick(content_type), **(extra(self) if extra else {})}

    def starting_point(self, anchor_type, shared=True):
        """A starting point p1 may manage, shared (all of it) with C1 when `shared`."""
        if anchor_type == "character":
            anchor_id = make_character(self.client, self.h1, self.c1)
        else:
            url, body = {
                "npc": ("/api/gm/campaigns/npcs", {"world_id": self.wid, "name": "Legend", "race": "Elf"}),
                "organization": (f"/api/gm/worlds/{self.wid}/organizations", {"name": "The Ashen Hand"}),
            }[anchor_type]
            anchor_id = self.client.post(url, json=body, headers=self.h_gm).json()["id"]
            share(self.client, self.h_gm, self.wid, anchor_type, anchor_id, user_id=self.u1, can_edit=True)
        if shared:
            self.share_anchor(anchor_type, anchor_id)
        return anchor_id

    def share_anchor(self, anchor_type, anchor_id):
        share(self.client, self.h_gm, self.wid, anchor_type, anchor_id, campaign_id=self.c1)

    def create(self, h, anchor_type, anchor_id, content_type, body=None, link_description="Born here"):
        return self.client.post(f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}",
                                json={**(self.quick(content_type) if body is None else body), "link_description": link_description},
                                headers=h)

    def links(self, h, anchor_type, anchor_id, content_type):
        return self.client.get(f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}", headers=h)


@pytest.fixture
def world(client):
    return _World(client)


class TestRegistry:
    def test_every_anchor_links_every_creatable_type(self):
        """A content type is onboarded for every starting point at once — never for one of them. The only way out is
        `linked_elsewhere`, which names where the link lives; a new entry there is a decision, so it is listed here."""
        for anchor_type, spec in anchors.ANCHORS.items():
            assert set(spec.links) | set(spec.linked_elsewhere) == set(anchors.CREATABLE), anchor_type
            assert not set(spec.links) & set(spec.linked_elsewhere), anchor_type
            assert all(len(reason) > 20 for reason in spec.linked_elsewhere.values()), anchor_type
            for content_type, link in spec.links.items():
                # A player removes only their own links, so every link table must record who made it.
                assert link.creator_col and hasattr(link.model, link.creator_col), (anchor_type, content_type)
        assert {a: set(s.linked_elsewhere) for a, s in anchors.ANCHORS.items() if s.linked_elsewhere} == {
            "npc": {"organization"}, "organization": {"npc", "organization"}}
        assert [(a, t) for a, s in anchors.ANCHORS.items() for t, link in s.links.items() if link.create_only] == [
            ("character", "organization")]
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
        assert set(QUICK) == set(_SEGMENT) == set(anchors.CREATABLE)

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
        blank_name = {**world.quick(content_type), **_rename(content_type, "  ")}
        assert world.create(world.h1, anchor_type, anchor_id, content_type, body=blank_name).status_code == 400
        for field in anchors.CREATABLE[content_type].quick_fields:
            missing = {k: v for k, v in world.quick(content_type).items() if k != field}
            assert world.create(world.h1, anchor_type, anchor_id, content_type, body=missing).status_code == 400

    def test_link_an_invisible_piece_is_403(self, world, anchor_type, content_type):
        anchor_id = world.starting_point(anchor_type)
        hidden = world.client.post(_create_url(world.wid, content_type), json=world.gm_body(content_type),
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
        put = world.client.put(_piece_url(world.wid, content_type, gm_piece), json=_rename(content_type, "Mine"),
                               headers=world.h1)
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
        assert world.client.delete(url, headers=world.h1).status_code in (200, 204)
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
        renamed = world.client.put(_piece_url(world.wid, content_type, made["content_id"]),
                                   json=_rename(content_type, "Renamed"), headers=world.h1)
        assert renamed.status_code == 200, renamed.text  # their own edit never blocks it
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
        gm_piece = world.client.post(_create_url(world.wid, content_type), json=world.gm_body(content_type),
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
        """Every starting point × every type (T5: a GM-made relationship on a legend included)."""
        for anchor_type, content_type in PAIRS:
            anchor_id = world.starting_point(anchor_type)
            gm_link = world.create(world.h_gm, anchor_type, anchor_id, content_type).json()
            own = world.create(world.h1, anchor_type, anchor_id, content_type).json()
            assert gm_link["can_unlink"] is True  # the GM's own reading
            listed = {x["id"]: x["can_unlink"]
                      for x in world.links(world.h1, anchor_type, anchor_id, content_type).json()}
            assert listed == {gm_link["id"]: False, own["id"]: True}, (anchor_type, content_type)
            base = f"/api/anchors/{anchor_type}/{anchor_id}/{content_type}"
            assert world.client.delete(f"{base}/{gm_link['id']}", headers=world.h1).status_code == 403
            assert world.client.delete(f"{base}/{own['id']}", headers=world.h1).status_code == 204

    def test_an_npc_link_is_the_location_npc_row(self, world):
        """From an NPC, the link is the existing location ↔ NPC link: the location's page lists the legend."""
        npc = world.starting_point("npc")
        cid = world.create(world.h1, "npc", npc, "location").json()["content_id"]
        npcs = world.client.get(f"/api/gm/worlds/{world.wid}/locations/{cid}/npcs", headers=world.h1).json()
        assert [(n["npc_id"], n["description"]) for n in npcs] == [(npc, "Born here")]

    def test_an_organization_never_takes_an_npc_here(self, world):
        """Its NPCs are members (secret switch, GM only): the starting-point routes must not be a way round that."""
        org = world.starting_point("organization")
        for h in (world.h1, world.h_gm):
            assert world.create(h, "organization", org, "npc").status_code == 404
            assert world.links(h, "organization", org, "npc").status_code == 404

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


class TestEventDating:
    """T4: an event made from a starting point is dated, and a player dates it only in an era shared with them."""

    def test_a_player_cannot_date_it_in_an_unshared_era(self, world):
        for anchor_type in anchors.ANCHORS:
            anchor_id = world.starting_point(anchor_type)
            body = {"title": "Born", "era_id": world.hidden_era, "year": 12}
            resp = world.create(world.h1, anchor_type, anchor_id, "timeline_event", body=body)
            assert resp.status_code == 403, anchor_type
            assert world.links(world.h1, anchor_type, anchor_id, "timeline_event").json() == []

    def test_an_era_of_another_world_is_404(self, world):
        other = make_campaign(world.client, world.h_gm, name="Elsewhere")
        cal = f"/api/gm/campaigns/{other}/calendar"
        world.client.post(cal, json={"name": "Other"}, headers=world.h_gm)
        foreign = world.client.post(f"{cal}/eras", json={"name": "Far", "abbreviation": "FA"},
                                    headers=world.h_gm).json()["id"]
        char = world.starting_point("character")
        body = {"title": "Born", "era_id": foreign, "year": 1}
        assert world.create(world.h_gm, "character", char, "timeline_event", body=body).status_code == 404
        assert world.create(world.h1, "character", char, "timeline_event", body=body).status_code in (403, 404)

    def test_the_list_shows_the_date_in_shared_eras_only(self, world):
        char = world.starting_point("character")
        world.create(world.h1, "character", char, "timeline_event")
        listed = world.links(world.h1, "character", char, "timeline_event")
        assert listed.json()[0]["summary"] == "12 AR"
        assert "HA" not in listed.text and "Hidden Age" not in listed.text
        gm = world.links(world.h_gm, "character", char, "timeline_event").json()[0]["summary"]
        assert "12 AR" in gm and "HA" in gm  # the GM sees every era's label

    def test_the_list_summary_carries_a_loose_date(self, world):
        """'Before 12 AR' on the link card, not a false exact '12 AR' (Robert, 2026-12-17)."""
        char = world.starting_point("character")
        event_id = world.create(world.h1, "character", char, "timeline_event").json()["content_id"]
        resp = world.client.put(f"/api/gm/worlds/{world.wid}/timeline/{event_id}",
                                json={"date_qualifier": "before"}, headers=world.h_gm)
        assert resp.status_code == 200, resp.text
        assert world.links(world.h1, "character", char, "timeline_event").json()[0]["summary"] == "Before 12 AR"

    def test_the_gm_may_date_it_in_any_era_and_the_player_never_sees_that_era(self, world):
        char = world.starting_point("character", shared=False)
        body = {"title": "Omen", "era_id": world.hidden_era, "year": 3}
        made = world.create(world.h_gm, "character", char, "timeline_event", body=body)
        assert made.status_code == 201, made.text
        seen = world.client.get(_piece_url(world.wid, "timeline_event", made.json()["content_id"]), headers=world.h1)
        assert seen.status_code == 200 and seen.json()["era_id"] is None and "Hidden Age" not in seen.text

    def test_the_creator_re_dates_it_only_into_a_shared_era(self, world):
        char = world.starting_point("character")
        cid = world.create(world.h1, "character", char, "timeline_event").json()["content_id"]
        url = _piece_url(world.wid, "timeline_event", cid)
        assert world.client.put(url, json={"era_id": world.hidden_era}, headers=world.h1).status_code == 403
        ok = world.client.put(url, json={"year": 40, "day": 3, "description": "A storm"}, headers=world.h1)
        assert ok.status_code == 200, ok.text
        body = ok.json()
        assert (body["year"], body["day"], body["description"]) == (40, 3, "A storm")
        assert [d["year"] for d in body["era_dates"]] == [40]  # absolute year recomputed
        assert set(body["editable_fields"]) >= {"title", "era_id", "year", "description"}
        assert "gm_notes" not in body["editable_fields"]
        assert world.client.put(url, json={"gm_notes": "x"}, headers=world.h1).status_code == 403

    def test_an_editor_never_re_dates_inside_a_hidden_era(self, world):
        """The era is hidden from them, so the form shows no era: changing the year would move it inside that era."""
        ev = world.client.post(_create_url(world.wid, "timeline_event"),
                               json={"title": "Omen", "era_id": world.hidden_era, "year": 3}, headers=world.h_gm).json()
        share(world.client, world.h_gm, world.wid, "timeline_event", ev["id"], user_id=world.u1, can_edit=True)
        url = _piece_url(world.wid, "timeline_event", ev["id"])
        resp = world.client.put(url, json={"year": 9}, headers=world.h1)
        assert resp.status_code == 403 and "era not shared" in resp.json()["detail"]
        # The rest of the event is still theirs to edit — and sending back the blank era they were shown changes nothing.
        ok = world.client.put(url, json={"title": "The Omen", "era_id": None}, headers=world.h1)
        assert ok.status_code == 200, ok.text
        gm = world.client.get(url, headers=world.h_gm).json()
        assert (gm["title"], gm["era_id"], gm["year"]) == ("The Omen", world.hidden_era, 3)

    def test_every_event_save_is_a_revision(self, world):
        made = world.client.post(_create_url(world.wid, "timeline_event"), json={"title": "War"}, headers=world.h_gm)
        eid = made.json()["id"]
        world.client.put(_piece_url(world.wid, "timeline_event", eid), json={"gm_notes": "x"}, headers=world.h_gm)
        history = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/timeline_event/{eid}", headers=world.h_gm)
        assert len(history.json()) == 2

    def test_an_npc_link_is_the_events_own_npc_link(self, world):
        """From a legend, the link is the event ↔ NPC row: the event lists the legend, the legend lists the event."""
        npc = world.starting_point("npc")
        cid = world.create(world.h1, "npc", npc, "timeline_event").json()["content_id"]
        event = world.client.get(_piece_url(world.wid, "timeline_event", cid), headers=world.h1).json()
        assert [(n["npc_id"], n["description"]) for n in event["npc_links"]] == [(npc, "Born here")]
        listed = world.client.get(f"/api/gm/worlds/{world.wid}/timeline", params={"npc_id": npc}, headers=world.h1)
        assert [e["id"] for e in listed.json()] == [cid]

    def test_the_timeline_list_carries_the_edit_rights(self, world):
        """The Timeline page's Edit / Delete for a player come from the LIST (EventListItem must not drop them)."""
        char = world.starting_point("character")
        cid = world.create(world.h1, "character", char, "timeline_event").json()["content_id"]
        mine = {e["id"]: e for e in world.client.get(f"/api/gm/worlds/{world.wid}/timeline", headers=world.h1).json()}
        assert (mine[cid]["can_edit"], mine[cid]["can_delete"]) == (True, True)
        assert "title" in mine[cid]["editable_fields"]
        theirs = {e["id"]: e for e in world.client.get(f"/api/gm/worlds/{world.wid}/timeline", headers=world.h2).json()}
        assert (theirs[cid]["can_edit"], theirs[cid]["can_delete"]) == (False, False)


class TestEventLinkOrder:
    """Linked events list in timeline order, not by name or when linked (Robert, 2026-12-21)."""

    def _gm_event(self, world, title, **date):
        r = world.client.post(_create_url(world.wid, "timeline_event"), json={"title": title, **date}, headers=world.h_gm)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def _link(self, world, org, event_id):
        r = world.client.post(f"/api/anchors/organization/{org}/timeline_event/existing",
                              json={"content_id": event_id}, headers=world.h_gm)
        assert r.status_code == 201, r.text

    def test_earliest_first_and_undated_last(self, world):
        org = world.starting_point("organization")
        for title, date in (("Alpha", {"era_id": world.era, "year": 50}), ("Aardvark", {}),
                            ("Zeta", {"era_id": world.era, "year": 1}),
                            ("Middle", {"era_id": world.era, "year": 10})):
            self._link(world, org, self._gm_event(world, title, **date))
        names = [link["name"] for link in world.links(world.h_gm, "organization", org, "timeline_event").json()]
        assert names == ["Zeta", "Middle", "Alpha", "Aardvark"]

    def test_an_event_whose_beginning_is_hidden_goes_last_so_its_place_never_gives_the_date_away(self, world):
        org = world.starting_point("organization")
        early = self._gm_event(world, "Early secret", era_id=world.era, year=1)
        later = self._gm_event(world, "Later", era_id=world.era, year=40)
        for event_id in (early, later):
            self._link(world, org, event_id)
        share(world.client, world.h_gm, world.wid, "timeline_event", early, campaign_id=world.c1,
              sections=["description"])
        share(world.client, world.h_gm, world.wid, "timeline_event", later, campaign_id=world.c1)
        names = [link["name"] for link in world.links(world.h1, "organization", org, "timeline_event").json()]
        assert names == ["Later", "Early secret"]
        gm = [link["name"] for link in world.links(world.h_gm, "organization", org, "timeline_event").json()]
        assert gm == ["Early secret", "Later"]


class TestNpcs:
    """T5: NPCs on the shared path — "my old mentor" from a sheet, "my rival was <other legend>" from a legend."""

    def test_my_old_mentor_from_the_sheet_is_edited_later(self, world):
        char = world.starting_point("character")
        made = world.create(world.h1, "character", char, "npc", link_description="My old mentor").json()
        url = _piece_url(world.wid, "npc", made["content_id"])
        put = world.client.put(url, json={"race": "Dwarf", "occupation": "Smith", "backstory": "Taught me"},
                               headers=world.h1)
        assert put.status_code == 200, put.text
        assert put.json()["can_delete"] is True
        listed = world.links(world.h2, "character", char, "npc").json()
        assert [(x["name"], x["description"], x["summary"]) for x in listed] == [
            ("Old Mentor", "My old mentor", "Dwarf · Smith")]

    def test_the_summary_shows_only_shared_sections(self, world):
        char = world.starting_point("character")
        gm_npc = world.client.post(_create_url(world.wid, "npc"), json={**world.gm_body("npc"), "occupation": "Spy"},
                                   headers=world.h_gm).json()["id"]
        share(world.client, world.h_gm, world.wid, "npc", gm_npc, user_id=world.u1, sections=[])
        world.client.post(f"/api/anchors/character/{char}/npc/existing", json={"content_id": gm_npc},
                          headers=world.h1)
        assert world.links(world.h1, "character", char, "npc").json()[0]["summary"] is None
        assert world.links(world.h_gm, "character", char, "npc").json()[0]["summary"] == "Human · Spy"

    def test_my_rival_was_another_legend(self, world):
        """A legend links another player's legend as a relationship: no edit rights on it, and it stays theirs."""
        mine = world.starting_point("npc")
        theirs = world.client.post(_create_url(world.wid, "npc"), json={**world.gm_body("npc"), "name": "Rival"},
                                   headers=world.h_gm).json()["id"]
        share(world.client, world.h_gm, world.wid, "npc", theirs, user_id=world.u2, can_edit=True)
        share(world.client, world.h_gm, world.wid, "npc", theirs, campaign_id=world.c1)
        linked = world.client.post(f"/api/anchors/npc/{mine}/npc/existing",
                                   json={"content_id": theirs, "link_description": "rival"}, headers=world.h1)
        assert linked.status_code == 201, linked.text
        assert (linked.json()["can_edit"], linked.json()["can_unlink"]) == (False, False)
        # p2, its editor, does not manage p1's legend
        resp = world.client.post(f"/api/anchors/npc/{mine}/npc/existing", json={"content_id": theirs},
                                 headers=world.h2)
        assert resp.status_code == 403

    def test_a_relationship_lists_on_both_legends(self, world):
        """Robert, 2026-12-12: a relationship goes both ways. The other legend's editor sees it on their legend, but
        cannot remove a link p1 made; an unrelated link id is 404 from a legend it does not touch."""
        mine = world.starting_point("npc")
        theirs = world.client.post(_create_url(world.wid, "npc"), json={**world.gm_body("npc"), "name": "Rival"},
                                   headers=world.h_gm).json()["id"]
        share(world.client, world.h_gm, world.wid, "npc", theirs, user_id=world.u2, can_edit=True)
        share(world.client, world.h_gm, world.wid, "npc", mine, user_id=world.u2)
        share(world.client, world.h_gm, world.wid, "npc", theirs, user_id=world.u1)
        link = world.client.post(f"/api/anchors/npc/{mine}/npc/existing",
                                 json={"content_id": theirs, "link_description": "rival"}, headers=world.h1).json()
        from_theirs = world.links(world.h2, "npc", theirs, "npc").json()
        assert [(x["content_id"], x["description"], x["can_unlink"]) for x in from_theirs] == [(mine, "rival", False)]
        assert world.client.delete(f"/api/anchors/npc/{theirs}/npc/{link['id']}", headers=world.h2).status_code == 403
        assert world.client.post(f"/api/anchors/npc/{theirs}/npc/existing", json={"content_id": mine},
                                 headers=world.h2).status_code == 409
        third = world.starting_point("npc")
        assert world.client.delete(f"/api/anchors/npc/{third}/npc/{link['id']}", headers=world.h_gm).status_code == 404
        assert world.client.delete(f"/api/anchors/npc/{theirs}/npc/{link['id']}", headers=world.h_gm).status_code == 204
        assert world.links(world.h1, "npc", mine, "npc").json() == []

    def test_a_legend_cannot_be_its_own_relationship(self, world):
        mine = world.starting_point("npc")
        resp = world.client.post(f"/api/anchors/npc/{mine}/npc/existing", json={"content_id": mine},
                                 headers=world.h1)
        assert resp.status_code == 400

    def test_the_sheet_npc_routes_are_gone(self, world):
        """The block is the one path (as the sheet's event routes went in T4)."""
        char = world.starting_point("character")
        assert world.client.post(f"/api/characters/{char}/npcs", json={"name": "X"},
                                 headers=world.h1).status_code in (404, 405)


class TestOrganizationFromTheSheet:
    """Robert, 2026-12-18: a player makes an organization from their character sheet. The character becomes a member;
    reading and managing members stay with organizations/members.py."""

    def _made(self, world):
        char = world.starting_point("character")
        r = world.create(world.h1, "character", char, "organization", link_description="Founder")
        assert r.status_code == 201, r.text
        org = r.json()["content_id"]
        return char, org, _piece_url(world.wid, "organization", org), r.json()

    def _members(self, world, url, h):
        return [(m["person"]["id"], m["role"], m["is_secret"])
                for m in world.client.get(f"{url}/members", headers=h).json()]

    def test_the_character_is_its_first_member_and_the_maker_edits_it(self, world):
        char, org, url, made = self._made(world)
        assert made["can_unlink"] is False and made["can_edit"] is True
        for h in (world.h1, world.h2, world.h_gm):
            assert self._members(world, url, h) == [(char, "Founder", False)]
        on_sheet = world.client.get(f"/api/gm/worlds/{world.wid}/organizations/memberships/character/{char}",
                                    headers=world.h1).json()
        assert [m["organization"]["id"] for m in on_sheet] == [org]
        assert world.client.put(url, json={"goals": "Light the docks"}, headers=world.h1).status_code == 200
        assert world.client.put(url, json={"gm_notes": "x"}, headers=world.h1).status_code == 403
        # and, like anyone with edit rights, adds its places and events
        assert world.create(world.h1, "organization", org, "location").status_code == 201

    def test_shared_like_the_character_and_with_a_first_revision(self, world):
        _, org, url, _ = self._made(world)
        assert world.client.get(url, headers=world.h2).json()["can_edit"] is False
        assert world.client.get(url, headers=world.h3).status_code == 403
        history = world.client.get(f"/api/gm/worlds/{world.wid}/revisions/organization/{org}", headers=world.h_gm).json()
        assert [r["editor_user_id"] for r in history] == [world.u1]

    def test_only_the_owner_or_the_gm_from_an_active_character(self, world):
        char = world.starting_point("character")
        for h in (world.h2, world.h3):
            assert world.create(h, "character", char, "organization").status_code == 403
        assert world.create(world.h_gm, "character", char, "organization").status_code == 201
        world.client.put(f"/api/characters/{char}", json={"is_frozen": True}, headers=world.h_gm)
        assert world.create(world.h1, "character", char, "organization").status_code == 403

    def test_never_from_the_organizations_page_an_npc_or_another_organization(self, world):
        assert world.client.post(_create_url(world.wid, "organization"), json={"name": "Mine"},
                                 headers=world.h1).status_code == 403
        for anchor_type in ("npc", "organization"):
            anchor_id = world.starting_point(anchor_type)
            assert world.create(world.h1, anchor_type, anchor_id, "organization").status_code == 404

    def test_this_path_never_lists_joins_or_leaves(self, world):
        """Listing here would show secret memberships; linking would let a player join; unlinking, leave."""
        char, org, url, made = self._made(world)
        base = f"/api/anchors/character/{char}/organization"
        for h in (world.h1, world.h2, world.h_gm):
            assert world.client.get(base, headers=h).status_code == 404
            assert world.client.post(f"{base}/existing", json={"content_id": org}, headers=h).status_code == 404
            assert world.client.delete(f"{base}/{made['id']}", headers=h).status_code == 404
        # The maker manages no members either.
        npc = world.starting_point("npc")
        assert world.client.post(f"{url}/members", json={"person_type": "npc", "person_id": npc},
                                 headers=world.h1).status_code == 403
        assert world.client.delete(f"{url}/members/{made['id']}", headers=world.h1).status_code == 403

    def test_needs_a_name_and_a_role_that_fits(self, world):
        char = world.starting_point("character")
        assert world.create(world.h1, "character", char, "organization", body={"name": "  "}).status_code == 400
        assert world.create(world.h1, "character", char, "organization", link_description="x" * 201).status_code == 400

    def test_its_maker_deletes_it_also_with_their_own_places(self, world):
        _, org, url, _ = self._made(world)
        world.client.put(url, json={"goals": "Mine"}, headers=world.h1)
        world.create(world.h1, "organization", org, "location")
        assert world.client.get(url, headers=world.h1).json()["can_delete"] is True
        assert world.client.get(url, headers=world.h2).json()["can_delete"] is False
        assert world.client.delete(url, headers=world.h2).status_code == 403
        assert world.client.delete(url, headers=world.h1).status_code == 200
        assert world.client.get(url, headers=world.h_gm).status_code == 404

    @pytest.mark.parametrize("change", ["save", "member", "location"])
    def test_not_once_someone_else_has_changed_it(self, world, change):
        _, org, url, _ = self._made(world)
        if change == "save":
            world.client.put(url, json={"gm_notes": "Watch them"}, headers=world.h_gm)
        elif change == "member":
            world.client.post(f"{url}/members", json={"person_type": "npc", "person_id": world.starting_point("npc"),
                                                      "is_secret": True}, headers=world.h_gm)
        else:
            world.create(world.h_gm, "organization", org, "location")
        listed = {o["id"]: o for o in world.client.get(_create_url(world.wid, "organization"), headers=world.h1).json()}
        assert listed[org]["can_delete"] is False
        refused = world.client.delete(url, headers=world.h1)
        assert refused.status_code == 403 and "ask the GM" in refused.json()["detail"]
        assert "member" not in refused.text  # a secret member is not given away
        assert world.client.delete(url, headers=world.h_gm).status_code == 200

    def test_a_moved_character_keeps_its_membership_once(self, world):
        char, _, url, _ = self._made(world)
        invite_player(world.client, world.h_gm, world.c2, world.u1)
        moved = world.client.post(f"/api/characters/{char}/move", json={"campaign_id": world.c2}, headers=world.h_gm)
        assert moved.status_code == 200, moved.text
        assert self._members(world, url, world.h_gm) == [(moved.json()["new_character_id"], "Founder", False)]
