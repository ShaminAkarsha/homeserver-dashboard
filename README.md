# homeserver-dashboard

A single page for the home server: links to every service with live up/down status, real-time CPU, memory, Intel GPU, temperature, disk and network figures, and an internet speed test with history.

![Dashboard](docs/screenshot.png)

Built with **FastAPI + psutil** (API) and **React + Vite + Tailwind CSS + shadcn/ui + Recharts** (UI), shipped as one Docker container.

| Section | What it shows | Refresh |
|---|---|---|
| Services | Immich, Jellyfin, FileBrowser, Wi-Fi Motion, Fish Feeder: link, up/down, response time. Number keys open them. | 15 s |
| Server overview | CPU %, memory in use, GPU %, storage %, uptime, battery (or CPU temperature when there is no battery) | 2 s |
| Processor | 6-minute chart, per-thread load, load average, clock, package temperature | 2 s |
| Memory | 6-minute chart, in use / cache / available, swap | 2 s |
| Graphics | Intel iGPU activity (RC6-based) and clock | 2 s |
| Network | Live receive/send rate on the default interface, totals since boot, Tailscale traffic | 2 s |
| Storage | Every physical disk, or the ones you list, with usage; flags a disk that is not mounted | 2 s |
| Internet speed | Ping, jitter, download, upload against Cloudflare; history chart and table | on demand |

Links are built from the address you opened the page with, so the same page works at home (`http://192.168.1.8`) and over Tailscale (`http://100.79.140.104` or `http://homeserver`).

## Install on the server

Requirements: Docker with the Compose plugin (already installed for Immich and Jellyfin).

```bash
sudo git clone https://github.com/<your-user>/homeserver-dashboard.git /opt/homeserver-dashboard
sudo chown -R akarsha: /opt/homeserver-dashboard
cd /opt/homeserver-dashboard

cp config/config.example.json config/config.json   # edit if needed (see Configuration)

# Port 80 must be free. If the old nginx dashboard is running, stop it first:
#   cd /opt/dashboard && sudo docker compose down

sudo docker compose up -d --build
sudo docker compose logs -f        # Ctrl+C when "Uvicorn running on http://0.0.0.0:80" appears
```

Open `http://192.168.1.8` (home) or `http://100.79.140.104` (Tailscale).

### Update

```bash
cd /opt/homeserver-dashboard
git pull
sudo docker compose up -d --build
```

Speed-test history lives in `data/` and survives updates.

## Configuration

`config/config.json` is merged over the built-in defaults, so you only need the keys you change. Restart after editing: `sudo docker compose restart`.

| Key | Meaning |
|---|---|
| `title` | Heading of the page |
| `services[]` | `id`, `name`, `description`, `port`, `path`, `icon` (`camera`, `clapperboard`, `folder`, `radar`, `fish`, `globe`, `server`), `color` |
| `links[]` | Shortcut buttons: `label` + `href`, or `label` + `copy` (copies text, e.g. the SSH command) |
| `disks` | Empty = detect physical disks automatically and name them by filesystem label (`akadisk`, `piclib`). Or list them: `[{"path": "/mnt/data", "label": "akadisk"}]` |
| `disk_labels` | Rename auto-detected disks by mount point: `{"/": "System SSD"}` |
| `network_interface` | `auto` (interface with the default route) or a name such as `enp2s0` |
| `speedtest.interval_hours` | `0` = only when you press the button; e.g. `6` = also test every 6 hours |
| `speedtest.download_seconds` / `upload_seconds` / `streams` | Test length and parallel connections |
| `speedtest.min_gap_seconds` | Minimum time between manual tests (protects your data quota) |

Find your mount points with `findmnt -t ext4,ntfs,ntfs3,exfat,vfat -o TARGET,SOURCE,LABEL`. When you list disks explicitly, a path that is not mounted shows **not mounted** in red instead of silently reporting the system disk.

## How the measurements work

- **Host view from a container.** The container uses the host network and reads the host root read-only at `/hostfs`. `/proc` and `/sys` are kernel-wide, so CPU, memory, load, temperatures and network counters are the host's. Disk usage is read through `/hostfs`.
- **GPU activity** = share of wall time the GPU is *not* in its RC6 sleep state, from `/sys/class/drm/card*/gt/gt0/rc6_residency_ms`. This needs no root or perf access. It approximates `intel_gpu_top`'s busy figure and rises during Quick Sync transcodes and Immich jobs.
- **Speed test** uses Cloudflare's speed-test endpoints (`speed.cloudflare.com`, nearest location, Colombo for Sri Lanka):
  - **Ping:** 15 requests on a warm connection; the median round trip, minus the server's own processing time.
  - **Jitter:** the mean difference between consecutive round trips.
  - **Download and upload:** 4 parallel streams for 8 s and 6 s. The first 1.5 s is excluded so TCP ramp-up does not lower the result.
  - **Data use:** a test uses roughly (download Mbit/s ÷ 8 × 8 s) + (upload Mbit/s ÷ 8 × 6 s) MB. That is about 100 MB at 90/40 Mbit/s, and it counts towards your package quota.

## Security

- Not exposed to the internet: reachable on the LAN and through Tailscale only. There is no login. Anyone who can open the page can see system figures and start a speed test (rate-limited by `min_gap_seconds`).
- The container runs as uid 1000 with all Linux capabilities dropped except `NET_BIND_SERVICE` (for port 80), and a read-only root filesystem. The host root is mounted read-only.
- Using another port: set `PORT` in `docker-compose.yml` (e.g. `8000`) and open `http://192.168.1.8:8000`.

## Development

```bash
# API (port 8077), using this machine as the "host"
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
HOSTFS=/ DATA_DIR=../data CONFIG_FILE=../config/config.json .venv/bin/uvicorn app.main:app --reload --port 8077

# UI with hot reload (proxies /api to :8077)
cd frontend
npm install
npm run dev        # http://localhost:5173
```

API reference: `http://<server>/api/docs`.

```
backend/app/
  main.py        routes + static file serving
  system.py      CPU, memory, disks, temperatures, battery, network (psutil)
  gpu.py         Intel iGPU activity from sysfs
  services.py    service reachability checks
  speedtest.py   Cloudflare speed test + history
  config.py      config file and defaults
frontend/src/
  components/    header, overview, services, metrics, speedtest, shortcuts, charts
  components/ui/ shadcn/ui components (card, button, badge, progress, tooltip, ...)
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `address already in use` on start | Something else uses port 80 (the old nginx dashboard?). Stop it, or change `PORT`. |
| A service shows offline but works | The check calls `127.0.0.1:<port>`. A service bound only to another address will look offline; set its bind address to `0.0.0.0`. |
| GPU shows "No Intel GPU found" | Check `ls /sys/class/drm/card0/gt/gt0/rc6_residency_ms` on the host. |
| Disk missing | Auto-detection skips loop devices, `/boot` and snaps. List the disk under `disks` in the config. |
| Speed test fails | `sudo docker compose logs` shows the error; the server must reach `speed.cloudflare.com` over HTTPS. |
| Page loads remotely but not at home (or vice versa) | Tailscale ACL must allow port 80 to the server. |
