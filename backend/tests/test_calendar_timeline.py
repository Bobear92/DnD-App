"""Tests for the calendar (seasons/months/eras) and timeline event modules."""
import pytest
from .conftest import make_user, make_campaign, invite_player, world_of, share_with_campaign


# ── Helpers ───────────────────────────────────────────────────────────────────

def make_calendar(client, gm_headers, campaign_id, *, name="Yaara Calendar", days=30):
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/calendar",
        json={"name": name, "days_per_month": days},
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def make_season(client, gm_headers, campaign_id, *, name="Spring", order_index=1):
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/calendar/seasons",
        json={"name": name, "order_index": order_index},
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def make_weekday(client, gm_headers, campaign_id, *, name="Monday", order_index=1):
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/calendar/weekdays",
        json={"name": name, "order_index": order_index},
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def make_month(client, gm_headers, campaign_id, *, name="Yondalla's Fete", order_index=1, season_id=None, description=None):
    body = {"name": name, "order_index": order_index}
    if season_id:
        body["season_id"] = season_id
    if description:
        body["description"] = description
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/calendar/months",
        json=body,
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def make_primary_era(client, gm_headers, campaign_id, *, name="Orc Federation Calendar", abbr="OFC", is_current=True):
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/calendar/eras",
        json={"name": name, "abbreviation": abbr, "direction": "ascending", "is_current": is_current},
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def make_secondary_era(client, gm_headers, campaign_id, anchor_era_id, *, name, abbr, direction, anchor_era_year, anchor_this_year=None, era_oldest_year=None):
    body = {
        "name": name,
        "abbreviation": abbr,
        "direction": direction,
        "anchor_era_id": anchor_era_id,
        "anchor_era_year": anchor_era_year,
    }
    if anchor_this_year is not None:
        body["anchor_this_year"] = anchor_this_year
    if era_oldest_year is not None:
        body["era_oldest_year"] = era_oldest_year
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/calendar/eras",
        json=body,
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def make_event(client, gm_headers, campaign_id, *, title="The Fall of Belthil", era_id=None, year=None, month_order=None, day=None, visible=False):
    # visible = shared (all of it) with this campaign — the grants-era "visible to players"
    body = {"title": title, **({"share_with_campaign_id": campaign_id} if visible else {})}
    if era_id:
        body["era_id"] = era_id
        body["year"] = year
    if month_order:
        body["month_order"] = month_order
    if day:
        body["day"] = day
    resp = client.post(
        f"/api/gm/campaigns/{campaign_id}/timeline",
        json=body,
        headers=gm_headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


# ── Calendar CRUD ─────────────────────────────────────────────────────────────

class TestCalendarCRUD:
    def test_gm_can_create_calendar(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        cal = make_calendar(client, gm_h, cid)
        assert cal["name"] == "Yaara Calendar"
        assert cal["days_per_month"] == 30
        assert cal["world_id"] == world_of(client, gm_h, cid)

    def test_player_cannot_create_calendar(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/calendar",
            json={"name": "Nope"},
            headers=player_h,
        )
        assert resp.status_code == 403

    def test_non_member_cannot_get_calendar(self, client):
        gm_h, _ = make_user(client, 1)
        other_h, _ = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        resp = client.get(f"/api/gm/campaigns/{cid}/calendar", headers=other_h)
        assert resp.status_code == 403

    def test_duplicate_calendar_rejected(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        resp = client.post(f"/api/gm/campaigns/{cid}/calendar", json={"name": "Second"}, headers=gm_h)
        assert resp.status_code == 409

    def test_gm_can_update_calendar(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        resp = client.put(
            f"/api/gm/campaigns/{cid}/calendar",
            json={"days_per_month": 28},
            headers=gm_h,
        )
        assert resp.status_code == 200
        assert resp.json()["days_per_month"] == 28

    def test_get_calendar_includes_seasons_months_eras_weekdays(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        # create_calendar seeds 4 seasons + 12 months automatically; add extras
        make_season(client, gm_h, cid, name="Monsoon", order_index=5)
        make_month(client, gm_h, cid, name="Yondalla's Fete", order_index=13)
        make_primary_era(client, gm_h, cid)
        make_weekday(client, gm_h, cid, name="Sunday", order_index=1)
        resp = client.get(f"/api/gm/campaigns/{cid}/calendar", headers=gm_h)
        assert resp.status_code == 200
        data = resp.json()
        # seeded 4 + manually added 1
        assert any(s["name"] == "Monsoon" for s in data["seasons"])
        # seeded 12 + manually added 1
        assert any(m["name"] == "Yondalla's Fete" for m in data["months"])
        assert len(data["eras"]) == 1
        assert len(data["weekdays"]) == 1


# ── Seasons ───────────────────────────────────────────────────────────────────

class TestSeasons:
    def test_create_and_update_season(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        season = make_season(client, gm_h, cid, name="Spring", order_index=1)
        assert season["name"] == "Spring"
        resp = client.put(
            f"/api/gm/campaigns/{cid}/calendar/seasons/{season['id']}",
            json={"name": "Springtime"},
            headers=gm_h,
        )
        assert resp.status_code == 200
        assert resp.json()["name"] == "Springtime"

    def test_delete_season(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        season = make_season(client, gm_h, cid)
        resp = client.delete(
            f"/api/gm/campaigns/{cid}/calendar/seasons/{season['id']}",
            headers=gm_h,
        )
        assert resp.status_code == 204


# ── Months ────────────────────────────────────────────────────────────────────

class TestMonths:
    def test_create_month_with_season(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        season = make_season(client, gm_h, cid, name="Spring", order_index=1)
        month = make_month(client, gm_h, cid, name="Yondalla's Fete", order_index=1, season_id=season["id"], description="New year's festival")
        assert month["season_id"] == season["id"]
        assert month["description"] == "New year's festival"

    def test_update_month(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        month = make_month(client, gm_h, cid)
        resp = client.put(
            f"/api/gm/campaigns/{cid}/calendar/months/{month['id']}",
            json={"name": "Renamed Month"},
            headers=gm_h,
        )
        assert resp.status_code == 200
        assert resp.json()["name"] == "Renamed Month"

    def test_delete_month(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        month = make_month(client, gm_h, cid)
        resp = client.delete(
            f"/api/gm/campaigns/{cid}/calendar/months/{month['id']}",
            headers=gm_h,
        )
        assert resp.status_code == 204


# ── Month optional name ───────────────────────────────────────────────────────

class TestMonthOptionalName:
    def test_create_month_without_name(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/calendar/months",
            json={"order_index": 1},
            headers=gm_h,
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["name"] is None

    def test_create_month_with_name(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        month = make_month(client, gm_h, cid, name="Harvestide", order_index=1)
        assert month["name"] == "Harvestide"

    def test_update_month_name_to_null(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        month = make_month(client, gm_h, cid, name="Harvestide", order_index=1)
        resp = client.put(
            f"/api/gm/campaigns/{cid}/calendar/months/{month['id']}",
            json={"name": None},
            headers=gm_h,
        )
        assert resp.status_code == 200
        assert resp.json()["name"] is None

    def test_get_calendar_includes_unnamed_months(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        # create_calendar seeds 12 named-null months; add one more explicitly unnamed
        resp = client.post(
            f"/api/gm/campaigns/{cid}/calendar/months",
            json={"order_index": 13},
            headers=gm_h,
        )
        assert resp.json()["name"] is None
        cal = client.get(f"/api/gm/campaigns/{cid}/calendar", headers=gm_h).json()
        # at least the seeded months plus the one we added are all unnamed (name=None)
        assert any(m["name"] is None for m in cal["months"])


# ── Weekdays ──────────────────────────────────────────────────────────────────

class TestWeekdays:
    def test_gm_can_create_weekday(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        day = make_weekday(client, gm_h, cid, name="Sunday", order_index=1)
        assert day["name"] == "Sunday"
        assert day["order_index"] == 1

    def test_player_cannot_create_weekday(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        make_calendar(client, gm_h, cid)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/calendar/weekdays",
            json={"name": "Nope", "order_index": 1},
            headers=player_h,
        )
        assert resp.status_code == 403

    def test_non_member_cannot_create_weekday(self, client):
        gm_h, _ = make_user(client, 1)
        other_h, _ = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/calendar/weekdays",
            json={"name": "Nope", "order_index": 1},
            headers=other_h,
        )
        assert resp.status_code == 403

    def test_update_weekday(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        day = make_weekday(client, gm_h, cid, name="Moonday", order_index=1)
        resp = client.put(
            f"/api/gm/campaigns/{cid}/calendar/weekdays/{day['id']}",
            json={"name": "Lunday"},
            headers=gm_h,
        )
        assert resp.status_code == 200
        assert resp.json()["name"] == "Lunday"

    def test_delete_weekday(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        day = make_weekday(client, gm_h, cid)
        resp = client.delete(
            f"/api/gm/campaigns/{cid}/calendar/weekdays/{day['id']}",
            headers=gm_h,
        )
        assert resp.status_code == 204

    def test_weekdays_appear_in_calendar_response(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        make_weekday(client, gm_h, cid, name="Sunday", order_index=1)
        make_weekday(client, gm_h, cid, name="Moonday", order_index=2)
        cal = client.get(f"/api/gm/campaigns/{cid}/calendar", headers=gm_h).json()
        assert len(cal["weekdays"]) == 2
        assert cal["weekdays"][0]["name"] == "Sunday"
        assert cal["weekdays"][1]["name"] == "Moonday"

    def test_use_weeks_and_days_per_week_on_calendar(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        cal = make_calendar(client, gm_h, cid)
        assert cal["use_weeks"] is False
        assert cal["days_per_week"] is None
        resp = client.put(
            f"/api/gm/campaigns/{cid}/calendar",
            json={"use_weeks": True, "days_per_week": 7},
            headers=gm_h,
        )
        assert resp.status_code == 200
        updated = resp.json()
        assert updated["use_weeks"] is True
        assert updated["days_per_week"] == 7


# ── Eras & epoch math ─────────────────────────────────────────────────────────

class TestEras:
    def test_first_era_is_primary_and_ascending_only(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/calendar/eras",
            json={"name": "Bad Era", "abbreviation": "BE", "direction": "descending"},
            headers=gm_h,
        )
        assert resp.status_code == 422

    def test_primary_era_epoch_offset_is_zero(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        era = make_primary_era(client, gm_h, cid, abbr="OFC")
        assert era["is_primary"] is True
        assert era["epoch_offset"] == 0

    def test_ascending_secondary_era_epoch_offset(self, client):
        """ABF ascending where OFC 1 = ABF 6261 → epoch_offset = 6261 - 1 = 6260... wait.
        OFC is primary (ascending, epoch=0): absolute = OFC_year.
        ABF ascending anchor 'OFC 1 = ABF 6261':
          epoch = ref_absolute(1) - anchor_this_year = 1 - 6261 = -6260
          absolute = ABF_year + (-6260) = ABF_year - 6260
          ABF 6261 → absolute 6261 - 6260 = 1 = OFC 1 ✓
        """
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid, abbr="OFC")
        abf = make_secondary_era(
            client, gm_h, cid, ofc["id"],
            name="After Belthil's Fall", abbr="ABF",
            direction="ascending",
            anchor_era_year=1, anchor_this_year=6261,
        )
        assert abf["epoch_offset"] == -6260
        assert abf["era_start_absolute"] == 1 + (-6260)  # era year 1 in absolute = -6259

    def test_descending_transition_anchor_epoch_offset(self, client):
        """BBF descending, transition anchor: year 1 is the year immediately before ABF year 1.
        ABF epoch = -6260 (from above).
        ABF year 1 absolute = 1 + (-6260) = -6259.
        Transition anchor at ABF 1: epoch_offset = ref_absolute(ABF 1) = -6259.
        BBF year 1 = -6259 - 1 = -6260 (one year before ABF year 1 ✓).
        """
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid, abbr="OFC")
        abf = make_secondary_era(
            client, gm_h, cid, ofc["id"],
            name="After Belthil's Fall", abbr="ABF",
            direction="ascending",
            anchor_era_year=1, anchor_this_year=6261,
        )
        bbf = make_secondary_era(
            client, gm_h, cid, abf["id"],
            name="Before Belthil's Fall", abbr="BBF",
            direction="descending",
            anchor_era_year=1,  # year 1 of BBF is just before ABF year 1
            anchor_this_year=None,  # transition anchor
            era_oldest_year=30000,
        )
        abf_epoch = abf["epoch_offset"]  # -6260
        abf_year1_absolute = 1 + abf_epoch  # -6259
        assert bbf["epoch_offset"] == abf_year1_absolute  # -6259
        # BBF year 1 absolute = epoch_offset - 1 = -6259 - 1 = -6260 (one year before ABF 1 ✓)
        assert bbf["era_end_absolute"] == abf_year1_absolute - 1  # = -6260

    def test_descending_same_year_anchor(self, client):
        """POF descending, same-year anchor: ABF 1261 = POF 5000.
        ABF epoch = -6260. ref_absolute(ABF 1261) = 1261 + (-6260) = -4999.
        epoch_offset = -4999 + 5000 = 1.
        POF 5000 = 1 - 5000 = -4999 (= ABF 1261 ✓).
        """
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid, abbr="OFC")
        abf = make_secondary_era(
            client, gm_h, cid, ofc["id"],
            name="After Belthil's Fall", abbr="ABF",
            direction="ascending",
            anchor_era_year=1, anchor_this_year=6261,
        )
        pof = make_secondary_era(
            client, gm_h, cid, abf["id"],
            name="Pre Orc Federation", abbr="POF",
            direction="descending",
            anchor_era_year=1261, anchor_this_year=5000,
        )
        abf_epoch = abf["epoch_offset"]  # -6260
        ref_abs = 1261 + abf_epoch  # -4999
        assert pof["epoch_offset"] == ref_abs + 5000  # 1

    def test_is_current_cleared_on_new_current_era(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid, abbr="OFC", is_current=True)
        assert ofc["is_current"] is True
        # Second era marked current should clear OFC's is_current
        abf = make_secondary_era(
            client, gm_h, cid, ofc["id"],
            name="ABF", abbr="ABF", direction="ascending",
            anchor_era_year=1, anchor_this_year=6261,
        )
        resp = client.put(
            f"/api/gm/campaigns/{cid}/calendar/eras/{abf['id']}",
            json={"is_current": True},
            headers=gm_h,
        )
        assert resp.status_code == 200
        assert resp.json()["is_current"] is True
        cal = client.get(f"/api/gm/campaigns/{cid}/calendar", headers=gm_h).json()
        current_eras = [e for e in cal["eras"] if e["is_current"]]
        assert len(current_eras) == 1

    def test_cannot_delete_primary_era_with_dependents(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid, abbr="OFC")
        make_secondary_era(
            client, gm_h, cid, ofc["id"],
            name="ABF", abbr="ABF", direction="ascending",
            anchor_era_year=1, anchor_this_year=6261,
        )
        resp = client.delete(f"/api/gm/campaigns/{cid}/calendar/eras/{ofc['id']}", headers=gm_h)
        assert resp.status_code == 409

    def test_era_shared_marker_follows_grants(self, client):
        """Eras start hidden; sharing one flips the GM's is_shared marker. The old PATCH visibility route is gone."""
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        era = make_primary_era(client, gm_h, cid)
        base = f"/api/gm/campaigns/{cid}/calendar"
        assert client.get(base, headers=gm_h).json()["eras"][0]["is_shared"] is False
        share_with_campaign(client, gm_h, "era", era["id"], cid)
        assert client.get(base, headers=gm_h).json()["eras"][0]["is_shared"] is True
        assert client.patch(f"{base}/eras/{era['id']}/visibility", json={"is_visible_to_players": True},
                            headers=gm_h).status_code in (404, 405)

    def test_delete_era_nulls_absolute_year_on_linked_events(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        primary = make_primary_era(client, gm_h, cid, is_current=True)
        secondary = make_secondary_era(
            client, gm_h, cid, primary["id"],
            name="Before Federation", abbr="BF", direction="ascending",
            anchor_era_year=1, anchor_this_year=500,
        )
        # Create an event anchored to the secondary era
        event = make_event(client, gm_h, cid, title="Ancient Battle", era_id=secondary["id"], year=100)
        assert event["absolute_year"] is not None

        # Delete the secondary era
        resp = client.delete(
            f"/api/gm/campaigns/{cid}/calendar/eras/{secondary['id']}", headers=gm_h
        )
        assert resp.status_code == 204

        # Event should still exist but with absolute_year nulled and era_id cleared
        resp = client.get(f"/api/gm/campaigns/{cid}/timeline/{event['id']}", headers=gm_h)
        assert resp.status_code == 200
        data = resp.json()
        assert data["absolute_year"] is None
        assert data["era_id"] is None


# ── Timeline events ───────────────────────────────────────────────────────────

class TestTimelineEvents:
    def test_gm_can_create_event(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid)
        event = make_event(client, gm_h, cid, title="Founding of OFC", era_id=ofc["id"], year=1)
        assert event["title"] == "Founding of OFC"
        assert event["year"] == 1
        assert event["absolute_year"] == 1  # OFC primary epoch=0, so absolute=1

    def test_player_cannot_create_event(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={"title": "Nope"},
            headers=player_h,
        )
        assert resp.status_code == 403

    def test_non_member_cannot_list_events(self, client):
        gm_h, _ = make_user(client, 1)
        other_h, _ = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        resp = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=other_h)
        assert resp.status_code == 403

    def test_player_sees_only_visible_events(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid)
        make_event(client, gm_h, cid, title="Hidden", era_id=ofc["id"], year=1, visible=False)
        make_event(client, gm_h, cid, title="Visible", era_id=ofc["id"], year=2, visible=True)
        gm_events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h).json()
        player_events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=player_h).json()
        assert len(gm_events) == 2
        assert len(player_events) == 1
        assert player_events[0]["title"] == "Visible"

    def test_events_sorted_by_absolute_year(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid)
        make_event(client, gm_h, cid, title="Later", era_id=ofc["id"], year=3739)
        make_event(client, gm_h, cid, title="Earlier", era_id=ofc["id"], year=1)
        events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h).json()
        assert events[0]["title"] == "Earlier"
        assert events[1]["title"] == "Later"

    def test_era_dates_computed_for_multiple_eras(self, client):
        """An event at OFC 1 should display both OFC and ABF dates."""
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid, abbr="OFC", is_current=True)
        abf = make_secondary_era(
            client, gm_h, cid, ofc["id"],
            name="After Belthil's Fall", abbr="ABF",
            direction="ascending",
            anchor_era_year=1, anchor_this_year=6261,
        )
        # Event at OFC 1 = ABF 6261
        event = make_event(client, gm_h, cid, title="Orc Federation Founded", era_id=ofc["id"], year=1)
        era_dates = event["era_dates"]
        abbrevs = {d["abbreviation"]: d["year"] for d in era_dates}
        assert "OFC" in abbrevs
        assert abbrevs["OFC"] == 1
        assert "ABF" in abbrevs
        assert abbrevs["ABF"] == 6261

    def test_hidden_era_excluded_from_player_view(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid, abbr="OFC")
        # OFC is NOT shared (nothing is by default); the event IS shared
        make_event(client, gm_h, cid, title="Visible Event", era_id=ofc["id"], year=100, visible=True)
        player_events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=player_h).json()
        assert len(player_events) == 1
        assert player_events[0]["era_dates"] == []  # era hidden → no date shown to player
        assert player_events[0]["era_id"] is None  # ...and the hidden era is never named
        # Share the era: the date appears
        share_with_campaign(client, gm_h, "era", ofc["id"], cid)
        player_events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=player_h).json()
        assert [d["abbreviation"] for d in player_events[0]["era_dates"]] == ["OFC"]
        assert player_events[0]["era_id"] == ofc["id"]

    def test_event_shared_marker_follows_grants(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        event = make_event(client, gm_h, cid, title="Secret")
        assert event["is_shared"] is False
        share_with_campaign(client, gm_h, "timeline_event", event["id"], cid)
        detail = client.get(f"/api/gm/campaigns/{cid}/timeline/{event['id']}", headers=gm_h).json()
        assert detail["is_shared"] is True
        assert client.patch(f"/api/gm/campaigns/{cid}/timeline/{event['id']}/visibility",
                            json={"is_visible_to_players": True}, headers=gm_h).status_code in (404, 405)

    def test_update_event(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        ofc = make_primary_era(client, gm_h, cid)
        event = make_event(client, gm_h, cid, title="Old Title", era_id=ofc["id"], year=1)
        resp = client.put(
            f"/api/gm/campaigns/{cid}/timeline/{event['id']}",
            json={"title": "New Title", "year": 500},
            headers=gm_h,
        )
        assert resp.status_code == 200
        updated = resp.json()
        assert updated["title"] == "New Title"
        assert updated["year"] == 500
        assert updated["absolute_year"] == 500  # OFC epoch=0

    def test_description_persists_through_list_endpoint(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        # Create event with description
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={"title": "Battle of Ironhold", "description": "A great battle was fought here."},
            headers=gm_h,
        )
        assert resp.status_code == 201
        assert resp.json()["description"] == "A great battle was fought here."
        # List endpoint must also return description (regression: EventListItem was missing it)
        events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h).json()
        assert events[0]["description"] == "A great battle was fought here."
        # Update description via PUT and verify list returns the new value
        client.put(
            f"/api/gm/campaigns/{cid}/timeline/{events[0]['id']}",
            json={"title": "Battle of Ironhold", "description": "Updated description."},
            headers=gm_h,
        )
        events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h).json()
        assert events[0]["description"] == "Updated description."

    def test_delete_event(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        event = make_event(client, gm_h, cid)
        resp = client.delete(f"/api/gm/campaigns/{cid}/timeline/{event['id']}", headers=gm_h)
        assert resp.status_code == 204

    def test_gm_can_set_and_read_gm_notes(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={"title": "Secret", "gm_notes": "The villain escaped north."},
            headers=gm_h,
        )
        assert resp.status_code == 201
        assert resp.json()["gm_notes"] == "The villain escaped north."

    def test_gm_notes_stripped_for_player(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={"title": "Public Event", "gm_notes": "Secret info.", "share_with_campaign_id": cid},
            headers=gm_h,
        )
        event_id = resp.json()["id"]
        # GM list sees gm_notes
        gm_events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h).json()
        assert gm_events[0]["gm_notes"] == "Secret info."
        # Player list gets gm_notes stripped
        player_events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=player_h).json()
        assert player_events[0]["gm_notes"] is None
        # Player detail also stripped
        player_detail = client.get(f"/api/gm/campaigns/{cid}/timeline/{event_id}", headers=player_h).json()
        assert player_detail["gm_notes"] is None


# ── List/detail schema round-trip ─────────────────────────────────────────────
# Guard against fields being present in EventResponse (detail) but silently
# dropped from EventListItem (list). Pattern: write a value via POST or PUT,
# read it back through the list endpoint, assert it matches.

class TestEventListFieldRoundTrip:
    """Every writable field must survive a POST→list and PUT→list round-trip.

    Root bug: EventListItem was missing 'description', so the list endpoint
    silently stripped it even though the DB stored it correctly.  Adding a
    field to EventResponse but forgetting EventListItem would repeat the bug.
    """

    def _setup(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        era = make_primary_era(client, gm_h, cid, abbr="AK")
        return gm_h, cid, era

    def _list(self, client, cid, headers):
        return client.get(f"/api/gm/campaigns/{cid}/timeline", headers=headers).json()

    def test_title_in_list(self, client):
        gm_h, cid, era = self._setup(client)
        client.post(f"/api/gm/campaigns/{cid}/timeline",
                    json={"title": "Round Trip Title"}, headers=gm_h)
        assert self._list(client, cid, gm_h)[0]["title"] == "Round Trip Title"

    def test_description_in_list_after_create(self, client):
        gm_h, cid, era = self._setup(client)
        client.post(f"/api/gm/campaigns/{cid}/timeline",
                    json={"title": "T", "description": "Created desc"}, headers=gm_h)
        assert self._list(client, cid, gm_h)[0]["description"] == "Created desc"

    def test_description_in_list_after_update(self, client):
        gm_h, cid, era = self._setup(client)
        resp = client.post(f"/api/gm/campaigns/{cid}/timeline",
                           json={"title": "T"}, headers=gm_h)
        eid = resp.json()["id"]
        client.put(f"/api/gm/campaigns/{cid}/timeline/{eid}",
                   json={"title": "T", "description": "Updated desc"}, headers=gm_h)
        assert self._list(client, cid, gm_h)[0]["description"] == "Updated desc"

    def test_era_and_year_in_list(self, client):
        gm_h, cid, era = self._setup(client)
        client.post(f"/api/gm/campaigns/{cid}/timeline",
                    json={"title": "T", "era_id": era["id"], "year": 42}, headers=gm_h)
        item = self._list(client, cid, gm_h)[0]
        assert item["era_id"] == era["id"]
        assert item["year"] == 42
        assert item["absolute_year"] == 42

    def test_is_shared_in_list(self, client):
        gm_h, cid, era = self._setup(client)
        client.post(f"/api/gm/campaigns/{cid}/timeline",
                    json={"title": "T", "share_with_campaign_id": cid}, headers=gm_h)
        item = self._list(client, cid, gm_h)[0]
        assert item["is_shared"] is True
        assert item["revealed_sections"] == ["description"]

    def test_era_dates_in_list(self, client):
        gm_h, cid, era = self._setup(client)
        client.post(f"/api/gm/campaigns/{cid}/timeline",
                    json={"title": "T", "era_id": era["id"], "year": 100}, headers=gm_h)
        item = self._list(client, cid, gm_h)[0]
        assert len(item["era_dates"]) == 1
        assert item["era_dates"][0]["year"] == 100
        assert item["era_dates"][0]["abbreviation"] == "AK"

    def test_gm_notes_in_list_after_create(self, client):
        gm_h, cid, era = self._setup(client)
        client.post(f"/api/gm/campaigns/{cid}/timeline",
                    json={"title": "T", "gm_notes": "Note on create"}, headers=gm_h)
        assert self._list(client, cid, gm_h)[0]["gm_notes"] == "Note on create"

    def test_gm_notes_in_list_after_update(self, client):
        gm_h, cid, era = self._setup(client)
        resp = client.post(f"/api/gm/campaigns/{cid}/timeline",
                           json={"title": "T"}, headers=gm_h)
        eid = resp.json()["id"]
        client.put(f"/api/gm/campaigns/{cid}/timeline/{eid}",
                   json={"title": "T", "gm_notes": "Note on update"}, headers=gm_h)
        assert self._list(client, cid, gm_h)[0]["gm_notes"] == "Note on update"


# ── NPC and Location links ────────────────────────────────────────────────────

class TestEventDateQualifier:
    """'Before 30,000 BBF' / 'After …' / 'c. …' — lore dated only loosely (Robert, 2026-12-17)."""

    def _setup(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        era = make_primary_era(client, gm_h, cid, abbr="AK")
        return gm_h, cid, era

    def _list(self, client, cid, headers):
        return client.get(f"/api/gm/campaigns/{cid}/timeline", headers=headers).json()

    def test_defaults_to_on(self, client):
        gm_h, cid, era = self._setup(client)
        ev = make_event(client, gm_h, cid, era_id=era["id"], year=5)
        assert ev["date_qualifier"] == "on"
        assert self._list(client, cid, gm_h)[0]["date_qualifier"] == "on"

    def test_round_trips_through_create_update_and_list(self, client):
        gm_h, cid, era = self._setup(client)
        ev = client.post(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h, json={
            "title": "Old gods seed the universe", "era_id": era["id"], "year": 30000, "date_qualifier": "before",
        }).json()
        assert ev["date_qualifier"] == "before"
        assert self._list(client, cid, gm_h)[0]["date_qualifier"] == "before"
        client.put(f"/api/gm/campaigns/{cid}/timeline/{ev['id']}", json={"date_qualifier": "around"}, headers=gm_h)
        assert self._list(client, cid, gm_h)[0]["date_qualifier"] == "around"
        # An update that leaves it out keeps it
        client.put(f"/api/gm/campaigns/{cid}/timeline/{ev['id']}", json={"title": "Renamed"}, headers=gm_h)
        assert self._list(client, cid, gm_h)[0]["date_qualifier"] == "around"

    def test_unknown_value_is_422(self, client):
        gm_h, cid, era = self._setup(client)
        resp = client.post(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h,
                           json={"title": "T", "era_id": era["id"], "year": 1, "date_qualifier": "sometime"})
        assert resp.status_code == 422

    def test_before_sorts_first_and_after_last_within_its_year(self, client):
        gm_h, cid, era = self._setup(client)
        for title, q in (("After", "after"), ("On", "on"), ("Around", "around"), ("Before", "before")):
            client.post(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h,
                        json={"title": title, "era_id": era["id"], "year": 100, "date_qualifier": q})
        make_event(client, gm_h, cid, title="Earlier year", era_id=era["id"], year=99)
        make_event(client, gm_h, cid, title="Later year", era_id=era["id"], year=101)
        titles = [e["title"] for e in self._list(client, cid, gm_h)]
        assert titles[0] == "Earlier year" and titles[-1] == "Later year"
        assert titles[1] == "Before" and titles[4] == "After"
        assert set(titles[2:4]) == {"On", "Around"}


class TestEventLinks:
    def _setup(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        event = make_event(client, gm_h, cid, title="Battle")
        return gm_h, cid, event

    def test_gm_can_link_npc_to_event(self, client):
        gm_h, cid, event = self._setup(client)
        # Create an NPC first
        npc_resp = client.post(
            f"/api/gm/campaigns/npcs",
            json={"campaign_id": cid, "name": "Feanor", "race": "Elf"},
            headers=gm_h,
        )
        assert npc_resp.status_code == 201, npc_resp.text
        npc_id = npc_resp.json()["id"]
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline/{event['id']}/npcs",
            json={"npc_id": npc_id, "description": "Was present"},
            headers=gm_h,
        )
        assert resp.status_code == 201
        assert resp.json()["npc_name"] == "Feanor"

    def test_duplicate_npc_link_rejected(self, client):
        gm_h, cid, event = self._setup(client)
        npc_resp = client.post(
            "/api/gm/campaigns/npcs",
            json={"campaign_id": cid, "name": "Feanor", "race": "Elf"},
            headers=gm_h,
        )
        npc_id = npc_resp.json()["id"]
        client.post(f"/api/gm/campaigns/{cid}/timeline/{event['id']}/npcs", json={"npc_id": npc_id}, headers=gm_h)
        resp = client.post(f"/api/gm/campaigns/{cid}/timeline/{event['id']}/npcs", json={"npc_id": npc_id}, headers=gm_h)
        assert resp.status_code == 409

    def test_player_cannot_add_npc_link(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        event = make_event(client, gm_h, cid, title="Battle", visible=True)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline/{event['id']}/npcs",
            json={"npc_id": 999},
            headers=player_h,
        )
        assert resp.status_code == 403

    def test_gm_can_link_location_to_event(self, client):
        gm_h, cid, event = self._setup(client)
        loc_resp = client.post(
            f"/api/gm/campaigns/{cid}/locations",
            json={"name": "Olissipo"},
            headers=gm_h,
        )
        assert loc_resp.status_code == 201
        loc_id = loc_resp.json()["id"]
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline/{event['id']}/locations",
            json={"location_id": loc_id, "description": "Where it happened"},
            headers=gm_h,
        )
        assert resp.status_code == 201
        assert resp.json()["location_name"] == "Olissipo"

    def test_remove_location_link(self, client):
        gm_h, cid, event = self._setup(client)
        loc_resp = client.post(
            f"/api/gm/campaigns/{cid}/locations",
            json={"name": "Olissipo"},
            headers=gm_h,
        )
        loc_id = loc_resp.json()["id"]
        link = client.post(
            f"/api/gm/campaigns/{cid}/timeline/{event['id']}/locations",
            json={"location_id": loc_id},
            headers=gm_h,
        ).json()
        resp = client.delete(
            f"/api/gm/campaigns/{cid}/timeline/{event['id']}/locations/{link['id']}",
            headers=gm_h,
        )
        assert resp.status_code == 204


# ── Filter events by location ─────────────────────────────────────────────────

class TestLocationFilter:
    """Tests for GET /timeline?location_id=N — returns only events linked to that location."""

    def _setup(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        loc_resp = client.post(
            f"/api/gm/campaigns/{cid}/locations",
            json={"name": "Olissipo"},
            headers=gm_h,
        )
        loc_id = loc_resp.json()["id"]
        return gm_h, cid, loc_id

    def _link(self, client, gm_h, cid, event_id, loc_id):
        return client.post(
            f"/api/gm/campaigns/{cid}/timeline/{event_id}/locations",
            json={"location_id": loc_id},
            headers=gm_h,
        )

    def test_filter_returns_linked_events(self, client):
        gm_h, cid, loc_id = self._setup(client)
        event = make_event(client, gm_h, cid, title="Battle at Olissipo")
        self._link(client, gm_h, cid, event["id"], loc_id)

        resp = client.get(
            f"/api/gm/campaigns/{cid}/timeline?location_id={loc_id}",
            headers=gm_h,
        )
        assert resp.status_code == 200
        events = resp.json()
        assert len(events) == 1
        assert events[0]["title"] == "Battle at Olissipo"

    def test_filter_excludes_unlinked_events(self, client):
        gm_h, cid, loc_id = self._setup(client)
        linked_event = make_event(client, gm_h, cid, title="Linked Event")
        make_event(client, gm_h, cid, title="Unlinked Event")
        self._link(client, gm_h, cid, linked_event["id"], loc_id)

        resp = client.get(
            f"/api/gm/campaigns/{cid}/timeline?location_id={loc_id}",
            headers=gm_h,
        )
        events = resp.json()
        assert len(events) == 1
        assert events[0]["title"] == "Linked Event"

    def test_filter_returns_empty_when_no_links(self, client):
        gm_h, cid, loc_id = self._setup(client)
        make_event(client, gm_h, cid, title="Unlinked Event")

        resp = client.get(
            f"/api/gm/campaigns/{cid}/timeline?location_id={loc_id}",
            headers=gm_h,
        )
        assert resp.json() == []

    def test_filter_player_sees_only_visible_events(self, client):
        gm_h, _ = make_user(client, 1)
        player_h, player_id = make_user(client, 2)
        cid = make_campaign(client, gm_h)
        invite_player(client, gm_h, cid, player_id)
        loc_resp = client.post(
            f"/api/gm/campaigns/{cid}/locations",
            json={"name": "Olissipo"},
            headers=gm_h,
        )
        loc_id = loc_resp.json()["id"]
        # The player must see the location itself to filter by it (a hidden one finds nothing — TestLeakTimelineEvent)
        share_with_campaign(client, gm_h, "location", loc_id, cid)

        hidden = make_event(client, gm_h, cid, title="Hidden", visible=False)
        visible = make_event(client, gm_h, cid, title="Visible", visible=True)
        self._link(client, gm_h, cid, hidden["id"], loc_id)
        self._link(client, gm_h, cid, visible["id"], loc_id)

        gm_resp = client.get(
            f"/api/gm/campaigns/{cid}/timeline?location_id={loc_id}", headers=gm_h
        ).json()
        player_resp = client.get(
            f"/api/gm/campaigns/{cid}/timeline?location_id={loc_id}", headers=player_h
        ).json()
        assert len(gm_resp) == 2
        assert len(player_resp) == 1
        assert player_resp[0]["title"] == "Visible"

    def test_filter_non_member_gets_403(self, client):
        gm_h, cid, loc_id = self._setup(client)
        other_h, _ = make_user(client, 2)
        resp = client.get(
            f"/api/gm/campaigns/{cid}/timeline?location_id={loc_id}",
            headers=other_h,
        )
        assert resp.status_code == 403


# ── Multi-day / span events ───────────────────────────────────────────────────

class TestMultiDayEvents:
    """Events with an end date (spans) vs point-in-time events."""

    def _setup(self, client):
        gm_h, _ = make_user(client, 1)
        cid = make_campaign(client, gm_h)
        make_calendar(client, gm_h, cid)
        era = make_primary_era(client, gm_h, cid, abbr="AK")
        return gm_h, cid, era

    def test_point_in_time_event_has_null_end_fields(self, client):
        gm_h, cid, era = self._setup(client)
        event = make_event(client, gm_h, cid, title="Instant", era_id=era["id"], year=100)
        assert event["end_era_id"] is None
        assert event["end_year"] is None
        assert event["end_month_order"] is None
        assert event["end_day"] is None
        assert event["end_absolute_year"] is None

    def test_create_span_event_same_era(self, client):
        gm_h, cid, era = self._setup(client)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={
                "title": "The Long War",
                "era_id": era["id"], "year": 100,
                "end_era_id": era["id"], "end_year": 150,
            },
            headers=gm_h,
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["end_era_id"] == era["id"]
        assert data["end_year"] == 150
        assert data["end_absolute_year"] == 150  # AK primary epoch=0

    def test_create_span_event_with_month_and_day(self, client):
        gm_h, cid, era = self._setup(client)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={
                "title": "Siege of the Keep",
                "era_id": era["id"], "year": 200, "month_order": 3, "day": 1,
                "end_era_id": era["id"], "end_year": 200, "end_month_order": 3, "end_day": 14,
            },
            headers=gm_h,
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["month_order"] == 3
        assert data["day"] == 1
        assert data["end_month_order"] == 3
        assert data["end_day"] == 14

    def test_update_adds_end_date_to_point_event(self, client):
        gm_h, cid, era = self._setup(client)
        event = make_event(client, gm_h, cid, title="Battle", era_id=era["id"], year=50)
        resp = client.put(
            f"/api/gm/campaigns/{cid}/timeline/{event['id']}",
            json={"end_era_id": era["id"], "end_year": 55},
            headers=gm_h,
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["end_year"] == 55
        assert data["end_absolute_year"] == 55

    def test_span_event_cross_era(self, client):
        """An event can start in one era and end in another (different absolute_year values)."""
        gm_h, cid, primary = self._setup(client)
        secondary = make_secondary_era(
            client, gm_h, cid, primary["id"],
            name="Before AK", abbr="BAK",
            direction="ascending",
            anchor_era_year=1, anchor_this_year=500,
        )
        # secondary epoch: ref_absolute(1) - 500 = 1 - 500 = -499
        # secondary year 100 → absolute 100 + (-499) = -399
        # primary year 200 → absolute 200
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={
                "title": "Cross-Era Campaign",
                "era_id": secondary["id"], "year": 100,
                "end_era_id": primary["id"], "end_year": 200,
            },
            headers=gm_h,
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["absolute_year"] == 100 + secondary["epoch_offset"]
        assert data["end_absolute_year"] == 200  # primary epoch=0

    def test_end_date_fields_in_list_response(self, client):
        gm_h, cid, era = self._setup(client)
        client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={"title": "Span", "era_id": era["id"], "year": 10,
                  "end_era_id": era["id"], "end_year": 20},
            headers=gm_h,
        )
        events = client.get(f"/api/gm/campaigns/{cid}/timeline", headers=gm_h).json()
        assert events[0]["end_era_id"] == era["id"]
        assert events[0]["end_year"] == 20
        assert events[0]["end_absolute_year"] == 20

    def test_clear_end_date_converts_to_point_event(self, client):
        gm_h, cid, era = self._setup(client)
        resp = client.post(
            f"/api/gm/campaigns/{cid}/timeline",
            json={"title": "Span", "era_id": era["id"], "year": 10,
                  "end_era_id": era["id"], "end_year": 20},
            headers=gm_h,
        )
        eid = resp.json()["id"]
        # Clear end date by nulling end_era_id and end_year
        resp = client.put(
            f"/api/gm/campaigns/{cid}/timeline/{eid}",
            json={"end_era_id": None, "end_year": None},
            headers=gm_h,
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["end_era_id"] is None
        assert data["end_year"] is None
        assert data["end_absolute_year"] is None


# ── Each campaign keeps its own date on the world's one calendar (World vs campaign T4) ────────────────────────────

class TestCampaignDates:
    def _setup(self, client):
        from .conftest import make_campaign_in_world
        gm_h, _ = make_user(client, 1)
        pa_h, pa_id = make_user(client, 2)
        pb_h, pb_id = make_user(client, 3)
        cid_a = make_campaign(client, gm_h, name="A")
        wid = world_of(client, gm_h, cid_a)
        cid_b = make_campaign_in_world(client, gm_h, wid, name="B")
        invite_player(client, gm_h, cid_a, pa_id)
        invite_player(client, gm_h, cid_b, pb_id)
        make_calendar(client, gm_h, cid_a)
        era = make_primary_era(client, gm_h, cid_a)
        return gm_h, pa_h, pb_h, cid_a, cid_b, wid, era

    def _set(self, client, h, cid, **date):
        return client.put(f"/api/gm/campaigns/{cid}/calendar", json=date, headers=h)

    def test_two_campaigns_show_different_today_on_one_calendar(self, client):
        gm_h, pa_h, pb_h, cid_a, cid_b, wid, era = self._setup(client)
        assert self._set(client, gm_h, cid_a, current_era_id=era["id"], current_year=100,
                         current_month_order=3, current_day=7).status_code == 200
        assert self._set(client, gm_h, cid_b, current_era_id=era["id"], current_year=250).status_code == 200
        a = client.get(f"/api/gm/campaigns/{cid_a}/calendar", headers=gm_h).json()
        b = client.get(f"/api/gm/campaigns/{cid_b}/calendar", headers=gm_h).json()
        assert a["id"] == b["id"]  # one shared calendar
        assert (a["current_year"], a["current_month_order"], a["current_day"]) == (100, 3, 7)
        assert (b["current_year"], b["current_month_order"], b["current_day"]) == (250, None, None)

    def test_calendar_edits_are_shared_but_the_date_is_not(self, client):
        gm_h, pa_h, pb_h, cid_a, cid_b, wid, era = self._setup(client)
        self._set(client, gm_h, cid_a, current_year=100, name="Yaaran Reckoning")
        b = client.get(f"/api/gm/campaigns/{cid_b}/calendar", headers=gm_h).json()
        assert b["name"] == "Yaaran Reckoning" and b["current_year"] is None

    def test_each_player_sees_only_their_campaigns_date(self, client):
        gm_h, pa_h, pb_h, cid_a, cid_b, wid, era = self._setup(client)
        self._set(client, gm_h, cid_a, current_year=100)
        self._set(client, gm_h, cid_b, current_year=250)
        assert client.get(f"/api/gm/campaigns/{cid_a}/calendar", headers=pa_h).json()["current_year"] == 100
        assert client.get(f"/api/gm/campaigns/{cid_b}/calendar", headers=pb_h).json()["current_year"] == 250
        # A player of B reading A's address (same world) does not learn A's date
        assert client.get(f"/api/gm/campaigns/{cid_a}/calendar", headers=pb_h).json()["current_year"] is None

    def test_a_world_has_no_date(self, client):
        gm_h, pa_h, pb_h, cid_a, cid_b, wid, era = self._setup(client)
        self._set(client, gm_h, cid_a, current_year=100)
        url = f"/api/gm/worlds/{wid}/calendar"
        assert client.get(url, headers=gm_h).json()["current_year"] is None
        assert client.put(url, json={"current_year": 5}, headers=gm_h).status_code == 400
        # Calendar edits still work on the world address
        assert client.put(url, json={"name": "Renamed"}, headers=gm_h).status_code == 200

    def test_current_era_must_be_this_calendars(self, client):
        gm_h, pa_h, pb_h, cid_a, cid_b, wid, era = self._setup(client)
        other_gm, _ = make_user(client, 9)
        other = make_campaign(client, other_gm, name="Other")
        make_calendar(client, other_gm, other)
        other_era = make_primary_era(client, other_gm, other)
        assert self._set(client, gm_h, cid_a, current_era_id=other_era["id"]).status_code == 404

    def test_player_cannot_set_the_date(self, client):
        gm_h, pa_h, pb_h, cid_a, cid_b, wid, era = self._setup(client)
        assert self._set(client, pa_h, cid_a, current_year=1).status_code == 403

    def test_deleting_the_current_era_clears_it_from_the_campaign(self, client):
        gm_h, pa_h, pb_h, cid_a, cid_b, wid, era = self._setup(client)
        self._set(client, gm_h, cid_a, current_era_id=era["id"], current_year=5)
        assert client.delete(f"/api/gm/campaigns/{cid_a}/calendar/eras/{era['id']}", headers=gm_h).status_code == 204
        a = client.get(f"/api/gm/campaigns/{cid_a}/calendar", headers=gm_h).json()
        assert a["current_era_id"] is None and a["current_year"] == 5


# ── Character timeline events: the shared create path (gm/worlds/anchors.py) ─────────────────────────────────
# Who sees an event made from a character sheet, and its dating rules, are tested once for every starting point in
# tests/test_anchors.py (player legends T4). The old /api/characters/{id}/timeline-events routes are gone.
