export type Service = { id: string; name: string; description: string; port: number; path?: string; icon?: string; color?: string }
export type Link = { label: string; href?: string; copy?: string; icon?: string }
export type Info = {
  title: string; services: Service[]; links: Link[]; hostname: string; os: string; kernel: string
  cpu_model: string; cores: number; threads: number; gpu_name: string
}
export type HistoryPoint = { t: number; cpu: number; mem: number; gpu: number | null; rx: number; tx: number; temp: number | null }
export type Disk = { label: string; mount: string; device?: string; fstype?: string; total?: number; used?: number; free?: number; percent?: number; error?: string }
export type System = {
  time: number; uptime_seconds: number
  cpu: { percent: number; per_core: number[]; freq_mhz: number | null; max_freq_mhz: number | null; load: number[]; temp_c: number | null }
  memory: { total: number; used: number; available: number; cached: number; percent: number; swap_total: number; swap_used: number; swap_percent: number }
  gpu: { available: boolean; name: string; busy_percent?: number | null; freq_mhz?: number | null; max_freq_mhz?: number | null; min_freq_mhz?: number | null; method?: string }
  temperatures: { chip: string; label: string; current: number; high: number | null; critical: number | null }[]
  disks: Disk[]
  network: { interface: string | null; addresses: string[]; rx_bps: number; tx_bps: number; ts_rx_bps: number; ts_tx_bps: number; total_rx: number; total_tx: number; tailscale: boolean }
  battery: { percent: number; plugged: boolean; seconds_left: number | null } | null
  history: HistoryPoint[]
}
export type ServiceResult = { up: boolean; status: number | null; latency_ms: number | null; error?: string }
export type Services = { checked_at: number | null; results: Record<string, ServiceResult> }
export type SpeedResult = {
  id: string; timestamp: number; download_mbps: number; upload_mbps: number; ping_ms: number; jitter_ms: number
  data_mb: number; server: string | null; isp: string | null; trigger: string
}
export type SpeedState = {
  state: { running: boolean; phase: "idle" | "starting" | "latency" | "download" | "upload" | "done" | "error"; progress: number
           live_mbps: number | null; partial: Partial<SpeedResult>; error: string | null; started_at: number | null }
  history: SpeedResult[]
  settings: { interval_hours: number; download_seconds: number; upload_seconds: number; streams: number; min_gap_seconds: number }
}

export async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: "no-store" })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
  return res.json() as Promise<T>
}

export async function startSpeedTest(): Promise<{ ok: boolean; message: string }> {
  const res = await fetch("/api/speedtest", { method: "POST" })
  return res.json()
}
