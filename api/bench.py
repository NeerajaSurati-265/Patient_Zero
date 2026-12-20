"""Measure the tree payload budget on the configured dataset (PZ_DB).

Usage: python -m api.bench
"""

from __future__ import annotations

import gzip
import json
import statistics
import time

from fastapi.testclient import TestClient

from api.main import create_app

TREE = (
    "query($id: ID!) { tree(snapshotId: $id) { snapshotId count size entropy status "
    "modifiedAt modifiedBy } }"
)
STRUCTURE = "{ treeStructure { count paths parent isDir users } }"


def main() -> None:
    client = TestClient(create_app())
    timings: dict[str, list[float]] = {"cold": [], "warm": []}
    size_gz = 0
    for sid in range(1, 31):
        for phase in ("cold", "warm"):
            t = time.perf_counter()
            res = client.post(
                "/graphql",
                json={"query": TREE, "variables": {"id": str(sid)}},
                headers={"Accept-Encoding": "gzip"},
            )
            timings[phase].append((time.perf_counter() - t) * 1000)
        size_gz = max(size_gz, len(gzip.compress(res.content)))
    s = client.post("/graphql", json={"query": STRUCTURE})
    structure_raw = len(s.content)
    structure_gz = len(gzip.compress(s.content))
    count = json.loads(res.content)["data"]["tree"]["count"]
    print(f"nodes: {count:,}")
    print(f"tree payload: raw {len(res.content) / 1e6:.2f} MB, gzip {size_gz / 1e6:.2f} MB")
    print(f"tree cold:  median {statistics.median(timings['cold']):.0f} ms")
    print(
        f"tree warm:  median {statistics.median(timings['warm']):.0f} ms, "
        f"max {max(timings['warm']):.0f} ms"
    )
    print(f"structure: raw {structure_raw / 1e6:.2f} MB, gzip {structure_gz / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
