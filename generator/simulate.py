"""CLI entry point: python -m generator.simulate --files 100000 --days 30 --seed 42"""

from __future__ import annotations

import time
from dataclasses import asdict
from pathlib import Path

from generator.activity import Simulation
from generator.config import SimConfig, parse_args
from generator.store import DatasetWriter
from generator.tree import build_tree

GENERATOR_VERSION = "1"


def generate(cfg: SimConfig, out: Path | None = None, verbose: bool = False) -> Path:
    started = time.perf_counter()
    path = Path(out or cfg.out)
    tree = build_tree(cfg.seed, cfg.n_files, cfg.n_days)
    sim = Simulation(cfg, tree)
    writer = DatasetWriter(path)
    meta = {k: str(v) for k, v in asdict(cfg).items() if k != "out"}
    meta["generator_version"] = GENERATOR_VERSION
    meta["node_count"] = str(tree.n_nodes)
    writer.write_meta(meta)
    writer.write_users(sim.users)
    writer.write_tree(tree)
    for snap in sim.run():
        writer.write_snapshot(snap)
        if verbose:
            print(f"  day {snap.day:>2}: {len(snap.file_ids):,} rows", flush=True)
    writer.write_attack(sim.attack_meta())
    writer.finish()
    if verbose:
        elapsed = time.perf_counter() - started
        size_mb = path.stat().st_size / 1e6
        print(f"wrote {path} ({tree.n_nodes:,} nodes, {size_mb:.1f} MB) in {elapsed:.1f}s")
    return path


def main(argv: list[str] | None = None) -> None:
    cfg = parse_args(argv)
    generate(cfg, verbose=True)


if __name__ == "__main__":
    main()
