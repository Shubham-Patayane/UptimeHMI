"""Compile a project widget script to JavaScript for the sandboxed frame."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from station.core.wire import InputError
from station.paths import FRONTEND

COMPILED = "compiled.js"
_ROOT = FRONTEND
_SCRIPT = _ROOT / "scripts" / "compile-widget.mjs"


def needs_compile(entry: str) -> bool:
    return entry.endswith((".ts", ".tsx"))


def compile_widget(source: str, entry: str) -> str:
    """Return JavaScript for `entry`. Raises InputError with the compiler message."""
    if not needs_compile(entry):
        return source
    node = shutil.which("node")
    if not node or not _SCRIPT.is_file():
        raise InputError(
            "TypeScript widgets need Node.js on the station to compile. Packaged stations and Docker accept .js widgets"
        )
    try:
        ran = subprocess.run(
            [node, str(_SCRIPT), entry],
            input=source,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=20,
            check=False,
            cwd=_ROOT if (_ROOT / "package.json").is_file() else None,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise InputError(f"Could not compile {entry}: {error}") from None
    if ran.returncode != 0:
        detail = (ran.stderr or ran.stdout or "compile failed").strip()
        raise InputError(f"Could not compile {entry}: {detail}")
    compiled = ran.stdout
    if not compiled.strip():
        raise InputError(f"Could not compile {entry}: compiler produced no JavaScript")
    return compiled


def write_compiled(folder: Path, entry: str, source: str) -> None:
    compiled = compile_widget(source, entry)
    (folder / COMPILED).write_text(compiled, encoding="utf-8")
