"""seed_e2e.py's refusal: the e2e tooling (seed_e2e.py, scripts/e2e-up.sh) may only ever touch a local *_e2e or
*_e2e_<n> database. The dev database holds hand-built demo data; the test database is pytest's. Both must be refused,
and the slot → database / port mapping must stay what scripts/e2e-up.sh and frontend/e2e assume."""
import pytest

import seed_e2e

DEV = "postgresql://postgres:pw@localhost:5432/dnd_app_dev"


@pytest.mark.parametrize("name", ["dnd_app_dev", "dnd_app_test", "dnd_app", "postgres", "dnd_app_e2e_dev",
                                  "dnd_app_e2e_0", "dnd_app_e2ex", "e2e", ""])
def test_refuses_any_database_that_is_not_an_e2e_one(name):
    with pytest.raises(SystemExit):
        seed_e2e.require_e2e_database(f"postgresql://postgres:pw@localhost:5432/{name}")


@pytest.mark.parametrize("name", ["dnd_app_e2e", "dnd_app_e2e_1", "dnd_app_e2e_2", "dnd_app_e2e_12"])
def test_accepts_e2e_databases(name):
    seed_e2e.require_e2e_database(f"postgresql://postgres:pw@localhost:5432/{name}")


def test_refuses_a_remote_host_even_for_an_e2e_name():
    with pytest.raises(SystemExit):
        seed_e2e.require_e2e_database("postgresql://postgres:pw@db.example.com:5432/dnd_app_e2e")


def test_slot_url_swaps_the_database_and_keeps_the_credentials(monkeypatch):
    monkeypatch.delenv("E2E_DATABASE_URL", raising=False)
    assert seed_e2e.e2e_database_url(0, DEV).endswith("/dnd_app_e2e")
    url = seed_e2e.e2e_database_url(2, DEV)
    assert url.endswith("/dnd_app_e2e_2") and "postgres:pw@localhost" in url


def test_an_override_url_is_checked_too(monkeypatch):
    monkeypatch.setenv("E2E_DATABASE_URL", DEV)
    with pytest.raises(SystemExit):
        seed_e2e.e2e_database_url(0, DEV)


@pytest.mark.parametrize("raw", ["-1", "two", "1.5"])
def test_bad_slots_are_refused(raw):
    with pytest.raises(SystemExit):
        seed_e2e.slot_from_env(raw)


def test_each_slot_has_its_own_uploads_and_fixture():
    assert seed_e2e.uploads_dir_for_slot(0) != seed_e2e.uploads_dir_for_slot(1)
    assert seed_e2e.fixture_path_for_slot(3).name == "fixture.slot-3.json"
