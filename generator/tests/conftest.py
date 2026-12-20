from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest

from generator.config import load_config
from generator.simulate import generate


@pytest.fixture(scope="session")
def dataset(tmp_path_factory: pytest.TempPathFactory) -> Path:
    cfg = load_config(n_files=3000, seed=7)
    return generate(cfg, out=tmp_path_factory.mktemp("gen") / "pz.db")


@pytest.fixture()
def db(dataset: Path) -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(dataset)
    yield conn
    conn.close()
