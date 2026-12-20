from __future__ import annotations

import argparse
from dataclasses import dataclass, fields, replace
from pathlib import Path

import yaml

DEFAULT_CONFIG_PATH = Path(__file__).with_name("config.yaml")


@dataclass(frozen=True)
class SimConfig:
    n_files: int = 100_000
    n_days: int = 30
    attack_day: int = 19
    seed: int = 42
    start_date: str = "2026-11-12"
    snapshot_hour: int = 23
    spread_rate: float = 1.15
    spread_midpoint: float = 3.0
    spread_cap: float = 0.9
    actor: str = "dana.k"
    process: str = "invoice_viewer.exe → cryptor.dll"
    patient_zero_time: str = "04:12:07"
    out: str = "data/patient_zero.db"

    def validate(self) -> SimConfig:
        if self.n_files < 200:
            raise ValueError("n_files must be at least 200")
        if not 2 <= self.attack_day <= self.n_days:
            raise ValueError("attack_day must be between 2 and n_days")
        if not 0 < self.spread_cap <= 1:
            raise ValueError("spread_cap must be in (0, 1]")
        return self


def load_config(path: Path = DEFAULT_CONFIG_PATH, **overrides: object) -> SimConfig:
    data: dict[str, object] = {}
    if path.exists():
        data = yaml.safe_load(path.read_text()) or {}
    known = {f.name for f in fields(SimConfig)}
    cfg = SimConfig(**{k: v for k, v in data.items() if k in known})  # type: ignore[arg-type]
    clean = {k: v for k, v in overrides.items() if v is not None and k in known}
    return replace(cfg, **clean).validate()  # type: ignore[arg-type]


def parse_args(argv: list[str] | None = None) -> SimConfig:
    p = argparse.ArgumentParser(description="Generate a Patient Zero snapshot dataset.")
    p.add_argument("--config", type=Path, default=DEFAULT_CONFIG_PATH)
    p.add_argument("--files", dest="n_files", type=int)
    p.add_argument("--days", dest="n_days", type=int)
    p.add_argument("--attack-day", dest="attack_day", type=int)
    p.add_argument("--seed", type=int)
    p.add_argument("--spread-rate", dest="spread_rate", type=float)
    p.add_argument("--out", type=str)
    args = vars(p.parse_args(argv))
    path = args.pop("config")
    return load_config(path, **args)
