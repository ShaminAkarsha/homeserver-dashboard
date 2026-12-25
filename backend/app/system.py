"""Host system metrics.

The container runs with the host's network namespace and the host root filesystem
mounted read-only at HOSTFS, so /proc/stat, /proc/meminfo, /proc/net/* and /sys
describe the host, and disk usage is read through HOSTFS.
"""
from __future__ import annotations

import os
import platform
import socket
import threading
import time
from collections import deque
from pathlib import Path

import psutil

from .config import CONFIG, HOSTFS
from .gpu import IntelGPU

SAMPLE_SECONDS = 2.0
HISTORY_POINTS = 180  # 6 minutes at 2 s

EXCLUDED_MOUNT_PREFIXES = ("/boot", "/snap", "/var/lib/docker", "/run", "/proc", "/sys", "/dev")
EXCLUDED_FSTYPES = {"squashfs", "overlay", "tmpfs", "devtmpfs", "nsfs", "autofs"}


def _read(path: Path) -> str | None:
    try:
        return path.read_text().strip()
    except OSError:
        return None


def _in_container() -> bool:
    """True when the host root is mounted at HOSTFS (the normal Docker setup)."""
    return HOSTFS != Path("/") and HOSTFS.is_dir() and any(HOSTFS.iterdir())


def host_path(path: str) -> Path:
    return HOSTFS / path.lstrip("/") if _in_container() else Path(path)


def _os_name() -> str:
    text = _read(host_path("/etc/os-release")) or ""
    for line in text.splitlines():
        if line.startswith("PRETTY_NAME="):
            return line.split("=", 1)[1].strip('"')
    return platform.system()


def _cpu_model() -> str:
    for line in (_read(Path("/proc/cpuinfo")) or "").splitlines():
        if line.startswith("model name"):
            return " ".join(line.split(":", 1)[1].split())
    return platform.processor() or "CPU"


def _hostname() -> str:
    return _read(host_path("/etc/hostname")) or socket.gethostname()


def _default_iface() -> str | None:
    wanted = CONFIG.get("network_interface", "auto")
    if wanted and wanted != "auto":
        return wanted
    for line in (_read(Path("/proc/net/route")) or "").splitlines()[1:]:
        fields = line.split()
        if len(fields) > 2 and fields[1] == "00000000":
            return fields[0]
    return None


def _fs_labels() -> dict[str, str]:
    """Map device name (e.g. 'sda3') to filesystem label, from /dev/disk/by-label."""
    out: dict[str, str] = {}
    for root in (host_path("/dev/disk/by-label"), Path("/dev/disk/by-label")):
        if not root.is_dir():
            continue
        for link in root.iterdir():
            try:
                out[link.resolve().name] = link.name.encode().decode("unicode_escape")
            except (OSError, UnicodeDecodeError):
                continue
        if out:
            break
    return out


def _disks() -> list[dict]:
    labels: dict = CONFIG.get("disk_labels", {})
    explicit = CONFIG.get("disks") or []
    out: list[dict] = []
    if explicit:
        try:
            root_dev = os.stat(host_path("/")).st_dev
        except OSError:
            root_dev = None
        for disk in explicit:
            path = disk.get("path", "/")
            label = disk.get("label") or labels.get(path) or path
            target = host_path(path)
            try:
                dev = os.stat(target).st_dev
                usage = psutil.disk_usage(str(target))
            except OSError:
                out.append({"label": label, "mount": path, "error": "not found"})
                continue
            if path != "/" and dev == root_dev and not disk.get("allow_on_root"):
                # The folder exists but nothing is mounted there: it sits on the system disk.
                out.append({"label": label, "mount": path, "error": "not mounted"})
                continue
            out.append(_disk_entry(label, path, "", "", usage))
        return out

    container = _in_container()
    prefix = str(HOSTFS)
    fs_labels = _fs_labels()
    seen: dict[str, dict] = {}
    for part in psutil.disk_partitions(all=False):
        mount = part.mountpoint
        if container:
            if mount != prefix and not mount.startswith(prefix + "/"):
                continue
            mount = mount[len(prefix):] or "/"
        if part.fstype in EXCLUDED_FSTYPES or part.device.startswith("/dev/loop"):
            continue
        if mount != "/" and mount.startswith(EXCLUDED_MOUNT_PREFIXES):
            continue
        if not part.device.startswith("/dev/"):
            continue
        try:
            usage = psutil.disk_usage(part.mountpoint)
        except OSError:
            continue
        name = labels.get(mount) or fs_labels.get(Path(part.device).name) or (Path(mount).name or "/")
        entry = _disk_entry(name, mount, part.device, part.fstype, usage)
        current = seen.get(part.device)
        if current is None or len(mount) < len(current["mount"]):
            seen[part.device] = entry
    out = sorted(seen.values(), key=lambda d: (d["mount"] != "/", d["mount"]))
    return out


def _disk_entry(label: str, mount: str, device: str, fstype: str, usage) -> dict:
    return {
        "label": label, "mount": mount, "device": device, "fstype": fstype,
        "total": usage.total, "used": usage.used, "free": usage.free, "percent": round(usage.percent, 1),
    }


def _temperatures() -> dict:
    try:
        temps = psutil.sensors_temperatures()
    except (AttributeError, OSError):
        return {"cpu": None, "sensors": []}
    cpu = None
    sensors = []
    for chip, entries in temps.items():
        for entry in entries:
            label = entry.label or chip
            sensors.append({"chip": chip, "label": label, "current": entry.current,
                            "high": entry.high, "critical": entry.critical})
            if chip == "coretemp" and label.lower().startswith("package"):
                cpu = entry.current
    if cpu is None:
        core = [s["current"] for s in sensors if s["chip"] in ("coretemp", "k10temp", "zenpower")]
        cpu = max(core) if core else None
    return {"cpu": cpu, "sensors": sensors}


def _battery() -> dict | None:
    try:
        bat = psutil.sensors_battery()
    except (AttributeError, OSError):
        return None
    if bat is None:
        return None
    secs = bat.secsleft if isinstance(bat.secsleft, int) and bat.secsleft >= 0 else None
    return {"percent": round(bat.percent, 1), "plugged": bool(bat.power_plugged), "seconds_left": secs}


class SystemMonitor:
    """Samples the host every SAMPLE_SECONDS in a background thread."""

    def __init__(self) -> None:
        self.gpu = IntelGPU()
        self.history: deque[dict] = deque(maxlen=HISTORY_POINTS)
        self.lock = threading.Lock()
        self._net_last: tuple[float, int, int] | None = None
        self._ts_last: tuple[float, int, int] | None = None
        self.iface = _default_iface()
        self.rates = {"rx_bps": 0.0, "tx_bps": 0.0, "ts_rx_bps": 0.0, "ts_tx_bps": 0.0}
        self.static = {
            "hostname": _hostname(),
            "os": _os_name(),
            "kernel": platform.release(),
            "cpu_model": _cpu_model(),
            "cores": psutil.cpu_count(logical=False) or 0,
            "threads": psutil.cpu_count(logical=True) or 0,
            "gpu_name": self.gpu.name,
        }
        psutil.cpu_percent(interval=None)
        psutil.cpu_percent(interval=None, percpu=True)
        self._thread = threading.Thread(target=self._loop, name="system-sampler", daemon=True)

    def start(self) -> None:
        self._thread.start()

    def _rate(self, last, rx, tx, now):
        if last is None:
            return 0.0, 0.0
        dt = now - last[0]
        if dt <= 0:
            return 0.0, 0.0
        return max(0.0, (rx - last[1]) * 8 / dt), max(0.0, (tx - last[2]) * 8 / dt)

    def _loop(self) -> None:
        while True:
            try:
                self._sample()
            except Exception:  # never let the sampler die
                pass
            time.sleep(SAMPLE_SECONDS)

    def _sample(self) -> None:
        now = time.monotonic()
        self.gpu.sample()
        cpu = psutil.cpu_percent(interval=None)
        self._per_core = psutil.cpu_percent(interval=None, percpu=True)
        mem = psutil.virtual_memory()
        counters = psutil.net_io_counters(pernic=True)
        if self.iface not in counters:
            self.iface = _default_iface()
        rx_bps = tx_bps = ts_rx = ts_tx = 0.0
        if self.iface and self.iface in counters:
            c = counters[self.iface]
            rx_bps, tx_bps = self._rate(self._net_last, c.bytes_recv, c.bytes_sent, now)
            self._net_last = (now, c.bytes_recv, c.bytes_sent)
        if "tailscale0" in counters:
            c = counters["tailscale0"]
            ts_rx, ts_tx = self._rate(self._ts_last, c.bytes_recv, c.bytes_sent, now)
            self._ts_last = (now, c.bytes_recv, c.bytes_sent)
        temps = _temperatures()
        with self.lock:
            self.rates = {"rx_bps": rx_bps, "tx_bps": tx_bps, "ts_rx_bps": ts_rx, "ts_tx_bps": ts_tx}
            self.temps = temps
            self.history.append({
                "t": round(time.time(), 1),
                "cpu": round(cpu, 1),
                "mem": round(mem.percent, 1),
                "gpu": None if self.gpu.busy is None else round(self.gpu.busy, 1),
                "rx": round(rx_bps), "tx": round(tx_bps),
                "temp": temps.get("cpu"),
            })

    def snapshot(self) -> dict:
        mem = psutil.virtual_memory()
        swap = psutil.swap_memory()
        freq = psutil.cpu_freq()
        try:
            load = os.getloadavg()
        except OSError:
            load = (0.0, 0.0, 0.0)
        with self.lock:
            history = list(self.history)
            rates = dict(self.rates)
            temps = getattr(self, "temps", {"cpu": None, "sensors": []})
            per_core = list(getattr(self, "_per_core", []))
        last = history[-1] if history else {}
        counters = psutil.net_io_counters(pernic=True)
        iface_total = counters.get(self.iface) if self.iface else None
        addrs = []
        if self.iface:
            for a in psutil.net_if_addrs().get(self.iface, []):
                if a.family == socket.AF_INET:
                    addrs.append(a.address)
        return {
            "time": time.time(),
            "uptime_seconds": int(time.time() - psutil.boot_time()),
            "cpu": {
                "percent": last.get("cpu", 0.0),
                "per_core": per_core,
                "freq_mhz": round(freq.current) if freq else None,
                "max_freq_mhz": round(freq.max) if freq and freq.max else None,
                "load": [round(x, 2) for x in load],
                "temp_c": temps.get("cpu"),
            },
            "memory": {
                "total": mem.total, "used": mem.total - mem.available, "available": mem.available,
                "cached": getattr(mem, "cached", 0) + getattr(mem, "buffers", 0),
                "percent": round(mem.percent, 1),
                "swap_total": swap.total, "swap_used": swap.used, "swap_percent": round(swap.percent, 1),
            },
            "gpu": self.gpu.snapshot(),
            "temperatures": temps.get("sensors", []),
            "disks": _disks(),
            "network": {
                "interface": self.iface, "addresses": addrs,
                **{k: round(v) for k, v in rates.items()},
                "total_rx": iface_total.bytes_recv if iface_total else 0,
                "total_tx": iface_total.bytes_sent if iface_total else 0,
                "tailscale": "tailscale0" in counters,
            },
            "battery": _battery(),
            "history": history,
        }
