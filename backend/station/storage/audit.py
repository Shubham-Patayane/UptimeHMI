"""The audit trail: append-only entries in a hash chain.

Entries are never pruned. Each carries `prev_hash` and `hash = SHA-256(prev_hash || canonical JSON
of {seq, at, actor, action, detail})`, the first entry chaining from 32 zero bytes, so an edited,
removed or reordered entry breaks the chain.

The latest hash and entry count live in `audit_head` (same transaction as each append) and, for a
file database, in a sidecar next to the SQLite file. Deleting rows from the end of `entries` leaves
the remaining chain intact, so verify compares that head as well."""

import hashlib
import json
import sqlite3
from typing import Any

from station.core import wire
from station.core.wire import dumps, loads
from station.storage.sidecar import read_sidecar, write_sidecar

GENESIS = bytes(32)
_ENTRIES = """
    CREATE TABLE IF NOT EXISTS {name} (
      seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
      detail TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL
    )
"""
_APPEND_ONLY = tuple(
    f"CREATE TRIGGER IF NOT EXISTS entries_no_{verb.lower()} BEFORE {verb} ON entries "
    "BEGIN SELECT RAISE(ABORT, 'The audit trail is append-only'); END"
    for verb in ("UPDATE", "DELETE")
)
_HEAD = """
    CREATE TABLE IF NOT EXISTS audit_head (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      seq INTEGER NOT NULL, hash TEXT NOT NULL, entries INTEGER NOT NULL
    )
"""
_HEAD_LOCK = (
    "CREATE TRIGGER IF NOT EXISTS audit_head_no_delete BEFORE DELETE ON audit_head "
    "BEGIN SELECT RAISE(ABORT, 'The audit head is append-only'); END"
)


def open_database(path: str) -> sqlite3.Connection:
    db = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
    db.row_factory = sqlite3.Row
    return db


def entry_hash(prev_hash: bytes, seq: int, at: int, actor: str, action: str, detail: str) -> bytes:
    canonical = json.dumps(
        {"seq": seq, "at": at, "actor": actor, "action": action, "detail": detail},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(prev_hash + canonical.encode()).digest()


def append_entry(db: sqlite3.Connection, at: int, actor: str, action: str, detail: str) -> None:
    """Chain one entry onto the last. The caller holds a write transaction, so no other
    connection can append between reading the head and inserting."""
    head = db.execute("SELECT seq, hash FROM entries ORDER BY seq DESC LIMIT 1").fetchone()
    seq, prev = (head["seq"] + 1, bytes.fromhex(head["hash"])) if head else (1, GENESIS)
    digest = entry_hash(prev, seq, at, actor, action, detail)
    db.execute(
        "INSERT INTO entries (seq, at, actor, action, detail, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (seq, at, actor, action, detail, prev.hex(), digest.hex()),
    )
    _store_head(db, seq, digest.hex(), seq)


def _head_row(db: sqlite3.Connection) -> sqlite3.Row | None:
    try:
        return db.execute("SELECT seq, hash, entries FROM audit_head WHERE id = 1").fetchone()
    except sqlite3.OperationalError:
        return None


def _store_head(db: sqlite3.Connection, seq: int, digest: str, entries: int) -> None:
    db.execute(
        "INSERT INTO audit_head (id, seq, hash, entries) VALUES (1, ?, ?, ?) "
        "ON CONFLICT(id) DO UPDATE SET seq = excluded.seq, hash = excluded.hash, entries = excluded.entries",
        (seq, digest, entries),
    )


def prepare_entries(db: sqlite3.Connection, path: str = ":memory:") -> None:
    """Create the chained audit table, or migrate an unchained one by hashing its rows in insertion order."""
    db.execute("BEGIN IMMEDIATE")
    try:
        columns = {column["name"] for column in db.execute("PRAGMA table_info(entries)")}
        if columns and "hash" not in columns:
            db.execute(_ENTRIES.format(name="entries_chained"))
            prev = GENESIS
            rows = db.execute(
                "SELECT at, actor, action, detail FROM entries ORDER BY rowid"
            ).fetchall()
            for seq, row in enumerate(rows, 1):
                digest = entry_hash(
                    prev, seq, row["at"], row["actor"], row["action"], row["detail"]
                )
                db.execute(
                    "INSERT INTO entries_chained (seq, at, actor, action, detail, prev_hash, hash) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (
                        seq,
                        row["at"],
                        row["actor"],
                        row["action"],
                        row["detail"],
                        prev.hex(),
                        digest.hex(),
                    ),
                )
                prev = digest
            db.execute("DROP TABLE entries")
            db.execute("ALTER TABLE entries_chained RENAME TO entries")
        else:
            db.execute(_ENTRIES.format(name="entries"))
        db.execute("CREATE INDEX IF NOT EXISTS entry_time ON entries(at)")
        for statement in _APPEND_ONLY:
            db.execute(statement)
        db.execute(_HEAD)
        db.execute(_HEAD_LOCK)
        if _head_row(db) is None:
            sidecar = read_sidecar(path)
            last = db.execute("SELECT seq, hash FROM entries ORDER BY seq DESC LIMIT 1").fetchone()
            count = db.execute("SELECT count(*) FROM entries").fetchone()[0]
            # A sidecar from a previous run is the surviving head if the table row was removed.
            if sidecar is not None and sidecar["entries"] >= 0:
                _store_head(db, sidecar["seq"], sidecar["hash"], sidecar["entries"])
            elif last:
                _store_head(db, last["seq"], last["hash"], count)
            else:
                _store_head(db, 0, GENESIS.hex(), 0)
    except BaseException:
        db.execute("ROLLBACK")
        raise
    db.execute("COMMIT")
    sync_sidecar(path, db)


def sync_sidecar(path: str, db: sqlite3.Connection) -> None:
    """Copy the committed head to the sidecar. A crash between COMMIT and this write leaves the
    sidecar behind; verify still trusts a matching table head."""
    held = _head_row(db)
    if held is None:
        return
    write_sidecar(path, held["seq"], held["hash"], held["entries"])


def verify_chain(db: sqlite3.Connection, path: str = ":memory:") -> dict[str, Any]:
    """Recompute the audit chain and compare it with the stored head. `firstBroken` is the seq of
    the first entry whose link, position or content does not match, or the first missing seq when
    rows were removed from the end."""
    prev, expected, count = GENESIS, 1, 0
    for row in db.execute("SELECT * FROM entries ORDER BY seq"):
        count += 1
        digest = entry_hash(prev, row["seq"], row["at"], row["actor"], row["action"], row["detail"])
        if row["seq"] != expected or row["prev_hash"] != prev.hex() or row["hash"] != digest.hex():
            return {"intact": False, "entries": count, "firstBroken": row["seq"], "head": None}
        prev, expected = digest, expected + 1
    head = prev.hex() if count else None
    stored = _head_row(db)
    sidecar = read_sidecar(path)
    last_hash = prev.hex() if count else GENESIS.hex()
    expected_head = {"seq": count, "hash": last_hash, "entries": count}
    table_ok = stored is not None and dict(stored) == expected_head
    sidecar_matches = sidecar is None or (
        sidecar["seq"] == count and sidecar["hash"] == last_hash and sidecar["entries"] == count
    )
    # A sidecar that is merely behind the table (crash after COMMIT) is not a tail deletion.
    sidecar_behind = (
        sidecar is not None
        and stored is not None
        and sidecar["entries"] < stored["entries"]
        and table_ok
    )
    if table_ok and (sidecar_matches or sidecar_behind):
        return {"intact": True, "entries": count, "firstBroken": None, "head": head}
    recorded = stored["entries"] if stored is not None else sidecar["entries"] if sidecar else count
    first = count + 1 if count < recorded else (1 if count == 0 else count)
    return {"intact": False, "entries": count, "firstBroken": first, "head": None}


def append_entries(path: str, entries: list[dict[str, Any]], source: str = "") -> int:
    """Add activity to a station database from outside its station (the projects supervisor), whether
    or not the station runs; its panels see the entries on the next tick.

    With a `source`, entries carry that source's `seq` numbers. Any at or below the last accepted
    number were stored before, so a retried upload adds nothing twice. Returns that number."""
    db = open_database(path)
    try:
        prepare_entries(db, path)
        db.execute("BEGIN IMMEDIATE")
        try:
            key = f"hostJournal:{source}"
            row = (
                db.execute("SELECT payload FROM settings WHERE key = ?", (key,)).fetchone()
                if source
                else None
            )
            done = loads(row["payload"]) if row else 0
            for entry in entries:
                if source and entry["seq"] <= done:
                    continue
                append_entry(
                    db,
                    entry.get("at", wire.now()),
                    entry["actor"],
                    entry["action"],
                    entry["detail"],
                )
                done = entry.get("seq", done)
            if source:
                db.execute(
                    "INSERT INTO settings (key, payload) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET payload = excluded.payload",
                    (key, dumps(done)),
                )
        except BaseException:
            db.execute("ROLLBACK")
            raise
        db.execute("COMMIT")
        sync_sidecar(path, db)
        return done
    finally:
        db.close()
