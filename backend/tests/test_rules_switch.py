"""
RULES_ENABLED=false (production until the D&D rules are ready): production-ready T5.

  - TestRoutes: a server started with the switch off has no rules routes at all, and keeps every world-building one.
  - TestCampaignMode: campaigns can only be world-building while it is off, for an admin as well.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import main
from config import Settings, settings
from tests.conftest import make_admin, make_user

BACKEND = Path(__file__).resolve().parents[1]
RULES_PREFIXES = (
    "/api/characters", "/races", "/backgrounds", "/feats", "/api/classes", "/api/encyclopedia", "/api/gm/tools/loot-tables",
)


def _is_rules(path: str) -> bool:
    return path.startswith(RULES_PREFIXES) or "/encounters" in path


def _paths(app) -> set[str]:
    return {r.path for r in app.routes}


class TestRoutes:
    def test_on_by_default(self):
        assert Settings.model_fields["rules_enabled"].default is True

    def test_switched_off_server_has_no_rules_routes(self):
        # A real start with the variable set, the way Render does it: main.py mounts routers at import.
        out = subprocess.run(
            [sys.executable, "-c", "import json, main; print(json.dumps([r.path for r in main.app.routes]))"],
            cwd=BACKEND, env={**os.environ, "RULES_ENABLED": "false"}, capture_output=True, text=True, timeout=120,
        )
        assert out.returncode == 0, out.stderr
        off = set(json.loads(out.stdout.strip().splitlines()[-1]))
        on = _paths(main.app)
        assert {p for p in off if _is_rules(p)} == set()
        assert on - off == {p for p in on if _is_rules(p)}, "the switch removed something that is not rules content"
        for prefix in RULES_PREFIXES:
            assert any(p.startswith(prefix) for p in on), f"{prefix} matches no route: the list above is stale"


class TestCampaignMode:
    def test_an_admins_campaign_is_forced_to_worldbuilding(self, client, monkeypatch):
        monkeypatch.setattr(settings, "rules_enabled", False)
        headers, _ = make_admin(client)
        r = client.post("/api/gm/campaigns", json={"name": "Yaara", "campaign_mode": "full"}, headers=headers)
        assert r.status_code == 201, r.text
        assert r.json()["campaign_mode"] == "worldbuilding"
        r = client.put(f"/api/gm/campaigns/{r.json()['id']}", json={"campaign_mode": "full"}, headers=headers)
        assert r.json()["campaign_mode"] == "worldbuilding"

    def test_full_mode_still_works_with_rules_on(self, client):
        headers, _ = make_user(client)
        r = client.post("/api/gm/campaigns", json={"name": "Yaara", "campaign_mode": "full"}, headers=headers)
        assert r.json()["campaign_mode"] == "full"
