from __future__ import annotations

import gzip
import json
import time
from pathlib import Path

from fastapi.testclient import TestClient

from api.main import create_app

TREE = '{ tree(snapshotId: "30") { snapshotId count size entropy status modifiedAt modifiedBy } }'


def client() -> TestClient:
    return TestClient(create_app())


def test_health(dataset_path: Path) -> None:
    body = client().get("/health").json()
    assert body["status"] == "ok"
    assert body["snapshots"] == 30


def test_graphql_over_http_is_gzipped(dataset_path: Path) -> None:
    res = client().post("/graphql", json={"query": TREE}, headers={"Accept-Encoding": "gzip"})
    assert res.status_code == 200
    assert res.headers.get("content-encoding") == "gzip"
    assert res.json()["data"]["tree"]["count"] > 0


def test_cors_allows_vite_dev_server(dataset_path: Path) -> None:
    res = client().options(
        "/graphql",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_tree_budget_scaled(dataset_path: Path) -> None:
    """Budget check on the small fixture: payload per node and warm latency.

    The 100k numbers (gzip < 3 MB, warm < 300 ms) are measured by
    `python -m api.bench` and recorded in PROGRESS.md / README.md.
    """
    c = client()
    c.post("/graphql", json={"query": TREE})
    started = time.perf_counter()
    res = c.post("/graphql", json={"query": TREE})
    elapsed = time.perf_counter() - started
    raw = json.dumps(res.json()).encode()
    count = res.json()["data"]["tree"]["count"]
    per_node_gz = len(gzip.compress(raw)) / count
    assert per_node_gz < 3_000_000 / 100_000
    assert elapsed < 0.3


def test_ready_after_startup(dataset_path: Path) -> None:
    with TestClient(create_app()) as c:  # the context manager runs the lifespan hook
        res = c.get("/ready")
    assert res.status_code == 200
    assert res.json()["ready"] is True
