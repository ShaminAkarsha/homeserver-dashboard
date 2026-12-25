export function bytes(n: number | undefined | null, digits = 1): { value: string; unit: string } {
  if (n == null || !isFinite(n)) return { value: "–", unit: "" }
  const units = ["B", "KB", "MB", "GB", "TB"]
  let i = 0
  let v = n
  while (v >= 1000 && i < units.length - 1) { v /= 1024; i++ }
  return { value: v.toFixed(v >= 100 || i === 0 ? 0 : digits), unit: units[i] }
}
export const bytesStr = (n: number | undefined | null, d = 1) => { const b = bytes(n, d); return `${b.value} ${b.unit}` }

export function bits(bps: number | undefined | null): { value: string; unit: string } {
  if (bps == null || !isFinite(bps)) return { value: "–", unit: "" }
  const units = ["bit/s", "Kbit/s", "Mbit/s", "Gbit/s"]
  let i = 0
  let v = bps
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return { value: v.toFixed(v >= 100 || i === 0 ? 0 : 1), unit: units[i] }
}
export const bitsStr = (n: number | undefined | null) => { const b = bits(n); return `${b.value} ${b.unit}` }

export function duration(seconds: number): { d: number; h: number; m: number } {
  return { d: Math.floor(seconds / 86400), h: Math.floor((seconds % 86400) / 3600), m: Math.floor((seconds % 3600) / 60) }
}

export function ago(ts: number): string {
  const s = Math.max(0, Date.now() / 1000 - ts)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

export const mbps = (v: number | null | undefined) => (v == null ? "–" : v >= 100 ? v.toFixed(0) : v.toFixed(1))

export function levelClass(pct: number | null | undefined, warn = 75, crit = 90) {
  if (pct == null) return "bg-muted-foreground"
  if (pct >= crit) return "bg-chart-5"
  if (pct >= warn) return "bg-chart-3"
  return ""
}

/** Compact axis label for bit rates: 0, 850k, 12M, 1.2G */
export function bitsCompact(v: number): string {
  if (v >= 1e9) return `${+(v / 1e9).toFixed(1)}G`
  if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `${Math.round(v / 1e3)}k`
  return `${Math.round(v)}`
}
