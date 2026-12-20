"""Root Query type and resolvers."""

from __future__ import annotations

import base64

import strawberry

from api.db import Dataset, get_dataset
from api.schema.types import (
    STATUS_CODE,
    Anomaly,
    CaseSummary,
    DatasetInfo,
    DepartmentStatus,
    FileConnection,
    FileEdge,
    FileNode,
    FileStatus,
    PageInfo,
    PatientZero,
    RestorePreview,
    Snapshot,
    SpreadStep,
    TreeBlob,
    TreeStructure,
)
from api.services import forensics, tree_blob

MAX_PAGE = 500


def _snapshot_id(ds: Dataset, raw: strawberry.ID | str) -> int:
    try:
        sid = int(raw)
    except ValueError as err:
        raise ValueError(f"Invalid snapshot id {raw!r}") from err
    if ds.snapshot(sid) is None:
        raise ValueError(f"Unknown snapshot id {raw!r}")
    return sid


def encode_cursor(offset: int) -> str:
    return base64.b64encode(f"offset:{offset}".encode()).decode()


def decode_cursor(cursor: str) -> int:
    try:
        kind, _, value = base64.b64decode(cursor.encode()).decode().partition(":")
        if kind != "offset":
            raise ValueError
        return int(value)
    except (ValueError, UnicodeDecodeError) as err:
        raise ValueError(f"Invalid cursor {cursor!r}") from err


@strawberry.type
class SnapshotDiff:
    from_snapshot: Snapshot
    to_snapshot: Snapshot
    added: int
    modified: int
    deleted: int
    encrypted: int
    from_id: strawberry.Private[int]
    to_id: strawberry.Private[int]

    @strawberry.field(description="Changed files, Relay-style cursor pagination, path order.")
    def files(
        self,
        status: FileStatus | None = None,
        first: int = 50,
        after: str | None = None,
    ) -> FileConnection:
        ds = get_dataset()
        result = forensics.diff(ds, self.from_id, self.to_id)
        ids = result.ids(STATUS_CODE[status.value] if status else None)
        start = decode_cursor(after) + 1 if after else 0
        first = max(0, min(first, MAX_PAGE))
        page = ids[start : start + first].tolist()
        to_state = ds.state(self.to_id)
        from_state = ds.state(self.from_id)
        edges = []
        for i, node in enumerate(page):
            state = from_state if not to_state.present[node] else to_state
            file = FileNode.build(ds, state, node)
            if not to_state.present[node] or result.deleted[node]:
                file.status = FileStatus.DELETED
            elif result.added[node]:
                file.status = FileStatus.ADDED
            elif result.modified[node]:
                file.status = FileStatus.MODIFIED
            edges.append(FileEdge(cursor=encode_cursor(start + i), node=file))
        end = start + len(page)
        return FileConnection(
            edges=edges,
            page_info=PageInfo(
                has_next_page=end < len(ids),
                end_cursor=edges[-1].cursor if edges else None,
            ),
            total_count=len(ids),
        )


@strawberry.type
class Query:
    @strawberry.field(description="All snapshots, oldest first.")
    def snapshots(self) -> list[Snapshot]:
        return [Snapshot.from_row(s) for s in get_dataset().snapshots]

    @strawberry.field
    def snapshot(self, id: strawberry.ID) -> Snapshot | None:
        ds = get_dataset()
        row = ds.snapshot(int(id)) if str(id).isdigit() else None
        return Snapshot.from_row(row) if row else None

    @strawberry.field
    def dataset_info(self) -> DatasetInfo:
        ds = get_dataset()
        return DatasetInfo(
            file_count=ds.snapshots[0].file_count,
            node_count=ds.node_count,
            snapshot_count=len(ds.snapshots),
            seed=int(ds.meta.get("seed", "0")),
        )

    @strawberry.field(description="Per-snapshot change and entropy numbers for the chart.")
    def anomalies(self) -> list[Anomaly]:
        ds = get_dataset()
        out = []
        prev_entropy: float | None = None
        for s in ds.snapshots:
            delta = 0.0 if prev_entropy is None else s.avg_entropy - prev_entropy
            prev_entropy = s.avg_entropy
            out.append(
                Anomaly(
                    snapshot=Snapshot.from_row(s),
                    changed_count=s.changed_count,
                    modified_count=s.modified_count,
                    added_count=s.added_count,
                    deleted_count=s.deleted_count,
                    encrypted_count=s.encrypted_count,
                    newly_encrypted_count=s.newly_encrypted_count,
                    avg_entropy=s.avg_entropy,
                    entropy_delta=round(delta, 4),
                )
            )
        return out

    @strawberry.field(description="Static tree structure. Fetch once, then cache.")
    def tree_structure(self) -> TreeStructure:
        blob = tree_blob.cached_structure(get_dataset())
        return TreeStructure(
            count=blob.count,
            paths=blob.paths,
            parent=blob.parent,
            is_dir=blob.is_dir,
            users=blob.users,
        )

    @strawberry.field(description="Compact columnar treemap payload for one snapshot.")
    def tree(self, snapshot_id: strawberry.ID) -> TreeBlob:
        ds = get_dataset()
        blob = tree_blob.cached_snapshot(ds, _snapshot_id(ds, snapshot_id))
        return TreeBlob(
            snapshot_id=strawberry.ID(str(blob.snapshot_id)),
            count=blob.count,
            size=blob.size,
            entropy=blob.entropy,
            status=blob.status,
            modified_at=blob.modified_at,
            modified_by=blob.modified_by,
        )

    @strawberry.field
    def diff(self, from_id: strawberry.ID, to_id: strawberry.ID) -> SnapshotDiff:
        ds = get_dataset()
        a, b = _snapshot_id(ds, from_id), _snapshot_id(ds, to_id)
        result = forensics.diff(ds, a, b)
        a_row, b_row = ds.snapshot(a), ds.snapshot(b)
        assert a_row is not None and b_row is not None
        return SnapshotDiff(
            from_snapshot=Snapshot.from_row(a_row),
            to_snapshot=Snapshot.from_row(b_row),
            added=int(result.added.sum()),
            modified=int(result.modified.sum()),
            deleted=int(result.deleted.sum()),
            encrypted=int(result.encrypted.sum()),
            from_id=a,
            to_id=b,
        )

    @strawberry.field(description="Detected from the data: the earliest encrypted file.")
    def patient_zero(self) -> PatientZero | None:
        ds = get_dataset()
        pz = forensics.patient_zero(ds)
        if pz is None:
            return None
        state = ds.state(pz.first_seen.id)
        steps = [
            SpreadStep(
                snapshot=Snapshot.from_row(s.snapshot),
                newly_infected_folders=s.newly_infected_folders,
                newly_infected_count=s.newly_infected_count,
                infected_count=s.infected_count,
                infected_bytes=s.infected_bytes,
            )
            for s in forensics.spread(ds)
        ]
        return PatientZero(
            file=FileNode.build(ds, state, pz.node_id),
            first_seen_snapshot=Snapshot.from_row(pz.first_seen),
            actor=pz.actor,
            process=pz.process,
            infected_at=pz.infected_at,
            spread=steps,
        )

    @strawberry.field(description="Latest snapshot taken before the first encryption.")
    def last_clean_snapshot(self) -> Snapshot | None:
        row = forensics.last_clean_snapshot(get_dataset())
        return Snapshot.from_row(row) if row else None

    @strawberry.field
    def restore_preview(self, snapshot_id: strawberry.ID) -> RestorePreview:
        ds = get_dataset()
        r = forensics.restore_preview(ds, _snapshot_id(ds, snapshot_id))
        latest = ds.state(ds.latest.id)
        return RestorePreview(
            snapshot=Snapshot.from_row(r.snapshot),
            is_clean=r.is_clean,
            is_recommended=r.is_recommended,
            files_recovered=r.files_recovered,
            bytes_recovered=r.bytes_recovered,
            legit_changes_lost=r.legit_changes_lost,
            infected_remaining=r.infected_remaining,
            created_after_and_encrypted=r.created_after_and_encrypted,
            legit_changes_lost_sample=[FileNode.build(ds, latest, n) for n in r.lost_sample],
            reasoning=r.reasoning,
        )

    @strawberry.field
    def case_summary(self, snapshot_id: strawberry.ID) -> CaseSummary:
        ds = get_dataset()
        c = forensics.case_summary(ds, _snapshot_id(ds, snapshot_id))
        return CaseSummary(
            snapshot=Snapshot.from_row(c.snapshot),
            files_affected=c.files_affected,
            bytes_encrypted=c.bytes_encrypted,
            folders_infected=c.folders_infected,
            folders_total=c.folders_total,
            departments=[
                DepartmentStatus(
                    name=d.name, file_count=d.file_count, encrypted_count=d.encrypted_count
                )
                for d in c.departments
            ],
            hours_since_first_infection=c.hours_since_first_infection,
            verdict=c.verdict,
        )
