"""Read-only access to the generated SQLite dataset, as numpy columns.

Every per-snapshot query is answered from dense arrays indexed by node id
(0..node_count-1). Arrays are cached per snapshot with lru_cache.
"""

from __future__ import annotations

import os
import sqlite3
import threading
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import cached_property, lru_cache
from pathlib import Path

import numpy as np

CLEAN, MODIFIED, ADDED, DELETED, ENCRYPTED = 0, 1, 2, 3, 4
STATUS_NAMES = ("CLEAN", "MODIFIED", "ADDED", "DELETED", "ENCRYPTED")
NO_USER = -1

DEFAULT_DB = Path(__file__).resolve().parent.parent / "data" / "patient_zero.db"


@dataclass(frozen=True)
class SnapshotRow:
    id: int
    day: int
    taken_at: datetime
    file_count: int
    total_bytes: float
    changed_count: int
    modified_count: int
    added_count: int
    deleted_count: int
    encrypted_count: int
    newly_encrypted_count: int
    avg_entropy: float
    is_clean: bool


@dataclass(frozen=True)
class SnapshotState:
    """Dense per-node columns for one snapshot. `present` is False for nodes not in it."""

    snapshot_id: int
    present: np.ndarray  # bool: row exists in this snapshot (includes status DELETED)
    size: np.ndarray  # float64 bytes
    entropy: np.ndarray  # float32 bits/byte
    status: np.ndarray  # uint8 status code
    modified_at: np.ndarray  # int64 epoch seconds
    modified_by: np.ndarray  # int16 user id, -1 when absent

    @property
    def alive(self) -> np.ndarray:
        return self.present & (self.status != DELETED)

    @property
    def encrypted(self) -> np.ndarray:
        return self.present & (self.status == ENCRYPTED)


class Dataset:
    def __init__(self, path: Path) -> None:
        if not path.exists():
            raise FileNotFoundError(
                f"Dataset {path} not found. Run: python -m generator.simulate --out {path}"
            )
        self.path = path
        self._local = threading.local()
        conn = self.conn
        rows = conn.execute(
            "SELECT id, path, parent_id, ext, is_dir, department, depth FROM files ORDER BY id"
        ).fetchall()
        self.node_count = len(rows)
        self.paths: list[str] = [r[1] for r in rows]
        self.parent = np.array([r[2] for r in rows], dtype=np.int32)
        self.ext: list[str] = [r[3] for r in rows]
        self.is_dir = np.array([bool(r[4]) for r in rows], dtype=bool)
        self.department: list[str | None] = [r[5] for r in rows]
        self.depth = np.array([r[6] for r in rows], dtype=np.int16)
        self.users: list[str] = [
            r[0] for r in conn.execute("SELECT name FROM users ORDER BY id").fetchall()
        ]
        self.meta: dict[str, str] = dict(conn.execute("SELECT key, value FROM meta").fetchall())
        self.snapshots: list[SnapshotRow] = [
            SnapshotRow(
                id=r[0],
                day=r[1],
                taken_at=datetime.fromtimestamp(r[3], UTC),
                file_count=r[4],
                total_bytes=r[5],
                changed_count=r[6],
                modified_count=r[7],
                added_count=r[8],
                deleted_count=r[9],
                encrypted_count=r[10],
                newly_encrypted_count=r[11],
                avg_entropy=r[12],
                is_clean=bool(r[13]),
            )
            for r in conn.execute("SELECT * FROM snapshots ORDER BY id").fetchall()
        ]
        self._by_id = {s.id: s for s in self.snapshots}
        self.state = lru_cache(maxsize=64)(self._load_state)

    @property
    def conn(self) -> sqlite3.Connection:
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = sqlite3.connect(f"file:{self.path}?mode=ro", uri=True, check_same_thread=False)
            self._local.conn = conn
        return conn

    @cached_property
    def subtree_end(self) -> np.ndarray:
        """Exclusive end of each node's subtree in DFS order."""
        end = np.arange(1, self.node_count + 1, dtype=np.int32)
        for node in range(self.node_count - 1, 0, -1):
            p = self.parent[node]
            if end[node] > end[p]:
                end[p] = end[node]
        return end

    @cached_property
    def department_names(self) -> list[str]:
        return sorted({d for d in self.department if d})

    @cached_property
    def department_index(self) -> np.ndarray:
        lookup = {name: i for i, name in enumerate(self.department_names)}
        return np.array([lookup.get(d, -1) if d else -1 for d in self.department], dtype=np.int8)

    def snapshot(self, snapshot_id: int) -> SnapshotRow | None:
        return self._by_id.get(snapshot_id)

    @property
    def latest(self) -> SnapshotRow:
        return self.snapshots[-1]

    def previous(self, snapshot_id: int) -> SnapshotRow | None:
        return self._by_id.get(snapshot_id - 1)

    def _load_state(self, snapshot_id: int) -> SnapshotState:
        n = self.node_count
        rows = self.conn.execute(
            "SELECT file_id, size, entropy, modified_at, modified_by, status "
            "FROM file_versions WHERE snapshot_id = ?",
            (snapshot_id,),
        ).fetchall()
        present = np.zeros(n, dtype=bool)
        size = np.zeros(n, dtype=np.float64)
        entropy = np.zeros(n, dtype=np.float32)
        status = np.zeros(n, dtype=np.uint8)
        mtime = np.zeros(n, dtype=np.int64)
        mby = np.full(n, NO_USER, dtype=np.int16)
        if rows:
            cols = np.array(rows, dtype=np.float64).T
            ids = cols[0].astype(np.int64)
            present[ids] = True
            size[ids] = cols[1]
            entropy[ids] = cols[2]
            mtime[ids] = cols[3].astype(np.int64)
            mby[ids] = cols[4].astype(np.int16)
            status[ids] = cols[5].astype(np.uint8)
        for arr in (present, size, entropy, status, mtime, mby):
            arr.setflags(write=False)
        return SnapshotState(snapshot_id, present, size, entropy, status, mtime, mby)

    def process_for(self, node_id: int, at: int) -> str | None:
        row = self.conn.execute(
            "SELECT p.name FROM file_events e JOIN processes p ON p.id = e.process_id "
            "WHERE e.file_id = ? AND e.at <= ? ORDER BY e.at DESC LIMIT 1",
            (node_id, at),
        ).fetchone()
        return row[0] if row else None

    def user_name(self, user_id: int) -> str | None:
        if 0 <= user_id < len(self.users):
            return self.users[user_id]
        return None


def db_path_from_env() -> Path:
    return Path(os.environ.get("PZ_DB", str(DEFAULT_DB))).resolve()


@lru_cache(maxsize=4)
def _open(path: Path) -> Dataset:
    return Dataset(path)


def get_dataset() -> Dataset:
    return _open(db_path_from_env())
