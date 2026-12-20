from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from generator.activity import ENCRYPTED, MODIFIED, spread_fraction
from generator.config import load_config, parse_args
from generator.simulate import generate
from generator.store import fingerprint

ATTACK_DAY = 19


def test_same_seed_gives_identical_database(tmp_path: Path) -> None:
    cfg = load_config(n_files=800, seed=3)
    a = generate(cfg, out=tmp_path / "a.db")
    b = generate(cfg, out=tmp_path / "b.db")
    assert fingerprint(a) == fingerprint(b)


def test_different_seed_gives_different_database(tmp_path: Path) -> None:
    a = generate(load_config(n_files=800, seed=3), out=tmp_path / "a.db")
    b = generate(load_config(n_files=800, seed=4), out=tmp_path / "b.db")
    assert fingerprint(a) != fingerprint(b)


def test_no_encrypted_files_before_attack_day(db: sqlite3.Connection) -> None:
    (count,) = db.execute(
        "SELECT COUNT(*) FROM file_versions WHERE status = ? AND snapshot_id < ?",
        (ENCRYPTED, ATTACK_DAY),
    ).fetchone()
    assert count == 0


def test_attack_day_has_encryption(db: sqlite3.Connection) -> None:
    (count,) = db.execute(
        "SELECT COUNT(*) FROM file_versions WHERE status = ? AND snapshot_id = ?",
        (ENCRYPTED, ATTACK_DAY),
    ).fetchone()
    assert count > 0


def test_encrypted_files_have_high_entropy(db: sqlite3.Connection) -> None:
    (low,) = db.execute(
        "SELECT COUNT(*) FROM file_versions WHERE status = ? AND entropy < 7.9", (ENCRYPTED,)
    ).fetchone()
    assert low == 0


def test_clean_files_have_type_appropriate_entropy(db: sqlite3.Connection) -> None:
    lo, hi = db.execute(
        "SELECT MIN(entropy), MAX(entropy) FROM file_versions v JOIN files f ON f.id = v.file_id "
        "WHERE v.status != ? AND f.ext IN ('ts', 'py', 'md', 'csv')",
        (ENCRYPTED,),
    ).fetchone()
    assert lo >= 4.0 and hi <= 5.5


def test_infection_grows_monotonically(db: sqlite3.Connection) -> None:
    counts = [r[0] for r in db.execute("SELECT encrypted_count FROM snapshots ORDER BY id")]
    assert all(b >= a for a, b in zip(counts, counts[1:], strict=False))
    assert counts[-1] > counts[ATTACK_DAY - 1] * 5


def test_encrypted_files_stay_encrypted(db: sqlite3.Connection) -> None:
    (relapsed,) = db.execute(
        """
        SELECT COUNT(*) FROM file_versions a JOIN file_versions b
          ON a.file_id = b.file_id AND b.snapshot_id = a.snapshot_id + 1
        WHERE a.status = ? AND b.status != ?
        """,
        (ENCRYPTED, ENCRYPTED),
    ).fetchone()
    assert relapsed == 0


def test_earliest_encrypted_file_matches_attack_meta(db: sqlite3.Connection) -> None:
    pz_id, actor, first_seen = db.execute(
        "SELECT patient_zero_file_id, actor, first_seen_snapshot_id FROM attack_meta"
    ).fetchone()
    first_snap = db.execute(
        "SELECT MIN(snapshot_id) FROM file_versions WHERE status = ?", (ENCRYPTED,)
    ).fetchone()[0]
    earliest = db.execute(
        "SELECT file_id, modified_by FROM file_versions WHERE status = ? AND snapshot_id = ? "
        "ORDER BY modified_at, file_id LIMIT 1",
        (ENCRYPTED, first_snap),
    ).fetchone()
    actor_name = db.execute("SELECT name FROM users WHERE id = ?", (earliest[1],)).fetchone()[0]
    assert first_snap == first_seen
    assert earliest[0] == pz_id
    assert actor_name == actor


def test_patient_zero_is_deep_in_finance(db: sqlite3.Connection) -> None:
    path, depth = db.execute(
        "SELECT path, depth FROM files WHERE id = (SELECT patient_zero_file_id FROM attack_meta)"
    ).fetchone()
    assert path.startswith("/finance/")
    assert depth >= 4


def test_last_clean_snapshot_is_day_before_attack(db: sqlite3.Connection) -> None:
    (last_clean,) = db.execute("SELECT MAX(id) FROM snapshots WHERE is_clean = 1").fetchone()
    assert last_clean == ATTACK_DAY - 1


def test_legitimate_changes_continue_after_attack(db: sqlite3.Connection) -> None:
    (count,) = db.execute(
        "SELECT COUNT(*) FROM file_versions WHERE status = ? AND snapshot_id > ?",
        (MODIFIED, ATTACK_DAY),
    ).fetchone()
    assert count > 20


def test_encryption_changes_size_by_at_most_three_percent(db: sqlite3.Connection) -> None:
    rows = db.execute(
        """
        SELECT a.size, b.size FROM file_versions a JOIN file_versions b
          ON a.file_id = b.file_id AND b.snapshot_id = a.snapshot_id + 1
        WHERE a.status != ? AND b.status = ?
        """,
        (ENCRYPTED, ENCRYPTED),
    ).fetchall()
    assert rows
    for before, after in rows:
        assert before <= after <= before * 1.03 + 1


def test_indexes_exist(db: sqlite3.Connection) -> None:
    names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
    assert {"idx_versions_snapshot_status", "idx_versions_file"} <= names


def test_snapshot_aggregates_match_rows(db: sqlite3.Connection) -> None:
    for sid, enc in db.execute("SELECT id, encrypted_count FROM snapshots").fetchall():
        (actual,) = db.execute(
            "SELECT COUNT(*) FROM file_versions WHERE snapshot_id = ? AND status = ?",
            (sid, ENCRYPTED),
        ).fetchone()
        assert actual == enc


def test_spread_curve_accelerates_then_saturates() -> None:
    cfg = load_config()
    fractions = [spread_fraction(cfg, k) for k in range(10)]
    assert fractions[0] < 0.05
    assert fractions[5] > 0.7
    assert all(b >= a for a, b in zip(fractions, fractions[1:], strict=False))


def test_cli_overrides_config() -> None:
    cfg = parse_args(["--files", "1234", "--seed", "9", "--days", "25", "--attack-day", "15"])
    assert (cfg.n_files, cfg.seed, cfg.n_days, cfg.attack_day) == (1234, 9, 25, 15)


def test_invalid_config_rejected() -> None:
    with pytest.raises(ValueError):
        load_config(attack_day=99)


def test_process_events_record_the_attack_process(db: sqlite3.Connection) -> None:
    pz, process = db.execute("SELECT patient_zero_file_id, process FROM attack_meta").fetchone()
    row = db.execute(
        "SELECT p.name FROM file_events e JOIN processes p ON p.id = e.process_id "
        "WHERE e.file_id = ? ORDER BY e.at DESC LIMIT 1",
        (pz,),
    ).fetchone()
    assert row[0] == process


def test_folder_names_are_plausible(dataset: Path) -> None:
    """No month inside another month or the wrong quarter, no region inside a region."""

    months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    regions = {"emea", "apac", "na", "latam"}
    con = sqlite3.connect(dataset)
    for (path,) in con.execute("SELECT path FROM files WHERE is_dir = 1"):
        parts = [_base(p) for p in path.split("/") if p]
        found_months = [p for p in parts if p in months]
        assert len(found_months) <= 1, path
        quarters = [p for p in parts if len(p) == 2 and p[0] == "Q" and p[1].isdigit()]
        if found_months and quarters:
            assert months.index(found_months[0]) // 3 + 1 == int(quarters[0][1]), path
        assert len([p for p in parts if p in regions]) <= 1, path


def _base(name: str) -> str:
    head, sep, tail = name.rpartition("-")
    return head if sep and tail.isdigit() else name
