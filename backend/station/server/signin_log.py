"""Who signed in to the server, when and from where.

One JSON object per line in `sign-ins/sign-ins-0001.jsonl`. After a restart the newest file is
continued; once it holds 5 MB the next number starts. A line is only ever added, so a power cut can
cost the last line but never the file. Only administrators read, download or delete these files, and
a deletion is itself written to the log.
"""

import json
import logging
import re
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, Response

from station.server.replies import Json, Reply
from station.server.sessions import Sessions

log = logging.getLogger("uptime_hmi")
FILE_BYTES = 5 * 1024 * 1024
SHOWN = 200
_NAME = re.compile(r"sign-ins-(\d{4,8})\.jsonl")


class SignInLog:
    def __init__(self, folder: Path, file_bytes: int = FILE_BYTES) -> None:
        self.folder = folder
        self._file_bytes = file_bytes
        self._lock = threading.Lock()
        self._number = max(self._numbers(), default=1)

    def _numbers(self) -> list[int]:
        if not self.folder.is_dir():
            return []
        found = (_NAME.fullmatch(item.name) for item in self.folder.iterdir())
        return sorted(int(match[1]) for match in found if match)

    def _path(self, number: int) -> Path:
        return self.folder / f"sign-ins-{number:04}.jsonl"

    def add(self, event: str, **details: Any) -> None:
        """Never raises: a full disk must not keep people from signing in."""
        at = datetime.now().astimezone().isoformat(timespec="seconds")
        line = json.dumps({"at": at, "event": event, **details}, ensure_ascii=False).encode()
        try:
            with self._lock:
                self.folder.mkdir(parents=True, exist_ok=True)
                path = self._path(self._number)
                if path.is_file() and path.stat().st_size + len(line) >= self._file_bytes:
                    self._number += 1
                    path = self._path(self._number)
                with path.open("a+b") as file:
                    if file.tell():
                        file.seek(-1, 2)
                        if file.read(1) != b"\n":  # Cut off by a power failure.
                            line = b"\n" + line
                    file.write(line + b"\n")
        except OSError:
            log.exception("Cannot write the sign-in log")

    def files(self) -> list[dict[str, Any]]:
        """Newest first."""
        return [
            {"name": path.name, "size": path.stat().st_size}
            for path in map(self._path, reversed(self._numbers()))
        ]

    def find(self, name: str) -> Path:
        match = _NAME.fullmatch(name)
        path = self._path(int(match[1])) if match else None
        if path is None or path.name != name or not path.is_file():
            raise Reply(404, "This log file no longer exists")
        return path

    def latest(self, name: str) -> list[dict[str, Any]]:
        """The last entries of one file, newest first. A damaged line is left out."""
        entries = []
        for line in reversed(self.find(name).read_bytes().splitlines()):
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            if isinstance(entry, dict):
                entries.append(entry)
            if len(entries) == SHOWN:
                break
        return entries

    def delete(self, name: str) -> None:
        with self._lock:
            path = self.find(name)
            path.unlink()
            if path == self._path(self._number):
                self._number += 1


def install_signin_log(app: FastAPI, folder: Path, sessions: Sessions) -> None:
    book = SignInLog(folder)
    sessions.record = book.add

    def administrator(request: Request) -> dict[str, Any]:
        user = sessions.identify(request).user
        # Not the local engineer either: without users, everybody at the PC would be one.
        if user["role"] != "admin":
            raise Reply(403, "Admin access required")
        return user

    @app.get("/api/sign-ins")
    def show(request: Request, file: str = "") -> Response:
        administrator(request)
        files = book.files()
        name = file or (files[0]["name"] if files else "")
        return Json({"files": files, "file": name, "entries": book.latest(name) if name else []})

    @app.get("/api/sign-ins/{name}")
    def download(name: str, request: Request) -> Response:
        administrator(request)
        return FileResponse(book.find(name), media_type="application/jsonl", filename=name)

    @app.delete("/api/sign-ins/{name}")
    def delete(name: str, request: Request) -> Response:
        user = administrator(request)
        try:
            book.delete(name)
        except OSError as error:
            raise Reply(507, f"Cannot delete this file: {error}") from None
        address = request.client.host if request.client else None
        book.add("log-deleted", user=user["name"], role="admin", address=address, file=name)
        return show(request)
