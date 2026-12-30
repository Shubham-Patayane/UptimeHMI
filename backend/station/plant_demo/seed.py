"""Create the demo project in a projects directory."""

import argparse
import asyncio
import logging
import shutil
import sqlite3
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from station.core.project import parse_project
from station.core.wire import InputError
from station.plant_demo.build import ACTOR, ENDPOINTS
from station.plant_demo.hot_water import hot_water
from station.server.projects import Manager
from station.storage.journal import Journal
from station.sync.config import is_safe_id

PLANTS: dict[str, Callable[[], dict[str, Any]]] = {"hot-water": hot_water}

log = logging.getLogger("uptime_hmi")

# --- Seeding --------------------------------------------------------------------------------------


def _remove(manager: Manager, project_id: str) -> None:
    """Delete one project folder, which must be a real directory directly inside the projects directory."""
    folder = manager.directory / project_id
    if (
        not is_safe_id(project_id)
        or folder.is_symlink()
        or folder.is_junction()
        or not folder.is_dir()
        or folder.resolve().parent != manager.directory.resolve()
    ):
        raise RuntimeError(f"Refusing to remove {folder}")
    shutil.rmtree(folder)
    manager.entries.pop(project_id, None)


def seed(directory: str | Path, reset: bool = False) -> list[str]:
    """Create the demo project in `directory` and return the IDs of the projects removed first.
    Raises RuntimeError while a projects server owns the directory."""
    manager = Manager(directory)
    try:
        removed = sorted(manager.entries) if reset else []
        if reset:
            for project_id in removed:
                _remove(manager, project_id)
            # Leftovers of a create that was interrupted before its rename.
            for item in manager.directory.glob(".creating-*"):
                if item.is_dir() and not item.is_symlink() and not item.is_junction():
                    shutil.rmtree(item)
        elif clash := [project_id for project_id in PLANTS if project_id in manager.entries]:
            raise RuntimeError(
                f"Already exists: {', '.join(clash)}. Use --reset to replace every project."
            )
        for project_id, build in PLANTS.items():
            project = parse_project(build())
            manager.create(project_id, project["name"])
            journal = Journal(str(manager.directory / project_id / "station.sqlite"))
            try:
                journal.publish(manager.entries[project_id].saved, project, ACTOR, {})
            finally:
                journal.close()
        return removed
    finally:
        asyncio.run(manager.close())


def first_start(directory: str | Path) -> None:
    """Give a new installation the demo project. A server that ran here before has left `owner.sqlite`,
    so a demo project somebody deleted stays deleted. Without it the server starts all the same."""
    if (Path(directory) / "owner.sqlite").exists():
        return
    try:
        seed(directory)
    except RuntimeError, OSError, sqlite3.Error, InputError:
        log.exception("Cannot create the demo project")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="python -m station.plant_demo",
        description="Create the hot-water demo project. Stop the projects server first.",
    )
    parser.add_argument(
        "--data", type=Path, default=Path("data") / "projects", help="projects directory"
    )
    parser.add_argument("--reset", action="store_true", help="remove every existing project first")
    args = parser.parse_args(argv)
    try:
        removed = seed(args.data, args.reset)
    except (RuntimeError, OSError, InputError) as error:
        sys.exit(f"UptimeHMI: {error}")
    if removed:
        print(f"Removed projects: {', '.join(removed)}")
    print(f"Created projects in {args.data}: {', '.join(PLANTS)}")
    print("\nStart the simulated PLC in its own terminal:")
    print("  uv run uptimehmi-opc-demo --plant heating   # " + ENDPOINTS["hot-water"])
    print("\nThen start the projects server (the simulated PLC is approved already):")
    print("  uv run uptimehmi-projects")
    print("\nStart the project on /projects, then OPC UA > Connect. Event scripts start disabled.")


if __name__ == "__main__":
    main()
