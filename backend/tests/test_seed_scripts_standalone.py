"""Every seed script must work when run ON ITS OWN, as production and scripts/e2e-up.sh run them.

The rest of the suite cannot see this: conftest imports `main`, which registers every model, so a seed that imports
only its own model looks fine here. Run alone, the first flush died with NoReferencedTableError ("could not find
table 'campaigns'") because every compendium table's owner_id is a foreign key to campaigns (CampaignOwned).
Each script is imported in a FRESH Python process and its mappers configured, which is exactly what failed.
No database connection is made (the engine connects lazily).
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
SEEDS = sorted(p.stem for p in BACKEND.glob("seed_*.py"))


def test_the_seed_list_is_not_empty():
    assert "seed_classes" in SEEDS and "seed_items" in SEEDS


@pytest.mark.parametrize("seed", SEEDS)
def test_seed_script_configures_its_mappers_standalone(seed):
    code = (
        f"import {seed}\n"
        "from sqlalchemy.orm import configure_mappers\n"
        "from shared.database import Base\n"
        "configure_mappers()\n"
        "for t in Base.metadata.sorted_tables:\n"
        "    for fk in t.foreign_keys:\n"
        "        fk.column\n"  # raises NoReferencedTableError if the target table was never registered
    )
    env = {**os.environ, "PYTHONIOENCODING": "utf-8"}
    result = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env,
                            capture_output=True, text=True, timeout=120)
    assert result.returncode == 0, f"{seed} fails when run on its own:\n{result.stderr[-2000:]}"
