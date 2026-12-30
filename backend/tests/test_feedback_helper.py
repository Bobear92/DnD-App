"""The feedback helper's limited key and routes (feedback/helper_key.py, helper_routes.py; feedback-mcp T1, T4).

  - TestKey: the right key works; missing, wrong and expired keys are refused with one and the same reply.
  - TestSwitchedOff: blank or unreadable settings = 404 exactly like an unknown address, and never a failed startup.
  - TestKeyOpensNothingElse: the key against EVERY route in the app, in its own header and as a login token.
  - TestLoginsDoNotOpenIt: admin, GM and player logins are refused.
  - TestReports: list order + status filter, one report, 404s.
  - TestMarkSeen: the one write: new -> seen, the note only grows, an archived report never changes.
  - TestWhatIsSent: the exact fields; nothing private; the browser-sent context is never passed through raw.
  - TestMakeKey: the script's key and settings work together.
"""
import json
import logging
import re
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.routing import APIRoute

import make_feedback_key
from config import Settings, settings
from feedback import helper_key, log_key_problems
from feedback.models import Feedback
from main import app
from tests.conftest import _SessionLocal, make_admin, make_user
from tests.test_feedback import _sent, table  # noqa: F401 (table is a fixture)

PREFIX = "/api/feedback-helper"
REPORTS = f"{PREFIX}/reports"
KEY, KEY_HASH, _ = make_feedback_key.make_key()
H_KEY = {"X-Feedback-Key": KEY}


def _today() -> date:
    return datetime.now(timezone.utc).date()


def _turn_on(monkeypatch, key_hash=KEY_HASH, expires=None):
    monkeypatch.setattr(settings, "feedback_key_hash", key_hash)
    monkeypatch.setattr(settings, "feedback_key_expires", (_today() + timedelta(days=1)).isoformat()
                        if expires is None else expires)


@pytest.fixture
def on(monkeypatch):
    _turn_on(monkeypatch)


def _set(report_id, **columns):
    with _SessionLocal() as db:
        row = db.get(Feedback, report_id)
        for name, value in columns.items():
            setattr(row, name, value)
        db.commit()


def _routes(helper: bool, **ids):
    """(method, path with its ids filled in (1 unless given), the route's own path) for the helper's routes, or for all
    the others."""
    for route in app.routes:
        if isinstance(route, APIRoute) and route.path.startswith(PREFIX) == helper:
            for method in sorted(route.methods):
                yield method, re.sub(r"\{(\w+)[^}]*\}", lambda m: str(ids.get(m[1], 1)), route.path), route.path


class TestKey:
    def test_right_key_lists_and_reads(self, client, on):
        h, _ = make_user(client)
        report_id = _sent(client, h)
        assert [r["id"] for r in client.get(REPORTS, headers=H_KEY).json()] == [report_id]
        assert client.get(f"{REPORTS}/{report_id}", headers=H_KEY).json()["id"] == report_id

    @pytest.mark.parametrize("headers", [
        {}, {"X-Feedback-Key": ""}, {"X-Feedback-Key": "wrong"}, {"X-Feedback-Key": KEY[:-1]},
        {"X-Feedback-Key": KEY + "x"}, {"X-Feedback-Key": KEY_HASH}, {"X-Feedback-Key": "é".encode("latin-1")},
        {"Authorization": f"Bearer {KEY}"},
    ], ids=["missing", "blank", "wrong", "one short", "one long", "the hash itself", "not ascii", "as a login token"])
    def test_other_keys_are_refused_on_every_helper_route(self, client, on, headers):
        routes = list(_routes(helper=True))
        assert len(routes) >= 3
        for method, path, _ in routes:
            r = client.request(method, path, headers=headers)
            assert (r.status_code, r.json()) == (401, {"detail": "Feedback key refused"}), path

    def test_works_through_its_last_day_then_is_refused_the_same_way(self, client, monkeypatch):
        _turn_on(monkeypatch, expires="2027-03-31")
        monkeypatch.setattr(helper_key, "_today", lambda: date(2027, 3, 31))
        assert client.get(REPORTS, headers=H_KEY).status_code == 200
        monkeypatch.setattr(helper_key, "_today", lambda: date(2027, 4, 1))
        r = client.get(REPORTS, headers=H_KEY)
        assert (r.status_code, r.json()) == (401, {"detail": "Feedback key refused"})

    def test_hash_of_an_empty_key_does_not_open_it(self, client, monkeypatch):
        """SHA-256 of "" is a well-formed value: a request with no key must still be refused."""
        _turn_on(monkeypatch, key_hash="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        assert client.get(REPORTS).status_code == 401
        assert client.get(REPORTS, headers={"X-Feedback-Key": ""}).status_code == 401


GOOD_DATE = "2999-01-01"
BAD_SETTINGS = [
    (KEY_HASH, ""), ("", GOOD_DATE), ("  ", GOOD_DATE), (KEY, GOOD_DATE), (KEY_HASH[:-1], GOOD_DATE),
    ("é" * 64, GOOD_DATE), (KEY_HASH, "soon"), (KEY_HASH, "2027-02-30"), (KEY_HASH, "20270331"),
]


class TestSwitchedOff:
    @pytest.mark.parametrize("key_hash, expires", [("", ""), *BAD_SETTINGS])
    def test_404_like_an_unknown_address(self, client, monkeypatch, key_hash, expires):
        _turn_on(monkeypatch, key_hash, expires)
        unknown = client.get("/api/no-such-thing")
        for path in (REPORTS, f"{REPORTS}/1", f"{REPORTS}?status=bogus", f"{REPORTS}/abc"):
            r = client.get(path, headers=H_KEY)
            assert (r.status_code, r.json()) == (unknown.status_code, unknown.json()) == (404, {"detail": "Not Found"})

    @pytest.mark.parametrize("key_hash, expires", BAD_SETTINGS)
    def test_startup_logs_the_problem_but_not_the_value(self, monkeypatch, caplog, key_hash, expires):
        _turn_on(monkeypatch, key_hash, expires)
        with caplog.at_level(logging.WARNING):
            log_key_problems()
        assert "FEEDBACK_KEY_" in caplog.text
        for value in (key_hash.strip(), expires):
            assert not value or value not in caplog.text

    def test_startup_logs_an_expired_key(self, monkeypatch, caplog):
        _turn_on(monkeypatch, expires="2020-01-01")
        log_key_problems()
        assert "expired" in caplog.text

    def test_startup_says_nothing_when_off_or_fine(self, monkeypatch, caplog):
        _turn_on(monkeypatch, "", "")
        log_key_problems()
        _turn_on(monkeypatch)
        log_key_problems()
        assert caplog.text == ""

    def test_env_var_names_and_any_text_is_accepted(self, monkeypatch):
        monkeypatch.setenv("FEEDBACK_KEY_HASH", "nonsense")
        monkeypatch.setenv("FEEDBACK_KEY_EXPIRES", "never")
        loaded = Settings()
        assert (loaded.feedback_key_hash, loaded.feedback_key_expires) == ("nonsense", "never")


# Routes anyone may call. Adding one here is a decision: every other route must refuse a caller who has only the key.
PUBLIC = {
    ("GET", "/"), ("GET", "/health"), ("GET", "/api/auth/signup"), ("POST", "/api/auth/register"),
    ("POST", "/api/auth/login"), ("POST", "/api/auth/forgot-password"), ("POST", "/api/auth/reset-password"),
}


@pytest.mark.usefixtures("on")
class TestKeyOpensNothingElse:
    @pytest.mark.parametrize("headers", [H_KEY, {**H_KEY, "Authorization": f"Bearer {KEY}"}], ids=["own header", "as a token"])
    def test_every_other_route_refuses_it(self, client, table, headers):  # noqa: F811
        """With a real world and campaign: their routes look those up before the login, so a made-up id would answer 404
        and prove nothing."""
        ids = {"campaign_id": table["campaign"], "world_id": table["world"]}
        others = [(m, path, own) for m, path, own in _routes(helper=False, **ids) if (m, own) not in PUBLIC]
        assert len(others) > 100  # the loop really covers the app
        opened = [f"{m} {own}" for m, path, own in others
                  if client.request(m, path, headers=headers).status_code != 401]
        assert opened == []

    def test_public_list_has_no_stale_entries(self):
        assert PUBLIC <= {(m, own) for m, _, own in _routes(helper=False)}

    def test_no_other_kind_of_route_is_missed(self):
        """The loop sees APIRoutes only; anything else must be the docs pages or the local uploads folder."""
        extra = {r.path for r in app.routes if not isinstance(r, APIRoute)}
        assert extra <= {"/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json", "/uploads"}

    def test_marking_seen_is_the_only_write(self):
        assert [(m, own) for m, _, own in _routes(helper=True) if m != "GET"] == [
            ("POST", f"{REPORTS}/{{report_id}}/seen")]


class TestLoginsDoNotOpenIt:
    def test_admin_gm_and_player_logins_are_refused(self, client, table, on):  # noqa: F811
        report_id = _sent(client, table["h_p"])
        for who in ("h_admin", "h_gm", "h_p"):
            for path in (REPORTS, f"{REPORTS}/{report_id}"):
                assert client.get(path, headers=table[who]).status_code == 401, (who, path)
            seen = client.post(f"{REPORTS}/{report_id}/seen", json={"issue_number": 1}, headers=table[who])
            assert seen.status_code == 401, who

    def test_the_admin_page_works_as_before(self, client, on):
        h, _ = make_user(client)
        h_admin, _ = make_admin(client)
        report_id = _sent(client, h)
        assert client.get("/api/admin/feedback", headers=h_admin).json()[0]["id"] == report_id
        assert client.get("/api/admin/feedback", headers={**h, **H_KEY}).status_code == 403


@pytest.mark.usefixtures("on")
class TestReports:
    def test_newest_first_done_hidden_and_status_filter(self, client):
        h, _ = make_user(client)
        new, seen, done = (_sent(client, h) for _ in range(3))
        _set(seen, status="seen")
        _set(done, status="done")

        def ids(**params):
            return [r["id"] for r in client.get(REPORTS, params=params, headers=H_KEY).json()]
        assert ids() == [seen, new]
        assert (ids(status="new"), ids(status="seen"), ids(status="done")) == ([new], [seen], [done])
        assert client.get(f"{REPORTS}/{done}", headers=H_KEY).json()["status"] == "done"

    def test_bad_status_and_ids(self, client):
        assert client.get(REPORTS, params={"status": "bogus"}, headers=H_KEY).status_code == 422
        assert client.get(f"{REPORTS}/999999", headers=H_KEY).status_code == 404
        assert client.get(f"{REPORTS}/{10**12}", headers=H_KEY).status_code == 422


@pytest.mark.usefixtures("on")
class TestMarkSeen:
    def _seen(self, client, report_id, body=None):
        return client.post(f"{REPORTS}/{report_id}/seen", json=body or {"issue_number": 42}, headers=H_KEY)

    def _row(self, report_id):
        with _SessionLocal() as db:
            row = db.get(Feedback, report_id)
            return row.status, row.admin_note

    @pytest.mark.parametrize("before, after", [
        (None, "GitHub issue #42"), ("", "GitHub issue #42"),
        ("Ask Sam first.", "Ask Sam first.\nGitHub issue #42"),
        ("GitHub issue #421", "GitHub issue #421\nGitHub issue #42"),  # a longer number is another issue
    ])
    def test_new_becomes_seen_and_the_note_only_grows(self, client, before, after):
        h, _ = make_user(client)
        report_id, other = _sent(client, h), _sent(client, h)
        _set(report_id, admin_note=before)
        r = self._seen(client, report_id)
        assert (r.status_code, r.json()) == (200, {"id": report_id, "status": "seen"})  # the note is not sent back
        assert self._row(report_id) == ("seen", after)
        assert self._row(other) == ("new", None)

    def test_same_issue_twice_adds_nothing_and_another_issue_adds_a_line(self, client):
        h, _ = make_user(client)
        report_id = _sent(client, h)
        for _ in range(2):
            assert self._seen(client, report_id).status_code == 200
        assert self._row(report_id) == ("seen", "GitHub issue #42")
        assert self._seen(client, report_id, {"issue_number": 43}).status_code == 200
        assert self._row(report_id) == ("seen", "GitHub issue #42\nGitHub issue #43")

    def test_archived_report_is_refused_unchanged(self, client):
        h, _ = make_user(client)
        report_id = _sent(client, h)
        _set(report_id, status="done", admin_note="Fixed")
        assert self._seen(client, report_id).status_code == 409
        assert self._row(report_id) == ("done", "Fixed")

    def test_a_full_note_is_refused_unchanged(self, client):
        h, _ = make_user(client)
        report_id = _sent(client, h)
        room = len("\nGitHub issue #42")
        _set(report_id, admin_note="x" * (5001 - room))
        assert self._seen(client, report_id).status_code == 409
        assert self._row(report_id) == ("new", "x" * (5001 - room))
        _set(report_id, admin_note="x" * (5000 - room))
        assert self._seen(client, report_id).status_code == 200

    @pytest.mark.parametrize("body", [
        {"issue_number": 0}, {"issue_number": -1}, {"issue_number": 2**31}, {"issue_number": "42"},
        {"issue_number": None}, {"other": 1}, {"issue_number": 42, "status": "done"},
        {"issue_number": 42, "admin_note": "x"},
    ])
    def test_anything_but_an_issue_number_is_refused(self, client, body):
        h, _ = make_user(client)
        report_id = _sent(client, h)
        assert self._seen(client, report_id, body).status_code == 422
        assert self._row(report_id) == ("new", None)

    def test_missing_report(self, client):
        assert self._seen(client, 999999).status_code == 404


@pytest.mark.usefixtures("on")
class TestWhatIsSent:
    def test_exact_report_and_nothing_private(self, client, table):  # noqa: F811
        failed = {"method": "GET", "path": "/api/x?token=QUERYSECRET", "status": 500, "code": None, "at": "t1",
                  "body": "EXTRASECRET"}
        script = {"source": "window", "message": "TypeError: x", "where": "at y", "at": "t2", "form": "EXTRASECRET"}
        report_id = _sent(client, table["h_p"], message="It broke", character_id=table["character"], context={
            "route": "/campaigns/1/characters/2?tab=QUERYSECRET#QUERYSECRET", "app_version": "abc123",
            "screen": "1920x1080", "viewport": "1280x800", "user_agent": "Firefox", "page_title": "TITLESECRET",
            "role": "player", "recent": {"failed_requests": [failed], "errors": [script]},
        })
        _set(report_id, admin_note="NOTESECRET", screenshots=["feedback/1/SHOTSECRET.png"])

        one = client.get(f"{REPORTS}/{report_id}", headers=H_KEY).json()
        assert one.pop("created_at")
        assert one == {
            "id": report_id, "kind": "bug", "message": "It broke", "status": "new",
            "page": "/campaigns/1/characters/2", "app_version": "abc123", "screen_size": "1920x1080",
            "window_size": "1280x800", "browser": "Firefox",
            "failed_requests": [{"method": "GET", "path": "/api/x", "status": 500, "code": None, "at": "t1"}],
            "script_errors": [{"source": "window", "message": "TypeError: x", "where": "at y", "at": "t2"}],
            "record_type": "character", "screenshot_count": 1,
            "names": {"sender": "user2", "world": "Yaara", "campaign": "Doomed",
                      "character": table["character_name"], "record": table["character_name"]},
        }
        # The snapshot really held data, and none of it (or anything else private) is in either reply.
        with _SessionLocal() as db:
            assert db.get(Feedback, report_id).snapshot["data"]
        listed = client.get(REPORTS, headers=H_KEY).json()
        assert {k: v for k, v in listed[0].items() if k != "created_at"} == one
        assert "SECRET" not in json.dumps([one, listed])

    @pytest.mark.parametrize("context", [
        {},
        {"route": 5, "app_version": ["x"], "screen": {"a": 1}, "viewport": [1280, 800], "user_agent": None, "recent": "x"},
        {"recent": {"failed_requests": {"a": 1}, "errors": 3}},
        {"recent": {"failed_requests": [1, None, "x"], "errors": [["x"]]}},
    ])
    def test_missing_or_wrong_typed_context_becomes_null(self, client, context):
        h, _ = make_user(client)
        _sent(client, h, context=context)
        r = client.get(REPORTS, headers=H_KEY)
        assert r.status_code == 200, r.text
        row = r.json()[0]
        assert [row[k] for k in ("page", "app_version", "screen_size", "window_size", "browser", "record_type")] == [None] * 6
        assert (row["failed_requests"], row["script_errors"]) == ([], [])

    def test_long_context_is_clipped(self, client):
        h, _ = make_user(client)
        errors = [{"message": "m" * 900, "at": str(n)} for n in range(15)]
        _sent(client, h, context={"route": "/" + "r" * 900, "recent": {
            "errors": errors, "failed_requests": [{"status": True, "path": ["x"]}]}})
        row = client.get(REPORTS, headers=H_KEY).json()[0]
        assert len(row["page"]) == 500
        assert len(row["script_errors"][0]["message"]) == 500
        assert [e["at"] for e in row["script_errors"]] == [str(n) for n in range(5, 15)]  # the latest 10
        assert row["failed_requests"] == [{"method": None, "path": None, "status": None, "code": None, "at": None}]


    def test_user_ids_in_addresses_are_masked(self, client):
        """Every route with a user id in its address: a failed call to it must not carry the id to the helper."""
        paths = [re.sub(r"\{user_id[^}]*\}", "987654", own) for _, _, own in _routes(helper=False) if "{user_id" in own]
        assert paths
        h, _ = make_user(client)
        _sent(client, h, context={"route": paths[0], "recent": {"failed_requests": [{"path": p} for p in paths]}})
        row = client.get(REPORTS, headers=H_KEY).json()[0]
        assert row["page"].endswith("/players/{id}")
        assert len(row["failed_requests"]) == len(paths)
        assert "987654" not in json.dumps(row)


class TestMakeKey:
    def test_printed_values_work_together(self, client, monkeypatch, capsys):
        make_feedback_key.main(["--days", "1"])
        printed = dict(re.findall(r"^\s*([A-Z_]+)=(\S+)$", capsys.readouterr().out, re.M))
        assert date.fromisoformat(printed["FEEDBACK_KEY_EXPIRES"]) >= _today()
        _turn_on(monkeypatch, printed["FEEDBACK_KEY_HASH"], printed["FEEDBACK_KEY_EXPIRES"])
        assert client.get(REPORTS, headers={"X-Feedback-Key": printed["APP_FEEDBACK_KEY"]}).status_code == 200

    def test_every_key_is_new_and_lasts_90_days_by_default(self):
        (key_a, hash_a, expires), (key_b, hash_b, _) = make_feedback_key.make_key(), make_feedback_key.make_key()
        assert key_a != key_b and hash_a != hash_b
        assert 89 <= (date.fromisoformat(expires) - _today()).days <= 90

    @pytest.mark.parametrize("days", ["0", "-1", "366"])
    def test_other_lengths_are_refused(self, days, capsys):
        with pytest.raises(SystemExit):
            make_feedback_key.main(["--days", days])
        assert "APP_FEEDBACK_KEY" not in capsys.readouterr().out
