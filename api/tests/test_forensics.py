from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from api.db import get_dataset
from api.services import forensics
from api.services.format import fmt_bytes, fmt_count


def test_patient_zero_matches_attack_meta(dataset_path: Path, truth: dict[str, Any]) -> None:
    pz = forensics.patient_zero(get_dataset())
    assert pz is not None
    assert pz.node_id == truth["pz"]
    assert pz.actor == truth["actor"]
    assert pz.first_seen.id == truth["first_seen"]
    assert int(pz.infected_at.timestamp()) == truth["started"]


def test_last_clean_is_day_before_first_infection(
    dataset_path: Path, truth: dict[str, Any]
) -> None:
    last = forensics.last_clean_snapshot(get_dataset())
    assert last is not None and last.id == truth["first_seen"] - 1


def test_newly_encrypted_partitions_the_infection(dataset_path: Path) -> None:
    ds = get_dataset()
    total = sum(int(forensics.newly_encrypted(ds, s.id).sum()) for s in ds.snapshots)
    assert total == int(ds.state(ds.latest.id).encrypted.sum())


def test_diff_classes_are_disjoint(dataset_path: Path) -> None:
    d = forensics.diff(get_dataset(), 3, 28)
    stacked = np.stack([d.added, d.modified, d.deleted, d.encrypted]).astype(int)
    assert stacked.sum(axis=0).max() <= 1


def test_restore_recovers_more_from_clean_snapshot(
    dataset_path: Path, truth: dict[str, Any]
) -> None:
    ds = get_dataset()
    clean = forensics.restore_preview(ds, truth["first_seen"] - 1)
    dirty = forensics.restore_preview(ds, truth["first_seen"] + 3)
    assert clean.files_recovered > dirty.files_recovered
    assert dirty.infected_remaining > 0


def test_restore_accounts_for_every_encrypted_file(
    dataset_path: Path, truth: dict[str, Any]
) -> None:
    """Recovered + created-after-and-encrypted = everything encrypted now (for a clean snapshot)."""
    ds = get_dataset()
    r = forensics.restore_preview(ds, truth["first_seen"] - 1)
    encrypted_now = int(ds.state(ds.latest.id).encrypted.sum())
    assert r.files_recovered + r.created_after_and_encrypted == encrypted_now
    if r.created_after_and_encrypted:
        assert any("created after this snapshot" in line for line in r.reasoning)


def test_formatters() -> None:
    assert fmt_count(1234567) == "1,234,567"
    assert fmt_bytes(512) == "512 B"
    assert fmt_bytes(1_500_000) == "1.5 MB"
    assert fmt_bytes(2.5e12) == "2.5 TB"
    assert fmt_bytes(61_300_000_000) == "61 GB"  # same rounding as web/src/lib/format.ts
