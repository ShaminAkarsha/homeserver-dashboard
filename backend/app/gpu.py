"""Intel integrated GPU activity from sysfs, without root or perf access.

Activity is derived from RC6 residency: RC6 is the GPU's deepest idle state, so the
fraction of wall time NOT spent in RC6 approximates how busy the GPU is. Frequency
comes from gt_act_freq_mhz (actual) or gt_cur_freq_mhz (requested).
"""
from __future__ import annotations

import time
from pathlib import Path

from .config import HOSTFS

# PCI device IDs of common Intel iGPUs (8086:xxxx). Unknown IDs fall back to a generic name.
KNOWN = {
    "5917": "Intel UHD Graphics 620", "5916": "Intel HD Graphics 620", "3ea0": "Intel UHD Graphics 620",
    "591b": "Intel HD Graphics 630", "3e92": "Intel UHD Graphics 630", "9bc8": "Intel UHD Graphics 630",
    "9a49": "Intel Iris Xe Graphics", "46a6": "Intel Iris Xe Graphics", "4626": "Intel UHD Graphics",
    "4e55": "Intel UHD Graphics (Jasper Lake)", "46d1": "Intel UHD Graphics (Alder Lake-N)",
}


def _read(path: Path) -> str | None:
    try:
        return path.read_text().strip()
    except OSError:
        return None


def _read_int(path: Path) -> int | None:
    text = _read(path)
    try:
        return int(text) if text is not None else None
    except ValueError:
        return None


class IntelGPU:
    def __init__(self) -> None:
        self.card = self._find_card()
        self.name = "No Intel GPU found"
        self.rc6_path: Path | None = None
        self._last: tuple[float, int] | None = None
        self.busy: float | None = None
        if self.card is None:
            return
        uevent = _read(self.card / "device" / "uevent") or ""
        pci = next((line.split("=", 1)[1] for line in uevent.splitlines() if line.startswith("PCI_ID=")), "")
        device_id = pci.split(":")[-1].lower() if pci else ""
        self.name = KNOWN.get(device_id, f"Intel graphics ({device_id or 'i915'})")
        for candidate in (self.card / "gt" / "gt0" / "rc6_residency_ms", self.card / "power" / "rc6_residency_ms"):
            if _read_int(candidate) is not None:
                self.rc6_path = candidate
                break

    @staticmethod
    def _find_card() -> Path | None:
        for root in (Path("/sys/class/drm"), HOSTFS / "sys/class/drm"):
            if not root.is_dir():
                continue
            for card in sorted(root.glob("card[0-9]")) + sorted(root.glob("card[0-9][0-9]")):
                driver = card / "device" / "driver"
                try:
                    name = driver.resolve().name
                except OSError:
                    continue
                if name in ("i915", "xe"):
                    return card
        return None

    @property
    def available(self) -> bool:
        return self.card is not None

    def sample(self) -> None:
        """Call periodically; updates self.busy from the RC6 counter delta."""
        if self.rc6_path is None:
            return
        rc6 = _read_int(self.rc6_path)
        now = time.monotonic()
        if rc6 is None:
            return
        if self._last is not None:
            dt_ms = (now - self._last[0]) * 1000.0
            d_rc6 = rc6 - self._last[1]
            if dt_ms > 0 and d_rc6 >= 0:
                self.busy = max(0.0, min(100.0, 100.0 * (1.0 - d_rc6 / dt_ms)))
        self._last = (now, rc6)

    def snapshot(self) -> dict:
        if self.card is None:
            return {"available": False, "name": self.name}
        act = _read_int(self.card / "gt_act_freq_mhz")
        cur = _read_int(self.card / "gt_cur_freq_mhz")
        max_f = _read_int(self.card / "gt_RP0_freq_mhz") or _read_int(self.card / "gt_max_freq_mhz")
        min_f = _read_int(self.card / "gt_RPn_freq_mhz") or _read_int(self.card / "gt_min_freq_mhz")
        return {
            "available": True,
            "name": self.name,
            "busy_percent": None if self.busy is None else round(self.busy, 1),
            "freq_mhz": act if act is not None else cur,
            "max_freq_mhz": max_f,
            "min_freq_mhz": min_f,
            "method": "rc6" if self.rc6_path else "frequency only",
        }
