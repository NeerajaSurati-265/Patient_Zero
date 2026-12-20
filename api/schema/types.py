"""GraphQL object types. Python snake_case fields become camelCase in the schema."""

from __future__ import annotations

from datetime import UTC, datetime
from enum import Enum

import strawberry

from api.db import STATUS_NAMES, Dataset, SnapshotRow, SnapshotState


@strawberry.enum(description="What happened to a file in a snapshot.")
class FileStatus(Enum):
    CLEAN = "CLEAN"
    MODIFIED = "MODIFIED"
    ADDED = "ADDED"
    DELETED = "DELETED"
    ENCRYPTED = "ENCRYPTED"


STATUS_CODE = {s: i for i, s in enumerate(STATUS_NAMES)}


@strawberry.type(description="One daily backup snapshot.")
class Snapshot:
    id: strawberry.ID
    day: int
    taken_at: datetime
    file_count: int
    total_bytes: float
    changed_count: int
    encrypted_count: int
    avg_entropy: float
    is_clean: bool

    @staticmethod
    def from_row(row: SnapshotRow) -> Snapshot:
        return Snapshot(
            id=strawberry.ID(str(row.id)),
            day=row.day,
            taken_at=row.taken_at,
            file_count=row.file_count,
            total_bytes=row.total_bytes,
            changed_count=row.changed_count,
            encrypted_count=row.encrypted_count,
            avg_entropy=row.avg_entropy,
            is_clean=row.is_clean,
        )


@strawberry.type(description="A file as it exists in one snapshot.")
class FileNode:
    node_id: int
    path: str
    name: str
    folder: str
    department: str | None
    size: float
    entropy: float
    status: FileStatus
    modified_at: datetime | None
    modified_by: str | None

    @staticmethod
    def build(ds: Dataset, state: SnapshotState, node: int) -> FileNode:
        status = FileStatus(STATUS_NAMES[int(state.status[node])])
        path = ds.paths[node]
        if status is FileStatus.ENCRYPTED:
            path = f"{path}.locked"
        folder, _, name = path.rpartition("/")
        mtime = int(state.modified_at[node])
        return FileNode(
            node_id=node,
            path=path,
            name=name,
            folder=folder or "/",
            department=ds.department[node],
            size=float(state.size[node]),
            entropy=round(float(state.entropy[node]), 3),
            status=status,
            modified_at=datetime.fromtimestamp(mtime, UTC) if mtime else None,
            modified_by=ds.user_name(int(state.modified_by[node])),
        )


@strawberry.type(description="Per-snapshot numbers for the anomaly chart.")
class Anomaly:
    snapshot: Snapshot
    changed_count: int
    modified_count: int
    added_count: int
    deleted_count: int
    encrypted_count: int
    newly_encrypted_count: int
    avg_entropy: float
    entropy_delta: float


@strawberry.type(description="Static file-tree structure, fetched once per session.")
class TreeStructure:
    count: int
    paths: list[str]
    parent: str = strawberry.field(description="base64 Int32Array: parent index, -1 for root")
    is_dir: str = strawberry.field(description="base64 Uint8Array: 1 for folders")
    users: list[str] = strawberry.field(description="user names, indexed by modifiedBy")


@strawberry.type(description="Per-snapshot columns for the treemap, aligned with TreeStructure.")
class TreeBlob:
    snapshot_id: strawberry.ID
    count: int
    size: str = strawberry.field(description="base64 Float32Array: bytes (0 = absent)")
    entropy: str = strawberry.field(description="base64 Uint8Array: entropy x 32")
    status: str = strawberry.field(
        description="base64 Uint8Array: 0 clean, 1 modified, 2 added, 3 deleted, 4 encrypted"
    )
    modified_at: str = strawberry.field(description="base64 Uint32Array: epoch seconds")
    modified_by: str = strawberry.field(description="base64 Uint8Array: user index, 255 = none")


@strawberry.type
class SpreadStep:
    snapshot: Snapshot
    newly_infected_folders: list[str]
    newly_infected_count: int
    infected_count: int
    infected_bytes: float


@strawberry.type(description="The first encrypted file and how the infection spread.")
class PatientZero:
    file: FileNode
    first_seen_snapshot: Snapshot
    actor: str
    process: str | None
    infected_at: datetime
    spread: list[SpreadStep]


@strawberry.type(description="What restoring a snapshot would recover and lose.")
class RestorePreview:
    snapshot: Snapshot
    is_clean: bool
    is_recommended: bool
    files_recovered: int
    bytes_recovered: float
    legit_changes_lost: int
    infected_remaining: int
    created_after_and_encrypted: int = strawberry.field(
        description="Encrypted files created after this snapshot, so it holds no copy of them."
    )
    legit_changes_lost_sample: list[FileNode]
    reasoning: list[str]


@strawberry.type
class PageInfo:
    has_next_page: bool
    end_cursor: str | None


@strawberry.type
class FileEdge:
    cursor: str
    node: FileNode


@strawberry.type
class FileConnection:
    edges: list[FileEdge]
    page_info: PageInfo
    total_count: int


@strawberry.type
class DepartmentStatus:
    name: str
    file_count: int
    encrypted_count: int


@strawberry.type
class CaseSummary:
    snapshot: Snapshot
    files_affected: int
    bytes_encrypted: float
    folders_infected: int
    folders_total: int
    departments: list[DepartmentStatus]
    hours_since_first_infection: float | None
    verdict: str


@strawberry.type
class DatasetInfo:
    file_count: int
    node_count: int
    snapshot_count: int
    seed: int
