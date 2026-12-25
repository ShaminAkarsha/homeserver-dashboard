"""HTTP API and static file server for the home server dashboard."""
from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import CONFIG, STATIC_DIR
from .services import ServiceChecker
from .speedtest import SpeedTest
from .system import SystemMonitor

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

app = FastAPI(title="homeserver dashboard", docs_url="/api/docs", openapi_url="/api/openapi.json")

monitor = SystemMonitor()
checker = ServiceChecker()
speed = SpeedTest()


@app.on_event("startup")
def _start() -> None:
    monitor.start()
    checker.start()


@app.get("/api/info")
def info() -> dict:
    return {
        "title": CONFIG.get("title", "homeserver"),
        "services": CONFIG.get("services", []),
        "links": CONFIG.get("links", []),
        **monitor.static,
    }


@app.get("/api/system")
def system() -> dict:
    return monitor.snapshot()


@app.get("/api/services")
def services() -> dict:
    return checker.snapshot()


@app.get("/api/speedtest")
def speedtest_state() -> dict:
    return speed.snapshot()


@app.post("/api/speedtest")
def speedtest_start():
    ok, message = speed.start()
    return JSONResponse({"ok": ok, "message": message}, status_code=202 if ok else 409)


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


if STATIC_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        target = (STATIC_DIR / path).resolve()
        if path and target.is_file() and STATIC_DIR.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(STATIC_DIR / "index.html", headers={"Cache-Control": "no-cache"})
