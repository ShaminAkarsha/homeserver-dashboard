"""Reachability checks for the configured services, run from the server itself."""
from __future__ import annotations

import http.client
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from .config import CONFIG

CHECK_SECONDS = 15
TIMEOUT = 2.5


def check(port: int, path: str = "/") -> dict:
    """Any HTTP answer (including 401 or 404) counts as up; a refused or silent port is down."""
    start = time.perf_counter()
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=TIMEOUT)
    try:
        conn.request("GET", path or "/", headers={"User-Agent": "homeserver-dashboard"})
        resp = conn.getresponse()
        resp.read(1024)
        return {"up": True, "status": resp.status, "latency_ms": round((time.perf_counter() - start) * 1000, 1)}
    except (OSError, http.client.HTTPException) as exc:
        return {"up": False, "status": None, "latency_ms": None, "error": type(exc).__name__}
    finally:
        conn.close()


class ServiceChecker:
    def __init__(self) -> None:
        self.services = CONFIG.get("services", [])
        self.results: dict[str, dict] = {}
        self.checked_at: float | None = None
        self.lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=max(1, min(8, len(self.services))))
        self._thread = threading.Thread(target=self._loop, name="service-checker", daemon=True)

    def start(self) -> None:
        self._thread.start()

    def run_once(self) -> None:
        futures = {s["id"]: self._pool.submit(check, int(s["port"]), s.get("path", "/")) for s in self.services}
        results = {sid: f.result() for sid, f in futures.items()}
        with self.lock:
            self.results = results
            self.checked_at = time.time()

    def _loop(self) -> None:
        while True:
            try:
                self.run_once()
            except Exception:
                pass
            time.sleep(CHECK_SECONDS)

    def snapshot(self) -> dict:
        with self.lock:
            return {"checked_at": self.checked_at, "results": dict(self.results)}
