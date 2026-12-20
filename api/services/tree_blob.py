"""Columnar, base64-encoded payloads for the treemap.

The static part (paths, parent indices) is sent once; the per-snapshot part
(sizes, entropy, status, modified time/user) is sent on every scrub.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from api.db import Dataset

ENTROPY_SCALE = 32  # Uint8 quantisation: value / 32 = bits per byte (max 7.97)
NO_USER_BYTE = 255


def b64(arr: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(arr).tobytes()).decode("ascii")


@dataclass(frozen=True)
class StructureBlob:
    count: int
    paths: list[str]
    parent: str  # Int32Array
    is_dir: str  # Uint8Array
    users: list[str]


@dataclass(frozen=True)
class SnapshotBlob:
    snapshot_id: int
    count: int
    size: str  # Float32Array, bytes
    entropy: str  # Uint8Array, entropy * 32
    status: str  # Uint8Array, status code
    modified_at: str  # Uint32Array, epoch seconds (0 = absent)
    modified_by: str  # Uint8Array, user index (255 = absent)


def encode_structure(ds: Dataset) -> StructureBlob:
    return StructureBlob(
        count=ds.node_count,
        paths=ds.paths,
        parent=b64(ds.parent.astype("<i4")),
        is_dir=b64(ds.is_dir.astype(np.uint8)),
        users=ds.users,
    )


def encode_snapshot(ds: Dataset, snapshot_id: int) -> SnapshotBlob:
    st = ds.state(snapshot_id)
    size = np.where(st.present, st.size, 0).astype("<f4")
    entropy = np.clip(np.round(st.entropy * ENTROPY_SCALE), 0, 255).astype(np.uint8)
    mby = np.where(st.modified_by < 0, NO_USER_BYTE, st.modified_by).astype(np.uint8)
    return SnapshotBlob(
        snapshot_id=snapshot_id,
        count=ds.node_count,
        size=b64(size),
        entropy=b64(entropy),
        status=b64(st.status),
        modified_at=b64(st.modified_at.astype("<u4")),
        modified_by=b64(mby),
    )


@lru_cache(maxsize=4)
def cached_structure(ds: Dataset) -> StructureBlob:
    return encode_structure(ds)


@lru_cache(maxsize=64)
def cached_snapshot(ds: Dataset, snapshot_id: int) -> SnapshotBlob:
    return encode_snapshot(ds, snapshot_id)
