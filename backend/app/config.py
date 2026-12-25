"""Configuration: a JSON file merged over built-in defaults.

The file is optional. Every key is optional; missing keys fall back to DEFAULTS.
"""
from __future__ import annotations

import copy
import json
import logging
import os
from pathlib import Path
from typing import Any

log = logging.getLogger("dashboard.config")

HOSTFS = Path(os.environ.get("HOSTFS", "/hostfs"))
DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
CONFIG_FILE = Path(os.environ.get("CONFIG_FILE", "/config/config.json"))
STATIC_DIR = Path(os.environ.get("STATIC_DIR", Path(__file__).resolve().parent.parent / "static"))
MOCK = os.environ.get("DASHBOARD_MOCK", "") == "1"

DEFAULTS: dict[str, Any] = {
    "title": "homeserver",
    "services": [
        {"id": "immich", "name": "Immich", "description": "Photo and video backup",
         "port": 2283, "path": "/", "icon": "camera", "color": "#4250af"},
        {"id": "jellyfin", "name": "Jellyfin", "description": "Movies on Mac, phone and TV",
         "port": 8096, "path": "/", "icon": "clapperboard", "color": "#7a4bc9"},
        {"id": "filebrowser", "name": "FileBrowser", "description": "Shared files, 10 GB, auto-clean",
         "port": 8080, "path": "/", "icon": "folder", "color": "#c07a1b"},
        {"id": "wifi-motion", "name": "Wi-Fi Motion", "description": "Movement sensor and alarm",
         "port": 8090, "path": "/", "icon": "radar", "color": "#2f6f4f"},
        {"id": "fish-feeder", "name": "Fish Feeder", "description": "Aquarium feeder, schedule and log",
         "port": 8085, "path": "/", "icon": "fish", "color": "#0e7f86"},
    ],
    "links": [
        {"label": "Router admin", "href": "http://192.168.1.1", "icon": "router"},
        {"label": "Tailscale admin", "href": "https://login.tailscale.com/admin/machines", "icon": "shield"},
        {"label": "SSH", "copy": "ssh akarsha@100.79.140.104", "icon": "terminal"},
    ],
    # Empty list = detect physical disks automatically. Otherwise list host paths with labels.
    "disks": [],
    # Optional labels for auto-detected disks, keyed by host mount point.
    "disk_labels": {"/": "System SSD"},
    # Network interface to chart; "auto" = the interface holding the default route.
    "network_interface": "auto",
    "speedtest": {
        "interval_hours": 0,         # 0 = only when you press the button
        "download_seconds": 8,
        "upload_seconds": 6,
        "streams": 4,
        "min_gap_seconds": 60,       # refuse a new test this soon after the last one
        "keep_results": 200,
    },
}


def _merge(base: dict, override: dict) -> dict:
    out = copy.deepcopy(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = _merge(out[key], value)
        else:
            out[key] = value
    return out


def load() -> dict[str, Any]:
    cfg = copy.deepcopy(DEFAULTS)
    if CONFIG_FILE.is_file():
        try:
            cfg = _merge(cfg, json.loads(CONFIG_FILE.read_text()))
            log.info("Loaded %s", CONFIG_FILE)
        except (OSError, json.JSONDecodeError) as exc:
            log.error("Ignoring %s: %s", CONFIG_FILE, exc)
    else:
        log.info("No config file at %s; using defaults", CONFIG_FILE)
    return cfg


CONFIG = load()
