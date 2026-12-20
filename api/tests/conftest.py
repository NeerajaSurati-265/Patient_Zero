from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from api import db as db_module
from api.schema import schema
from generator.config import load_config
from generator.simulate import generate


@pytest.fixture(scope="session")
def dataset_path(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Path]:
    path = generate(
        load_config(n_files=2500, seed=11), out=tmp_path_factory.mktemp("api") / "pz.db"
    )
    mp = pytest.MonkeyPatch()
    mp.setenv("PZ_DB", str(path))
    mp.setenv("PZ_WARM", "0")
    db_module._open.cache_clear()
    yield path
    mp.undo()
    db_module._open.cache_clear()


@pytest.fixture(scope="session")
def truth(dataset_path: Path) -> dict[str, Any]:
    conn = sqlite3.connect(dataset_path)
    pz, actor, process, first_seen, started = conn.execute("SELECT * FROM attack_meta").fetchone()
    path = conn.execute("SELECT path FROM files WHERE id = ?", (pz,)).fetchone()[0]
    conn.close()
    return {
        "pz": pz,
        "path": path,
        "actor": actor,
        "process": process,
        "first_seen": first_seen,
        "started": started,
    }


@pytest.fixture()
def gql(dataset_path: Path):  # noqa: ANN201
    def run(query: str, **variables: object) -> dict[str, Any]:
        result = schema.execute_sync(query, variable_values=variables or None)
        assert result.errors is None, result.errors
        assert result.data is not None
        return result.data

    return run


@pytest.fixture()
def gql_error(dataset_path: Path):  # noqa: ANN201
    def run(query: str, **variables: object) -> str:
        result = schema.execute_sync(query, variable_values=variables or None)
        assert result.errors, "expected an error"
        return result.errors[0].message

    return run
