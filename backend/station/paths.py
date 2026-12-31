"""Where the station finds files that are not Python: contracts, the built UI and Node scripts.

A source checkout keeps them in the repository. An installed package carries copies beside this
module, and a packaged executable carries the built UI beside itself.
"""

from __future__ import annotations

import sys
from pathlib import Path

PACKAGE = Path(__file__).resolve().parent
REPOSITORY = PACKAGE.parents[1]
FRONTEND = REPOSITORY / "frontend"


def is_packaged() -> bool:
    """Whether this is the packaged app, not a source checkout or an installed package."""
    return bool(getattr(sys, "frozen", False)) or "__compiled__" in globals()


def contract(name: str) -> Path:
    """Find a JSON contract that Python and TypeScript both read.

    Args:
        name: File name inside ``contracts/``, such as ``layout.json``.

    Returns:
        The path of the first copy that exists.

    Raises:
        FileNotFoundError: If neither the repository nor the package holds it.
    """
    for candidate in (REPOSITORY / "contracts" / name, PACKAGE / "contracts" / name):
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(f"Contract contracts/{name} is missing")


def built_ui() -> Path:
    """Find the folder holding the built browser app.

    Returns:
        The folder with ``index.html``. It may not exist before the first build.
    """
    if meipass := getattr(sys, "_MEIPASS", None):
        return Path(meipass) / "dist"
    if "__compiled__" in globals():
        return PACKAGE.parent / "dist"
    return FRONTEND / "apps" / "hmi" / "dist"
