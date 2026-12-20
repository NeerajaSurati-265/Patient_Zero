"""Build the synthetic company file tree.

Output nodes are in depth-first order, so every folder's subtree is a contiguous
id range: [id, id + subtree_size). The API and the web worker rely on that.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field

import numpy as np

from generator.catalog import (
    DEPARTMENTS,
    FILE_WORDS,
    REPO_NAMES,
    REPO_SECTIONS,
    SECTION_EXTS,
    Department,
)

FILES_PER_FOLDER = 30


@dataclass
class Folder:
    name: str
    parent: Folder | None
    dept: int
    exts: dict[str, float]
    depth: int
    children: dict[str, Folder] = field(default_factory=dict)
    files: list[int] = field(default_factory=list)
    weight: float = 0.0
    node_id: int = -1

    @property
    def path(self) -> str:
        if self.parent is None:
            return ""
        return f"{self.parent.path}/{self.name}"

    def child(self, name: str, exts: dict[str, float] | None = None) -> Folder:
        if name not in self.children:
            self.children[name] = Folder(name, self, self.dept, exts or self.exts, self.depth + 1)
        return self.children[name]


@dataclass
class FileTree:
    paths: list[str]
    parent: np.ndarray  # int32, -1 for root
    is_dir: np.ndarray  # bool
    depth: np.ndarray  # int16
    dept: np.ndarray  # int8, -1 for root
    ext: list[str]
    file_nodes: np.ndarray  # node id for each file slot
    file_folder: np.ndarray  # node id of each file's folder
    file_ext: list[str]
    file_dept: np.ndarray
    add_day: np.ndarray  # 1 = present from day 1, d > 1 = created on day d
    folder_rank_key: dict[int, int] = field(default_factory=dict)

    @property
    def n_nodes(self) -> int:
        return len(self.paths)

    @property
    def n_file_slots(self) -> int:
        return len(self.file_nodes)


def _grow(
    rng: random.Random,
    root: Folder,
    dept: Department,
    target: int,
    max_rel_depth: int,
    vocab: tuple[str, ...],
) -> list[Folder]:
    """Randomly add subfolders under `root` until it has `target` folders."""
    folders = _walk(root)
    base_depth = root.depth
    attempts = 0
    while len(folders) < target and attempts < target * 20:
        attempts += 1
        candidates = [f for f in folders if f.depth - base_depth < max_rel_depth]
        parent = rng.choice(candidates)
        name = rng.choice(vocab)
        if _implausible(parent, name):
            continue
        if name in parent.children:
            name = f"{name}-{rng.randint(2, 99)}"
            if name in parent.children:
                continue
        folders.append(parent.child(name))
    return folders


_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
_REGIONS = frozenset({"emea", "apac", "na", "latam"})


def _base(name: str) -> str:
    """Folder name without the numeric suffix added for duplicates ("archive-12" → "archive")."""
    head, sep, tail = name.rpartition("-")
    return head if sep and tail.isdigit() else name


def _implausible(parent: Folder, name: str) -> bool:
    """Reject paths no real company would have: /Q1/apr, /feb/mar, /emea/apac, /archive/archive."""
    ancestors: list[str] = []
    node: Folder | None = parent
    while node is not None and node.parent is not None:
        ancestors.append(_base(node.name))
        node = node.parent
    if name in ancestors:
        return True
    if name in _MONTHS:
        if any(a in _MONTHS for a in ancestors):
            return True
        quarters = [a for a in ancestors if len(a) == 2 and a[0] == "Q" and a[1].isdigit()]
        quarter = quarters[0] if quarters else None
        if quarter is not None and _MONTHS.index(name) // 3 + 1 != int(quarter[1]):
            return True
    return name in _REGIONS and any(a in _REGIONS for a in ancestors)


def _walk(folder: Folder) -> list[Folder]:
    out = [folder]
    for child in folder.children.values():
        out.extend(_walk(child))
    return out


def _build_folders(rng: random.Random, n_slots: int) -> tuple[Folder, list[Folder]]:
    root = Folder("", None, -1, {}, 0)
    leaves: list[Folder] = []
    for d_idx, dept in enumerate(DEPARTMENTS):
        dept_root = Folder(dept.name, root, d_idx, dept.exts, 1)
        root.children[dept.name] = dept_root
        target = max(6, round(n_slots * dept.weight / FILES_PER_FOLDER))
        if dept.name == "engineering":
            n_repos = rng.randint(5, 8)
            per_repo = max(len(REPO_SECTIONS) + 1, target // n_repos)
            for repo_name in REPO_NAMES[:n_repos]:
                repo = dept_root.child(repo_name)
                for section in REPO_SECTIONS:
                    sec = repo.child(section, SECTION_EXTS[section])
                    sub_target = max(2, per_repo // len(REPO_SECTIONS))
                    rel_depth = rng.randint(3, 6) - 1
                    _grow(rng, sec, dept, sub_target, rel_depth, dept.vocab)
        else:
            for seed in dept.seed_dirs:
                node = dept_root
                for part in seed.split("/"):
                    node = node.child(part)
            _grow(rng, dept_root, dept, target, dept.max_depth - 1, dept.vocab)
        for f in _walk(dept_root):
            if f is dept_root:
                continue
            if dept.name == "engineering" and f.depth <= 3:
                f.weight = 0.15 * rng.lognormvariate(0, 0.6)
            else:
                f.weight = rng.lognormvariate(0, 0.9)
            leaves.append(f)
    return root, leaves


def _pick_ext(rng: random.Random, exts: dict[str, float]) -> str:
    keys = list(exts)
    return rng.choices(keys, weights=[exts[k] for k in keys])[0]


def _file_name(rng: random.Random, folder: Folder, ext: str, taken: set[str]) -> str:
    for _ in range(50):
        word = rng.choice(FILE_WORDS)
        if rng.random() < 0.55:
            stem = f"{word}_{rng.randint(1, 9999):04d}"
        else:
            stem = f"{word}-{rng.choice(FILE_WORDS)}-{rng.randint(1, 99)}"
        name = f"{stem}.{ext}"
        if name not in taken:
            taken.add(name)
            return name
    name = f"file_{len(taken)}.{ext}"
    taken.add(name)
    return name


def build_tree(seed: int, n_files: int, n_days: int) -> FileTree:
    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)

    n_adds = round(n_files * 0.002 * (n_days - 1))
    n_slots = n_files + n_adds
    add_day = np.ones(n_slots, dtype=np.int16)
    if n_adds:
        add_day[n_files:] = np_rng.integers(2, n_days + 1, size=n_adds)

    root, folders = _build_folders(rng, n_slots)

    dept_weights = np.array([d.weight for d in DEPARTMENTS])
    dept_of_slot = np_rng.choice(
        len(DEPARTMENTS), size=n_slots, p=dept_weights / dept_weights.sum()
    )
    by_dept: dict[int, list[Folder]] = {}
    for f in folders:
        by_dept.setdefault(f.dept, []).append(f)
    for d_idx, members in by_dept.items():
        slots = np.flatnonzero(dept_of_slot == d_idx)
        w = np.array([m.weight for m in members])
        choice = np_rng.choice(len(members), size=len(slots), p=w / w.sum())
        for slot, c in zip(slots.tolist(), choice.tolist(), strict=True):
            members[c].files.append(slot)

    slot_name: list[str] = [""] * n_slots
    slot_ext: list[str] = [""] * n_slots
    for f in folders:
        taken: set[str] = set()
        for slot in f.files:
            ext = _pick_ext(rng, f.exts)
            slot_ext[slot] = ext
            slot_name[slot] = _file_name(rng, f, ext, taken)

    paths: list[str] = []
    parent: list[int] = []
    is_dir: list[bool] = []
    depth: list[int] = []
    dept: list[int] = []
    ext: list[str] = []
    file_nodes = np.zeros(n_slots, dtype=np.int32)
    file_folder = np.zeros(n_slots, dtype=np.int32)

    def emit(folder: Folder, parent_id: int) -> None:
        folder.node_id = len(paths)
        paths.append(folder.path or "/")
        parent.append(parent_id)
        is_dir.append(True)
        depth.append(folder.depth)
        dept.append(folder.dept)
        ext.append("")
        for name in sorted(folder.children):
            emit(folder.children[name], folder.node_id)
        for slot in sorted(folder.files, key=lambda s: slot_name[s]):
            file_nodes[slot] = len(paths)
            file_folder[slot] = folder.node_id
            paths.append(f"{folder.path}/{slot_name[slot]}")
            parent.append(folder.node_id)
            is_dir.append(False)
            depth.append(folder.depth + 1)
            dept.append(folder.dept)
            ext.append(slot_ext[slot])

    emit(root, -1)

    return FileTree(
        paths=paths,
        parent=np.array(parent, dtype=np.int32),
        is_dir=np.array(is_dir, dtype=bool),
        depth=np.array(depth, dtype=np.int16),
        dept=np.array(dept, dtype=np.int8),
        ext=ext,
        file_nodes=file_nodes,
        file_folder=file_folder,
        file_ext=slot_ext,
        file_dept=dept_of_slot.astype(np.int8),
        add_day=add_day,
    )
