"""Internet speed test against Cloudflare's speed-test endpoints (speed.cloudflare.com).

Method
- Latency: 15 small requests on a warm HTTPS connection; median round trip minus the
  server's own processing time (Server-Timing header). Jitter = mean absolute
  difference between consecutive round trips.
- Download / upload: N parallel streams for a fixed time. Throughput is computed over
  the window after the first 1.5 s, so TCP slow start does not drag the result down.
"""
from __future__ import annotations

import http.client
import json
import logging
import os
import re
import statistics
import threading
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from .config import CONFIG, DATA_DIR

log = logging.getLogger("dashboard.speedtest")

BASE = os.environ.get("SPEEDTEST_BASE", "https://speed.cloudflare.com")
DOWN_CHUNK_BYTES = 50_000_000      # size requested per download request
UP_BODY_BYTES = 20_000_000         # size of each upload request body
SKIP_SECONDS = 1.5                 # ramp-up excluded from the result
READ = 64 * 1024
HISTORY_FILE = DATA_DIR / "speedtests.json"

_TIMING = re.compile(r"dur=([0-9.]+)")


def _conn() -> http.client.HTTPConnection:
    parts = urlsplit(BASE)
    cls = http.client.HTTPSConnection if parts.scheme == "https" else http.client.HTTPConnection
    return cls(parts.hostname, parts.port, timeout=15)


def _headers() -> dict:
    return {"User-Agent": "homeserver-dashboard/1.0", "Accept-Encoding": "identity"}


class SpeedTest:
    def __init__(self) -> None:
        self.cfg = CONFIG.get("speedtest", {})
        self.lock = threading.Lock()
        self.state: dict = {"running": False, "phase": "idle", "progress": 0.0, "live_mbps": None,
                            "partial": {}, "error": None, "started_at": None}
        self.history: list[dict] = self._load()
        interval = float(self.cfg.get("interval_hours", 0) or 0)
        if interval > 0:
            threading.Thread(target=self._scheduler, args=(interval,), name="speedtest-schedule", daemon=True).start()

    # ---------- persistence ----------
    def _load(self) -> list[dict]:
        try:
            return json.loads(HISTORY_FILE.read_text())
        except (OSError, json.JSONDecodeError):
            return []

    def _save(self) -> None:
        try:
            HISTORY_FILE.parent.mkdir(parents=True, exist_ok=True)
            tmp = HISTORY_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.history))
            tmp.replace(HISTORY_FILE)
        except OSError as exc:
            log.error("Could not save results: %s", exc)

    # ---------- public ----------
    def snapshot(self) -> dict:
        with self.lock:
            return {"state": dict(self.state), "history": list(self.history[-50:]),
                    "settings": {k: self.cfg.get(k) for k in ("interval_hours", "download_seconds",
                                                              "upload_seconds", "streams", "min_gap_seconds")}}

    def start(self, trigger: str = "manual") -> tuple[bool, str]:
        with self.lock:
            if self.state["running"]:
                return False, "A test is already running."
            gap = float(self.cfg.get("min_gap_seconds", 60))
            if self.history and trigger == "manual" and time.time() - self.history[-1]["timestamp"] < gap:
                wait = int(gap - (time.time() - self.history[-1]["timestamp"]))
                return False, f"Please wait {wait} s before the next test."
            self.state = {"running": True, "phase": "starting", "progress": 0.0, "live_mbps": None,
                          "partial": {}, "error": None, "started_at": time.time()}
        threading.Thread(target=self._run, args=(trigger,), name="speedtest", daemon=True).start()
        return True, "started"

    # ---------- internals ----------
    def _set(self, **kw) -> None:
        with self.lock:
            self.state.update(kw)

    def _partial(self, **kw) -> None:
        with self.lock:
            self.state["partial"].update(kw)

    def _scheduler(self, hours: float) -> None:
        while True:
            time.sleep(hours * 3600)
            self.start(trigger="scheduled")

    def _run(self, trigger: str) -> None:
        try:
            meta = self._meta()
            self._set(phase="latency", progress=0.0)
            ping, jitter = self._latency()
            self._partial(ping_ms=ping, jitter_ms=jitter)
            self._set(phase="download", progress=0.0)
            down_mbps, down_bytes = self._transfer("down", float(self.cfg.get("download_seconds", 8)))
            self._partial(download_mbps=down_mbps)
            self._set(phase="upload", progress=0.0, live_mbps=None)
            up_mbps, up_bytes = self._transfer("up", float(self.cfg.get("upload_seconds", 6)))
            self._partial(upload_mbps=up_mbps)
            result = {
                "id": uuid.uuid4().hex[:12],
                "timestamp": time.time(),
                "download_mbps": down_mbps,
                "upload_mbps": up_mbps,
                "ping_ms": ping,
                "jitter_ms": jitter,
                "data_mb": round((down_bytes + up_bytes) / 1e6, 1),
                "server": meta.get("server"),
                "isp": meta.get("isp"),
                "trigger": trigger,
            }
            with self.lock:
                self.history.append(result)
                keep = int(self.cfg.get("keep_results", 200))
                self.history = self.history[-keep:]
                self.state.update(running=False, phase="done", progress=1.0, live_mbps=None, partial=result)
            self._save()
        except Exception as exc:  # report any failure to the UI
            log.exception("Speed test failed")
            self._set(running=False, phase="error", error=f"{type(exc).__name__}: {exc}", live_mbps=None)

    def _meta(self) -> dict:
        conn = _conn()
        try:
            conn.request("GET", "/meta", headers=_headers())
            resp = conn.getresponse()
            data = json.loads(resp.read() or b"{}") if resp.status == 200 else {}
        except (OSError, http.client.HTTPException, ValueError):
            data = {}
        finally:
            conn.close()
        place = ", ".join(x for x in (data.get("city"), data.get("country")) if x)
        colo = data.get("colo")
        server = f"Cloudflare {colo}" + (f" ({place})" if place else "") if colo else None
        return {"server": server, "isp": data.get("asOrganization")}

    def _latency(self) -> tuple[float, float]:
        conn = _conn()
        rtts: list[float] = []
        try:
            for i in range(16):
                start = time.perf_counter()
                conn.request("GET", "/__down?bytes=0", headers=_headers())
                resp = conn.getresponse()
                resp.read()
                rtt = (time.perf_counter() - start) * 1000
                server = resp.getheader("Server-Timing") or ""
                match = _TIMING.search(server)
                if match:
                    rtt = max(0.1, rtt - float(match.group(1)))
                if i > 0:  # first request includes the TLS handshake
                    rtts.append(rtt)
                self._set(progress=(i + 1) / 16)
        finally:
            conn.close()
        ping = statistics.median(rtts)
        jitter = statistics.mean(abs(a - b) for a, b in zip(rtts, rtts[1:])) if len(rtts) > 1 else 0.0
        return round(ping, 1), round(jitter, 1)

    def _transfer(self, direction: str, seconds: float) -> tuple[float, int]:
        streams = max(1, int(self.cfg.get("streams", 4)))
        counters = [0] * streams
        stop = threading.Event()
        errors: list[str] = []
        payload = os.urandom(READ)

        def worker(i: int) -> None:
            conn = _conn()
            try:
                while not stop.is_set():
                    if direction == "down":
                        conn.request("GET", f"/__down?bytes={DOWN_CHUNK_BYTES}", headers=_headers())
                        resp = conn.getresponse()
                        while not stop.is_set():
                            chunk = resp.read(READ)
                            if not chunk:
                                break
                            counters[i] += len(chunk)
                        if stop.is_set():
                            return
                    else:
                        conn.putrequest("POST", "/__up", skip_accept_encoding=True)
                        for k, v in _headers().items():
                            conn.putheader(k, v)
                        conn.putheader("Content-Type", "application/octet-stream")
                        conn.putheader("Content-Length", str(UP_BODY_BYTES))
                        conn.endheaders()
                        sent = 0
                        while sent < UP_BODY_BYTES and not stop.is_set():
                            piece = payload[: min(READ, UP_BODY_BYTES - sent)]
                            conn.send(piece)
                            sent += len(piece)
                            counters[i] += len(piece)
                        if stop.is_set():
                            return
                        conn.getresponse().read()
            except (OSError, http.client.HTTPException) as exc:
                if not stop.is_set():
                    errors.append(f"{type(exc).__name__}: {exc}")
            finally:
                conn.close()

        threads = [threading.Thread(target=worker, args=(i,), daemon=True) for i in range(streams)]
        start = time.perf_counter()
        for t in threads:
            t.start()
        samples: list[tuple[float, int]] = [(0.0, 0)]
        while True:
            time.sleep(0.25)
            elapsed = time.perf_counter() - start
            total = sum(counters)
            samples.append((elapsed, total))
            back = next((s for s in reversed(samples) if elapsed - s[0] >= 1.0), samples[0])
            live = (total - back[1]) * 8 / max(1e-6, elapsed - back[0]) / 1e6
            self._set(progress=min(1.0, elapsed / seconds), live_mbps=round(live, 2))
            if elapsed >= seconds or (errors and len(errors) >= streams):
                break
        stop.set()
        for t in threads:
            t.join(timeout=3)
        end_t, end_b = samples[-1]
        if end_b == 0 and errors:
            raise RuntimeError(errors[0])
        skip = next((s for s in samples if s[0] >= SKIP_SECONDS), samples[0])
        if end_t - skip[0] < 1.0:
            skip = samples[0]
        mbps = (end_b - skip[1]) * 8 / max(1e-6, end_t - skip[0]) / 1e6
        return round(mbps, 2), end_b
