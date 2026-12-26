"""
Production-ready T6: SIGNUP_CODE. Blank = open sign-up; set = registering needs the code, checked on the server.
"""
import pytest

from auth import rate_limit
from config import Settings, settings
from tests.conftest import auth_headers, register

CODE = "Dragon-42-é"  # non-ASCII on purpose: hmac.compare_digest refuses it as a str


@pytest.fixture
def code(monkeypatch):
    monkeypatch.setattr(settings, "signup_code", CODE)


def _signup(client, n=1, **extra):
    return client.post("/api/auth/register", json={
        "email": f"p{n}@example.com", "username": f"player{n}", "password": "password123", **extra,
    })


class TestOpenSignup:
    def test_blank_code_means_anyone_can_register(self, client):
        assert client.get("/api/auth/signup").json() == {"code_required": False}
        assert _signup(client).status_code == 201

    def test_a_code_sent_anyway_is_ignored(self, client):
        assert _signup(client, signup_code="anything").status_code == 201

    def test_spaces_only_counts_as_blank(self, client, monkeypatch):
        monkeypatch.setattr(settings, "signup_code", "   ")
        assert client.get("/api/auth/signup").json() == {"code_required": False}
        assert _signup(client).status_code == 201

    def test_env_var_name(self, monkeypatch):
        monkeypatch.setenv("SIGNUP_CODE", "abc")
        assert Settings().signup_code == "abc"


@pytest.mark.usefixtures("code")
class TestCodeRequired:
    def test_info_says_so_without_revealing_it(self, client):
        resp = client.get("/api/auth/signup")
        assert resp.json() == {"code_required": True}

    def test_right_code_registers(self, client):
        assert _signup(client, signup_code=CODE).status_code == 201

    def test_spaces_around_a_pasted_code_are_ignored(self, client):
        assert _signup(client, signup_code=f"  {CODE}\n").status_code == 201

    @pytest.mark.parametrize("given", ["wrong", CODE.lower(), CODE[:-1], CODE + "x"])
    def test_wrong_code_creates_no_account(self, client, given):
        resp = _signup(client, signup_code=given)
        assert resp.status_code == 403
        assert CODE not in resp.text
        assert client.post("/api/auth/login", json={
            "email": "p1@example.com", "password": "password123"}).status_code == 401

    @pytest.mark.parametrize("extra", [{}, {"signup_code": None}, {"signup_code": ""}, {"signup_code": "  "}])
    def test_missing_code_is_refused(self, client, extra):
        assert _signup(client, **extra).status_code == 403

    def test_without_the_code_a_taken_email_looks_like_a_free_one(self, client):
        _signup(client, signup_code=CODE)
        taken, free = _signup(client, signup_code="wrong"), _signup(client, 2, signup_code="wrong")
        assert (taken.status_code, taken.json()) == (free.status_code, free.json())


class TestExistingAccounts:
    def test_setting_or_changing_the_code_never_affects_them(self, client, monkeypatch):
        register(client)
        monkeypatch.setattr(settings, "signup_code", "first")
        assert client.get("/api/auth/me", headers=auth_headers(client)).status_code == 200
        monkeypatch.setattr(settings, "signup_code", "second")
        assert client.get("/api/auth/me", headers=auth_headers(client)).status_code == 200


@pytest.mark.usefixtures("code")
class TestWrongCodeLimit:
    def test_too_many_wrong_codes_blocks_even_the_right_one(self, client):
        for n in range(rate_limit.SIGNUP_CODE.limit):  # a new email each time doesn't dodge it
            assert _signup(client, n, signup_code="wrong").status_code == 403
        blocked = _signup(client, 99, signup_code=CODE)
        assert blocked.status_code == 429 and int(blocked.headers["Retry-After"]) > 0

    def test_a_missing_code_is_not_a_guess(self, client):
        for _ in range(rate_limit.SIGNUP_CODE.limit + 1):
            assert _signup(client).status_code == 403
        assert _signup(client, signup_code=CODE).status_code == 201

    def test_the_block_does_not_touch_login(self, client, monkeypatch):
        monkeypatch.setattr(settings, "signup_code", "")
        register(client)
        monkeypatch.setattr(settings, "signup_code", CODE)
        for n in range(rate_limit.SIGNUP_CODE.limit):
            _signup(client, n, signup_code="wrong")
        assert client.get("/api/auth/me", headers=auth_headers(client)).status_code == 200
