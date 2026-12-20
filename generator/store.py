"""SQLite writer for the generated dataset."""

from __future__ import annotations

import hashlib
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from generator.activity import (
    ADDED,
    DELETED,
    ENCRYPTED,
    MODIFIED,
    AttackMeta,
    SnapshotRows,
)
from generator.catalog import DEPARTMENTS, User
from generator.tree import FileTree

SCHEMA = """
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL,
                    kind TEXT NOT NULL);
CREATE TABLE files (id INTEGER PRIMARY KEY, path TEXT NOT NULL, parent_path TEXT,
                    parent_id INTEGER NOT NULL, ext TEXT NOT NULL, is_dir INTEGER NOT NULL,
                    department TEXT, depth INTEGER NOT NULL);
CREATE TABLE snapshots (id INTEGER PRIMARY KEY, day INTEGER NOT NULL, taken_at TEXT NOT NULL,
                        taken_at_epoch INTEGER NOT NULL, file_count INTEGER NOT NULL,
                        total_bytes REAL NOT NULL, changed_count INTEGER NOT NULL,
                        modified_count INTEGER NOT NULL, added_count INTEGER NOT NULL,
                        deleted_count INTEGER NOT NULL, encrypted_count INTEGER NOT NULL,
                        newly_encrypted_count INTEGER NOT NULL, avg_entropy REAL NOT NULL,
                        is_clean INTEGER NOT NULL);
CREATE TABLE file_versions (file_id INTEGER NOT NULL, snapshot_id INTEGER NOT NULL,
                            size INTEGER NOT NULL, entropy REAL NOT NULL,
                            modified_at INTEGER NOT NULL, modified_by INTEGER NOT NULL,
                            status INTEGER NOT NULL);
CREATE TABLE processes (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE file_events (snapshot_id INTEGER NOT NULL, file_id INTEGER NOT NULL,
                          at INTEGER NOT NULL, user_id INTEGER NOT NULL,
                          process_id INTEGER NOT NULL);
CREATE TABLE attack_meta (patient_zero_file_id INTEGER NOT NULL, actor TEXT NOT NULL,
                          process TEXT NOT NULL, first_seen_snapshot_id INTEGER NOT NULL,
                          started_at INTEGER NOT NULL);
"""

INDEXES = """
CREATE INDEX idx_versions_snapshot_status ON file_versions (snapshot_id, status);
CREATE INDEX idx_versions_file ON file_versions (file_id);
CREATE INDEX idx_events_file ON file_events (file_id, at);
"""


def iso(epoch: int) -> str:
    return datetime.fromtimestamp(epoch, UTC).isoformat().replace("+00:00", "Z")


class DatasetWriter:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        if tmp.exists():
            tmp.unlink()
        self.final_path = path
        self.tmp_path = tmp
        self.conn = sqlite3.connect(tmp)
        self.conn.executescript(
            "PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA page_size=8192;"
        )
        self.conn.executescript(SCHEMA)
        self.prev_encrypted = 0
        self.process_ids: dict[str, int] = {}

    def write_meta(self, items: dict[str, str]) -> None:
        self.conn.executemany("INSERT INTO meta VALUES (?, ?)", sorted(items.items()))

    def write_users(self, users: list[User]) -> None:
        self.conn.executemany(
            "INSERT INTO users VALUES (?, ?, ?, ?)",
            [(i, u.name, u.department, u.kind) for i, u in enumerate(users)],
        )

    def write_tree(self, tree: FileTree) -> None:
        rows = []
        for i, path in enumerate(tree.paths):
            p = int(tree.parent[i])
            dept = DEPARTMENTS[int(tree.dept[i])].name if tree.dept[i] >= 0 else None
            rows.append(
                (
                    i,
                    path,
                    tree.paths[p] if p >= 0 else None,
                    p,
                    tree.ext[i],
                    int(tree.is_dir[i]),
                    dept,
                    int(tree.depth[i]),
                )
            )
        self.conn.executemany("INSERT INTO files VALUES (?, ?, ?, ?, ?, ?, ?, ?)", rows)

    def write_snapshot(self, snap: SnapshotRows) -> None:
        st = snap.status
        alive = st != DELETED
        encrypted = int((st == ENCRYPTED).sum())
        newly = encrypted - self.prev_encrypted
        self.prev_encrypted = encrypted
        modified = int((st == MODIFIED).sum())
        added = int((st == ADDED).sum())
        deleted = int((st == DELETED).sum())
        self.conn.execute(
            "INSERT INTO snapshots VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                snap.day,
                snap.day,
                iso(snap.taken_at),
                snap.taken_at,
                int(alive.sum()),
                float(snap.size[alive].sum()),
                modified + added + deleted + newly,
                modified,
                added,
                deleted,
                encrypted,
                newly,
                round(float(snap.entropy[alive].mean()), 4),
                int(encrypted == 0),
            ),
        )
        snapshot_ids = np.full(len(snap.file_ids), snap.day, dtype=np.int64)
        rows = zip(
            snap.file_ids.tolist(),
            snapshot_ids.tolist(),
            snap.size.astype(np.int64).tolist(),
            snap.entropy.tolist(),
            snap.modified_at.tolist(),
            snap.modified_by.astype(np.int64).tolist(),
            snap.status.astype(np.int64).tolist(),
            strict=True,
        )
        self.conn.executemany("INSERT INTO file_versions VALUES (?, ?, ?, ?, ?, ?, ?)", rows)
        event_rows = []
        for at, node, user, proc in snap.events:
            if proc not in self.process_ids:
                self.process_ids[proc] = len(self.process_ids) + 1
                self.conn.execute(
                    "INSERT INTO processes VALUES (?, ?)", (self.process_ids[proc], proc)
                )
            event_rows.append((snap.day, node, at, user, self.process_ids[proc]))
        self.conn.executemany("INSERT INTO file_events VALUES (?, ?, ?, ?, ?)", event_rows)

    def write_attack(self, meta: AttackMeta) -> None:
        self.conn.execute(
            "INSERT INTO attack_meta VALUES (?, ?, ?, ?, ?)",
            (
                meta.patient_zero_file_id,
                meta.actor,
                meta.process,
                meta.first_seen_snapshot_id,
                meta.started_at,
            ),
        )

    def finish(self) -> None:
        self.conn.executescript(INDEXES)
        self.conn.commit()
        self.conn.execute("ANALYZE")
        self.conn.commit()
        self.conn.close()
        self.tmp_path.replace(self.final_path)


def fingerprint(path: Path) -> str:
    """Content hash of every table, in a stable order (independent of page layout)."""
    h = hashlib.sha256()
    conn = sqlite3.connect(path)
    try:
        for table, order in (
            ("meta", "key"),
            ("users", "id"),
            ("files", "id"),
            ("snapshots", "id"),
            ("file_versions", "snapshot_id, file_id"),
            ("processes", "id"),
            ("file_events", "snapshot_id, file_id, at"),
            ("attack_meta", "patient_zero_file_id"),
        ):
            h.update(table.encode())
            for row in conn.execute(f"SELECT * FROM {table} ORDER BY {order}"):  # noqa: S608
                h.update(repr(row).encode())
    finally:
        conn.close()
    return h.hexdigest()
