"""Regenerate TypeScript kind literals from the shared catalogs when Node is available."""

from __future__ import annotations

import shutil
import subprocess

from station.paths import FRONTEND

_ROOT = FRONTEND
_SCRIPT = _ROOT / "scripts" / "sync-contracts.mjs"


def sync_shared() -> None:
    node = shutil.which("node")
    if not node or not _SCRIPT.is_file():
        return
    subprocess.run([node, str(_SCRIPT)], check=False, cwd=_ROOT)
