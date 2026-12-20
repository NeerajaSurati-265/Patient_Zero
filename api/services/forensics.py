"""Forensic analysis computed from the snapshot data itself.

Nothing here reads `attack_meta`; the tests compare these results against it.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache

import numpy as np

from api.db import ADDED, ENCRYPTED, MODIFIED, Dataset, SnapshotRow, SnapshotState


@dataclass(frozen=True)
class PatientZeroResult:
    node_id: int
    first_seen: SnapshotRow
    actor: str
    process: str | None
    infected_at: datetime


@dataclass(frozen=True)
class SpreadStepResult:
    snapshot: SnapshotRow
    newly_infected_folders: list[str]
    newly_infected_count: int
    infected_count: int
    infected_bytes: float


@dataclass(frozen=True)
class RestoreResult:
    snapshot: SnapshotRow
    is_clean: bool
    is_recommended: bool
    files_recovered: int
    bytes_recovered: float
    legit_changes_lost: int
    infected_remaining: int
    created_after_and_encrypted: int
    lost_sample: list[int]
    reasoning: list[str]


@dataclass(frozen=True)
class DiffResult:
    added: np.ndarray
    modified: np.ndarray
    deleted: np.ndarray
    encrypted: np.ndarray

    def ids(self, status: int | None) -> np.ndarray:
        if status is None:
            mask = self.added | self.modified | self.deleted | self.encrypted
        else:
            mask = {
                ADDED: self.added,
                MODIFIED: self.modified,
                3: self.deleted,
                ENCRYPTED: self.encrypted,
            }[status]
        return np.flatnonzero(mask)


@dataclass(frozen=True)
class DepartmentStat:
    name: str
    file_count: int
    encrypted_count: int


@dataclass(frozen=True)
class CaseSummaryResult:
    snapshot: SnapshotRow
    files_affected: int
    bytes_encrypted: float
    folders_infected: int
    folders_total: int
    departments: list[DepartmentStat]
    hours_since_first_infection: float | None
    verdict: str


# --- detection ----------------------------------------------------------------


@lru_cache(maxsize=4)
def first_infected_snapshot(ds: Dataset) -> SnapshotRow | None:
    row = ds.conn.execute(
        "SELECT MIN(snapshot_id) FROM file_versions WHERE status = ?", (ENCRYPTED,)
    ).fetchone()
    return ds.snapshot(row[0]) if row and row[0] is not None else None


@lru_cache(maxsize=4)
def last_clean_snapshot(ds: Dataset) -> SnapshotRow | None:
    first = first_infected_snapshot(ds)
    if first is None:
        return ds.latest
    candidates = [s for s in ds.snapshots if s.id < first.id]
    for snap in reversed(candidates):
        if not ds.state(snap.id).encrypted.any():
            return snap
    return None


def newly_encrypted(ds: Dataset, snapshot_id: int) -> np.ndarray:
    cur = ds.state(snapshot_id).encrypted
    prev_row = ds.previous(snapshot_id)
    if prev_row is None:
        return cur
    return cur & ~ds.state(prev_row.id).encrypted


@lru_cache(maxsize=4)
def patient_zero(ds: Dataset) -> PatientZeroResult | None:
    first = first_infected_snapshot(ds)
    if first is None:
        return None
    state = ds.state(first.id)
    ids = np.flatnonzero(newly_encrypted(ds, first.id))
    times = state.modified_at[ids]
    order = np.lexsort((ids, times))
    node = int(ids[order[0]])
    at = int(state.modified_at[node])
    return PatientZeroResult(
        node_id=node,
        first_seen=first,
        actor=ds.user_name(int(state.modified_by[node])) or "unknown",
        process=ds.process_for(node, at),
        infected_at=datetime.fromtimestamp(at, UTC),
    )


def infected_folder_mask(ds: Dataset, state: SnapshotState) -> np.ndarray:
    enc_ids = np.flatnonzero(state.encrypted)
    hits = np.bincount(ds.parent[enc_ids], minlength=ds.node_count) if len(enc_ids) else None
    if hits is None:
        return np.zeros(ds.node_count, dtype=bool)
    return (hits > 0) & ds.is_dir


@lru_cache(maxsize=4)
def spread(ds: Dataset) -> list[SpreadStepResult]:
    first = first_infected_snapshot(ds)
    if first is None:
        return []
    steps: list[SpreadStepResult] = []
    prev_mask = np.zeros(ds.node_count, dtype=bool)
    prev = ds.previous(first.id)
    if prev is not None:
        prev_mask = infected_folder_mask(ds, ds.state(prev.id))
    for snap in ds.snapshots:
        if snap.id < first.id:
            continue
        state = ds.state(snap.id)
        mask = infected_folder_mask(ds, state)
        new_folders = np.flatnonzero(mask & ~prev_mask)
        enc = state.encrypted
        steps.append(
            SpreadStepResult(
                snapshot=snap,
                newly_infected_folders=[ds.paths[i] for i in new_folders.tolist()],
                newly_infected_count=int(newly_encrypted(ds, snap.id).sum()),
                infected_count=int(enc.sum()),
                infected_bytes=float(state.size[enc].sum()),
            )
        )
        prev_mask = mask
    return steps


# --- restore ------------------------------------------------------------------


@lru_cache(maxsize=128)
def restore_preview(ds: Dataset, snapshot_id: int, sample_size: int = 20) -> RestoreResult:
    snap = ds.snapshot(snapshot_id)
    if snap is None:
        raise ValueError(f"Unknown snapshot {snapshot_id}")
    latest = ds.latest
    target = ds.state(snapshot_id)
    now = ds.state(latest.id)
    recommended = last_clean_snapshot(ds)

    recovered = now.encrypted & target.alive & ~target.encrypted
    bytes_recovered = float(target.size[recovered].sum())
    # Encrypted files that did not exist yet at the target snapshot: no backup copy to restore.
    created_after_and_encrypted = int((now.encrypted & ~target.alive).sum())

    changed_after = np.zeros(ds.node_count, dtype=bool)
    for later in ds.snapshots:
        if later.id <= snapshot_id:
            continue
        st = ds.state(later.id)
        changed_after |= st.present & ((st.status == MODIFIED) | (st.status == ADDED))
    lost = changed_after & now.alive & ~now.encrypted
    lost_ids = np.flatnonzero(lost)
    recent_first = lost_ids[np.argsort(-now.modified_at[lost_ids], kind="stable")]
    infected_remaining = int(target.encrypted.sum())

    result = RestoreResult(
        snapshot=snap,
        is_clean=infected_remaining == 0,
        is_recommended=recommended is not None and recommended.id == snapshot_id,
        files_recovered=int(recovered.sum()),
        bytes_recovered=bytes_recovered,
        legit_changes_lost=int(lost.sum()),
        infected_remaining=infected_remaining,
        created_after_and_encrypted=created_after_and_encrypted,
        lost_sample=recent_first[:sample_size].tolist(),
        reasoning=[],
    )
    return _with_reasoning(ds, result, recommended, lost_ids)


def _with_reasoning(
    ds: Dataset,
    r: RestoreResult,
    recommended: SnapshotRow | None,
    lost_ids: np.ndarray,
) -> RestoreResult:
    from api.services.format import fmt_bytes, fmt_count, fmt_when

    pz = patient_zero(ds)
    label = f"Day {r.snapshot.day} ({fmt_when(r.snapshot.taken_at)})"
    lines: list[str] = []
    if r.is_clean:
        if r.is_recommended:
            lines.append(f"{label} is the last snapshot with no encrypted files.")
        else:
            lines.append(f"{label} is clean, but it is not the latest clean snapshot.")
            if recommended is not None:
                lines.append(
                    f"Day {recommended.day} is also clean and would keep "
                    f"{recommended.day - r.snapshot.day} more days of legitimate work."
                )
        if pz is not None and pz.infected_at > r.snapshot.taken_at:
            gap_h = (pz.infected_at - r.snapshot.taken_at).total_seconds() / 3600
            lines.append(
                f"The first encrypted file appeared {gap_h:.1f} hours after this snapshot, "
                f"at {fmt_when(pz.infected_at)}, written by {pz.actor}"
                + (f" through {pz.process}." if pz.process else ".")
            )
    else:
        lines.append(
            f"Warning: {label} already contains {fmt_count(r.infected_remaining)} encrypted "
            "files. Restoring it would bring the infection back."
        )
        if recommended is not None:
            lines.append(
                f"Restore Day {recommended.day} instead: it is the last snapshot with no "
                "encrypted files."
            )
    if r.files_recovered:
        lines.append(
            f"Restoring recovers {fmt_count(r.files_recovered)} encrypted files "
            f"({fmt_bytes(r.bytes_recovered)})."
        )
    if r.created_after_and_encrypted:
        lines.append(
            f"{fmt_count(r.created_after_and_encrypted)} encrypted files were created after "
            "this snapshot, so it has no copy of them. Recover them from their authors or "
            "accept the loss."
        )
    if r.legit_changes_lost:
        now = ds.state(ds.latest.id)
        lost_users = {int(u) for u in now.modified_by[lost_ids].tolist()}
        lines.append(
            f"It rolls back {fmt_count(r.legit_changes_lost)} legitimate edits made by "
            f"{len(lost_users)} people since then. Copy those files out of the latest snapshot "
            "before restoring, because they were never encrypted."
        )
    else:
        lines.append("No legitimate edits are lost: nothing changed after this snapshot.")
    later_clean = [
        s for s in ds.snapshots if s.id > r.snapshot.id and s.id != ds.latest.id and s.is_clean
    ]
    if r.is_recommended and not later_clean:
        first = first_infected_snapshot(ds)
        if first is not None:
            enc = int(ds.state(first.id).encrypted.sum())
            lines.append(
                f"Every later snapshot is infected: Day {first.day} already has "
                f"{fmt_count(enc)} encrypted files."
            )
    return RestoreResult(**{**r.__dict__, "reasoning": lines})


# --- diff ---------------------------------------------------------------------


@lru_cache(maxsize=32)
def diff(ds: Dataset, from_id: int, to_id: int) -> DiffResult:
    a = ds.state(from_id)
    b = ds.state(to_id)
    alive_a, alive_b = a.alive, b.alive
    both = alive_a & alive_b
    added = ~alive_a & alive_b
    deleted = alive_a & ~alive_b
    encrypted = both & ~a.encrypted & b.encrypted
    changed = (a.modified_at != b.modified_at) | (a.size != b.size)
    modified = both & ~encrypted & changed
    return DiffResult(added, modified, deleted, encrypted)


# --- summary ------------------------------------------------------------------


@lru_cache(maxsize=64)
def case_summary(ds: Dataset, snapshot_id: int) -> CaseSummaryResult:
    snap = ds.snapshot(snapshot_id)
    if snap is None:
        raise ValueError(f"Unknown snapshot {snapshot_id}")
    state = ds.state(snapshot_id)
    enc = state.encrypted
    alive = state.alive
    folders = infected_folder_mask(ds, state)
    dept_idx = ds.department_index
    file_mask = ~ds.is_dir
    departments = []
    for i, name in enumerate(ds.department_names):
        in_dept = (dept_idx == i) & file_mask
        departments.append(
            DepartmentStat(name, int((in_dept & alive).sum()), int((in_dept & enc).sum()))
        )
    infected_depts = sum(1 for d in departments if d.encrypted_count)
    pz = patient_zero(ds)
    hours: float | None = None
    if pz is not None and snap.taken_at >= pz.infected_at:
        hours = (snap.taken_at - pz.infected_at).total_seconds() / 3600
    folders_with_files = np.bincount(
        ds.parent[np.flatnonzero(alive & file_mask)], minlength=ds.node_count
    )
    if infected_depts == 0:
        verdict = f"No encryption detected across {len(departments)} departments"
    elif infected_depts == len(departments):
        verdict = f"Active outbreak in all {len(departments)} departments"
    else:
        verdict = f"Active outbreak in {infected_depts} of {len(departments)} departments"
    return CaseSummaryResult(
        snapshot=snap,
        files_affected=int(enc.sum()),
        bytes_encrypted=float(state.size[enc].sum()),
        folders_infected=int(folders.sum()),
        folders_total=int((folders_with_files > 0).sum()),
        departments=departments,
        hours_since_first_infection=hours,
        verdict=verdict,
    )
