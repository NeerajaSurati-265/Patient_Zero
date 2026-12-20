"""Day-by-day simulation: normal churn, then the ransomware attack."""

from __future__ import annotations

import math
from collections import deque
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import numpy as np

from generator.catalog import DEPARTMENTS, EXTENSIONS, PROCESS_BY_EXT, USERS
from generator.config import SimConfig
from generator.tree import FileTree

CLEAN, MODIFIED, ADDED, DELETED, ENCRYPTED = 0, 1, 2, 3, 4
DEPT_ORDER_AFTER_PZ = ("shared", "hr", "sales", "engineering", "marketing", "legal", "it")


@dataclass
class SnapshotRows:
    day: int
    taken_at: int
    file_ids: np.ndarray
    size: np.ndarray
    entropy: np.ndarray
    modified_at: np.ndarray
    modified_by: np.ndarray
    status: np.ndarray
    events: list[tuple[int, int, int, str]]


@dataclass
class AttackMeta:
    patient_zero_file_id: int
    actor: str
    process: str
    first_seen_snapshot_id: int
    started_at: int


def day_start(cfg: SimConfig, day: int) -> int:
    start = datetime.fromisoformat(cfg.start_date).replace(tzinfo=UTC)
    return int((start + timedelta(days=day - 1)).timestamp())


def snapshot_time(cfg: SimConfig, day: int) -> int:
    return day_start(cfg, day) + cfg.snapshot_hour * 3600


def spread_fraction(cfg: SimConfig, k: int) -> float:
    """Cumulative share of reachable files encrypted by the end of attack day k (k=0 first)."""
    raw = 1.0 / (1.0 + math.exp(-cfg.spread_rate * (k - cfg.spread_midpoint)))
    at_zero = 1.0 / (1.0 + math.exp(cfg.spread_rate * cfg.spread_midpoint))
    scaled = (raw - at_zero * 0.6) / (1 - at_zero * 0.6)
    return cfg.spread_cap * min(1.0, max(0.0, scaled))


class Simulation:
    def __init__(self, cfg: SimConfig, tree: FileTree) -> None:
        self.cfg = cfg
        self.tree = tree
        self.rng = np.random.default_rng(cfg.seed + 1)
        n = tree.n_file_slots
        self.users = list(USERS)
        if all(u.name != cfg.actor for u in self.users):
            raise ValueError(f"actor {cfg.actor!r} is not a known user")
        self.actor_id = next(i for i, u in enumerate(self.users) if u.name == cfg.actor)
        self.dept_users = self._dept_user_table()

        self.alive = np.zeros(n, dtype=bool)
        self.size = np.zeros(n, dtype=np.float64)
        self.entropy = np.zeros(n, dtype=np.float64)
        self.encrypted = np.zeros(n, dtype=bool)
        self.mtime = np.zeros(n, dtype=np.int64)
        self.mby = np.zeros(n, dtype=np.int16)
        self.lo = np.array([EXTENSIONS[e].entropy_lo for e in tree.file_ext])
        self.hi = np.array([EXTENSIONS[e].entropy_hi for e in tree.file_ext])
        self.median = np.array([EXTENSIONS[e].median_kb * 1024 for e in tree.file_ext])
        self.sigma = np.array([EXTENSIONS[e].sigma for e in tree.file_ext])

        self.patient_zero_slot = -1
        self.infection_key = np.zeros(n, dtype=np.int64)
        self.attack_base = 0
        self.events: list[tuple[int, int, int, str]] = []

    # --- helpers -----------------------------------------------------------
    def _dept_user_table(self) -> list[np.ndarray]:
        table = []
        for dept in DEPARTMENTS:
            ids = [i for i, u in enumerate(self.users) if u.department == dept.name]
            table.append(np.array(ids, dtype=np.int16))
        return table

    def _pick_users(self, slots: np.ndarray) -> np.ndarray:
        out = np.empty(len(slots), dtype=np.int16)
        depts = self.tree.file_dept[slots]
        own = self.rng.random(len(slots)) < 0.86
        humans = np.array(
            [i for i, u in enumerate(self.users) if u.kind == "human"], dtype=np.int16
        )
        for i, (d, is_own) in enumerate(zip(depts.tolist(), own.tolist(), strict=True)):
            pool = self.dept_users[d] if is_own and len(self.dept_users[d]) else humans
            out[i] = pool[self.rng.integers(len(pool))]
        return out

    def _fresh_values(self, slots: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        size = self.rng.lognormal(np.log(self.median[slots]), self.sigma[slots])
        size = np.clip(np.round(size), 64, 900 * 1024 * 1024)
        ent = self.rng.uniform(self.lo[slots], self.hi[slots])
        return size, ent

    def _work_times(self, day: int, count: int) -> np.ndarray:
        base = day_start(self.cfg, day)
        return base + self.rng.integers(8 * 3600, 19 * 3600 + 1800, size=count)

    # --- attack planning ---------------------------------------------------
    def _plan_attack(self) -> None:
        tree = self.tree
        finance = next(i for i, d in enumerate(DEPARTMENTS) if d.name == "finance")
        alive_slots = np.flatnonzero(self.alive)
        counts = np.bincount(tree.file_folder[alive_slots], minlength=tree.n_nodes)
        candidates = [
            node
            for node in np.flatnonzero(tree.is_dir & (tree.dept == finance)).tolist()
            if counts[node] >= 4 and "/finance/invoices" in tree.paths[node]
        ] or [
            node
            for node in np.flatnonzero(tree.is_dir & (tree.dept == finance)).tolist()
            if counts[node] >= 2
        ]
        max_depth = max(int(tree.depth[c]) for c in candidates)
        deep = [c for c in candidates if tree.depth[c] >= max_depth - 1]
        pz_folder = deep[int(self.rng.integers(len(deep)))]
        in_folder = alive_slots[tree.file_folder[alive_slots] == pz_folder]
        office = [s for s in in_folder.tolist() if tree.file_ext[s] in ("xlsx", "pdf", "docx")]
        pool = office or in_folder.tolist()
        self.patient_zero_slot = int(pool[int(self.rng.integers(len(pool)))])

        rank = self._folder_ranks(pz_folder)
        tie = self.rng.permutation(tree.n_file_slots).astype(np.int64)
        folder_rank = np.array(
            [rank.get(int(f), 1 << 30) for f in tree.file_folder], dtype=np.int64
        )
        self.infection_key = folder_rank * (1 << 24) + tie
        self.infection_key[self.patient_zero_slot] = -1
        self.attack_base = int(self.alive.sum())

    def _folder_ranks(self, start: int) -> dict[int, int]:
        """BFS over the folder graph (parent + children), PZ department first."""
        tree = self.tree
        children: dict[int, list[int]] = {}
        for node in np.flatnonzero(tree.is_dir).tolist():
            p = int(tree.parent[node])
            if p >= 0:
                children.setdefault(p, []).append(node)
        dept_root = {tree.paths[n].strip("/"): n for n in children.get(0, [])}
        rank: dict[int, int] = {}

        def bfs(origin: int, boundary: int) -> None:
            queue = deque([origin])
            while queue:
                node = queue.popleft()
                if node in rank:
                    continue
                rank[node] = len(rank)
                neighbours = list(children.get(node, []))
                parent = int(tree.parent[node])
                if node != boundary and parent >= 0:
                    neighbours.append(parent)
                queue.extend(n for n in neighbours if n not in rank)

        pz_dept_root = dept_root[DEPARTMENTS[int(tree.dept[start])].name]
        bfs(start, pz_dept_root)
        for name in DEPT_ORDER_AFTER_PZ:
            if name in dept_root and dept_root[name] not in rank:
                bfs(dept_root[name], dept_root[name])
        return rank

    # --- main loop ---------------------------------------------------------
    def run(self) -> Iterator[SnapshotRows]:
        cfg = self.cfg
        tree = self.tree
        initial = np.flatnonzero(tree.add_day == 1)
        self.alive[initial] = True
        self.size[initial], self.entropy[initial] = self._fresh_values(initial)
        self.mtime[initial] = day_start(cfg, 1) - self.rng.integers(3600, 180 * 86400, len(initial))
        self.mby[initial] = self._pick_users(initial)

        for day in range(1, cfg.n_days + 1):
            status = np.zeros(tree.n_file_slots, dtype=np.uint8)
            self.events = []
            if day == cfg.attack_day:
                self._plan_attack()
            if day >= cfg.attack_day:
                self._encrypt(day, status)
            if day > 1:
                self._daily_churn(day, status)
            status[self.encrypted] = ENCRYPTED
            present = self.alive | (status == DELETED)
            slots = np.flatnonzero(present)
            yield SnapshotRows(
                day=day,
                taken_at=snapshot_time(cfg, day),
                file_ids=tree.file_nodes[slots].astype(np.int64),
                size=self.size[slots].copy(),
                entropy=np.round(self.entropy[slots], 4),
                modified_at=self.mtime[slots].copy(),
                modified_by=self.mby[slots].copy(),
                status=status[slots].copy(),
                events=sorted(self.events),
            )

    def _infected_folder_mask(self) -> np.ndarray:
        enc_slots = np.flatnonzero(self.encrypted)
        hits = np.bincount(self.tree.file_folder[enc_slots], minlength=self.tree.n_nodes)
        return hits > 0

    def _daily_churn(self, day: int, status: np.ndarray) -> None:
        tree = self.tree
        weekday = datetime.fromtimestamp(day_start(self.cfg, day), UTC).weekday()
        weekend = weekday >= 5
        infected_folders = self._infected_folder_mask()
        workable = self.alive & ~self.encrypted & ~infected_folders[tree.file_folder]
        pool = np.flatnonzero(workable)
        if len(pool) == 0:
            return

        mod_rate = self.rng.uniform(0.005, 0.02) * (0.3 if weekend else 1.0)
        mods = self.rng.choice(pool, size=int(len(pool) * mod_rate), replace=False)
        growth = self.rng.lognormal(0, 0.12, len(mods))
        self.size[mods] = np.clip(np.round(self.size[mods] * growth), 64, None)
        jitter = self.rng.normal(0, 0.05, len(mods))
        self.entropy[mods] = np.clip(self.entropy[mods] + jitter, self.lo[mods], self.hi[mods])
        self.mtime[mods] = self._work_times(day, len(mods))
        self.mby[mods] = self._pick_users(mods)
        status[mods] = MODIFIED
        self._log_events(mods)

        dels_pool = np.setdiff1d(pool, mods)
        n_del = int(len(pool) * 0.001 * (0.3 if weekend else 1.0))
        dels = self.rng.choice(dels_pool, size=n_del, replace=False)
        status[dels] = DELETED
        self.alive[dels] = False

        adds = np.flatnonzero(tree.add_day == day)
        adds = adds[~infected_folders[tree.file_folder[adds]]]
        if len(adds):
            self.alive[adds] = True
            self.size[adds], self.entropy[adds] = self._fresh_values(adds)
            self.mtime[adds] = self._work_times(day, len(adds))
            self.mby[adds] = self._pick_users(adds)
            status[adds] = ADDED
            self._log_events(adds)

    def _encrypt(self, day: int, status: np.ndarray) -> None:
        k = day - self.cfg.attack_day
        target = round(spread_fraction(self.cfg, k) * self.attack_base)
        target = max(target, 1)
        need = target - int(self.encrypted.sum())
        if need <= 0:
            return
        candidates = np.flatnonzero(self.alive & ~self.encrypted)
        order = candidates[np.argsort(self.infection_key[candidates], kind="stable")]
        hit = order[:need]
        if k == 0:
            hh, mm, ss = (int(x) for x in self.cfg.patient_zero_time.split(":"))
            first = day_start(self.cfg, day) + hh * 3600 + mm * 60 + ss
        else:
            first = day_start(self.cfg, day) + 60
        last = day_start(self.cfg, day) + 22 * 3600 + 1800
        times = np.linspace(first, last, num=len(hit) + 1)[: len(hit)].astype(np.int64)
        times[1:] = np.maximum(times[1:], first + 1)
        self.encrypted[hit] = True
        self.size[hit] = np.round(self.size[hit] * (1 + self.rng.uniform(0, 0.03, len(hit))))
        self.entropy[hit] = self.rng.uniform(7.9, 8.0, len(hit))
        self.mtime[hit] = times
        self.mby[hit] = self.actor_id
        status[hit] = ENCRYPTED
        self._log_events(hit, self.cfg.process)

    def _log_events(self, slots: np.ndarray, process: str | None = None) -> None:
        nodes = self.tree.file_nodes[slots].tolist()
        for slot, node in zip(slots.tolist(), nodes, strict=True):
            proc = process or PROCESS_BY_EXT.get(self.tree.file_ext[slot], "explorer.exe")
            self.events.append((int(self.mtime[slot]), node, int(self.mby[slot]), proc))

    def attack_meta(self) -> AttackMeta:
        hh, mm, ss = (int(x) for x in self.cfg.patient_zero_time.split(":"))
        return AttackMeta(
            patient_zero_file_id=int(self.tree.file_nodes[self.patient_zero_slot]),
            actor=self.cfg.actor,
            process=self.cfg.process,
            first_seen_snapshot_id=self.cfg.attack_day,
            started_at=day_start(self.cfg, self.cfg.attack_day) + hh * 3600 + mm * 60 + ss,
        )
