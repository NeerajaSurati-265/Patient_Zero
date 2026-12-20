"""FastAPI app: GraphQL at /graphql, health check at /health."""

from __future__ import annotations

import logging
import os
import threading
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from strawberry.fastapi import GraphQLRouter

from api.db import db_path_from_env, get_dataset
from api.schema import schema
from api.services import forensics, tree_blob

log = logging.getLogger("uvicorn.error")
_warm = threading.Event()
_warm_seconds: list[float] = []


def warm_caches() -> None:
    """Load every snapshot into memory in the background so first clicks are fast.

    What the first screen needs (structure, day 1, the snapshot list's forensics)
    is warmed first; the remaining snapshots follow.
    """
    started = time.perf_counter()
    try:
        ds = get_dataset()
    except FileNotFoundError:
        _warm.set()
        return
    try:
        tree_blob.cached_structure(ds)
        first = ds.snapshots[0].id if ds.snapshots else None
        if first is not None:
            tree_blob.cached_snapshot(ds, first)
        last_clean = forensics.last_clean_snapshot(ds)
        forensics.patient_zero(ds)
        forensics.spread(ds)
        if last_clean is not None:
            forensics.restore_preview(ds, last_clean.id)
        for snap in ds.snapshots:
            tree_blob.cached_snapshot(ds, snap.id)
    finally:
        _warm_seconds.append(time.perf_counter() - started)
        _warm.set()
        log.info("caches warm in %.1f s", _warm_seconds[-1])


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    if os.environ.get("PZ_WARM", "1") == "1":
        threading.Thread(target=warm_caches, daemon=True).start()
    else:
        _warm.set()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Patient Zero API", version="0.1.0", lifespan=lifespan)
    origins = os.environ.get(
        "PZ_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"
    ).split(",")
    app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )
    app.include_router(GraphQLRouter(schema), prefix="/graphql")

    @app.get("/ready")
    def ready(response: Response) -> dict[str, object]:
        """503 until the snapshot caches are warm; dev.sh and Playwright wait on this."""
        if not _warm.is_set():
            response.status_code = 503
            return {"ready": False}
        return {"ready": True, "warm_seconds": round(_warm_seconds[-1], 2) if _warm_seconds else 0}

    @app.get("/health")
    def health() -> dict[str, object]:
        path = db_path_from_env()
        try:
            ds = get_dataset()
        except FileNotFoundError:
            return {"status": "no-dataset", "db": str(path)}
        return {
            "status": "ok",
            "db": path.name,
            "nodes": ds.node_count,
            "snapshots": len(ds.snapshots),
        }

    return app


app = create_app()
