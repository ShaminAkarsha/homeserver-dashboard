import { useState } from "react"
import { ArrowDown, ArrowUp, Gauge, LoaderCircle, Play, Timer } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SpeedHistory } from "@/components/charts"
import { startSpeedTest, type SpeedState } from "@/lib/api"
import { ago, mbps } from "@/lib/format"
import { cn } from "@/lib/utils"

const PHASES = [
  { key: "latency", label: "Ping", icon: Timer, unit: "ms", field: "ping_ms" as const, color: "var(--chart-3)" },
  { key: "download", label: "Download", icon: ArrowDown, unit: "Mbit/s", field: "download_mbps" as const, color: "var(--chart-1)" },
  { key: "upload", label: "Upload", icon: ArrowUp, unit: "Mbit/s", field: "upload_mbps" as const, color: "var(--chart-2)" },
]
const ORDER = ["starting", "latency", "download", "upload", "done"]

function Ring({ progress, color, children }: { progress: number; color: string; children: React.ReactNode }) {
  const r = 70
  const c = 2 * Math.PI * r
  const arc = 0.75 // 270° gauge
  return (
    <div className="relative mx-auto aspect-square w-52">
      <svg viewBox="0 0 160 160" className="size-full rotate-[135deg]">
        <circle cx="80" cy="80" r={r} fill="none" stroke="var(--muted)" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${c * arc} ${c}`} />
        <circle cx="80" cy="80" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${c * arc * Math.max(0, Math.min(1, progress))} ${c}`} className="transition-all duration-300" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

export function SpeedTestCard({ data, refresh }: { data: SpeedState | null; refresh: () => void }) {
  const [starting, setStarting] = useState(false)
  const st = data?.state
  const running = !!st?.running
  const last = data?.history.at(-1)
  const shown = running || st?.phase === "error" ? st?.partial ?? {} : last ?? {}
  const phase = PHASES.find((p) => p.key === st?.phase)
  const ringColor = phase?.color ?? "var(--chart-1)"

  const onStart = async () => {
    setStarting(true)
    try {
      const r = await startSpeedTest()
      if (!r.ok) toast.error(r.message)
      refresh()
    } catch {
      toast.error("Could not reach the dashboard API")
    } finally {
      setStarting(false)
    }
  }

  let centerValue = mbps(last?.download_mbps)
  let centerUnit = "Mbit/s"
  let centerLabel = last ? "last download" : "no tests yet"
  if (running) {
    if (st?.phase === "latency" || st?.phase === "starting") {
      centerValue = st.partial.ping_ms != null ? st.partial.ping_ms.toFixed(0) : "…"
      centerUnit = "ms"; centerLabel = "measuring ping"
    } else {
      centerValue = mbps(st?.live_mbps); centerLabel = st?.phase === "download" ? "downloading" : "uploading"
    }
  }
  const history = (data?.history ?? []).map((r) => ({ t: r.timestamp, download: r.download_mbps, upload: r.upload_mbps }))
  const est = data ? Math.round((last?.download_mbps ?? 50) / 8 * data.settings.download_seconds + (last?.upload_mbps ?? 20) / 8 * data.settings.upload_seconds) : null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Gauge className="text-muted-foreground size-4" />Internet speed</CardTitle>
        <CardDescription>
          Measured from the server to {last?.server ?? "Cloudflare"}{last?.isp ? ` via ${last.isp}` : ""}
        </CardDescription>
        <CardAction>
          <Button onClick={onStart} disabled={running || starting}>
            {running || starting ? <LoaderCircle className="animate-spin" /> : <Play />}
            {running ? "Testing…" : "Run test"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Ring progress={running ? (st?.progress ?? 0) : last ? 1 : 0} color={ringColor}>
            <span className="tabular text-4xl font-semibold tracking-tight">{centerValue}</span>
            <span className="text-muted-foreground text-sm">{centerUnit}</span>
            <span className="text-muted-foreground mt-2 text-xs uppercase tracking-wider">{centerLabel}</span>
          </Ring>
          <div className="grid grid-cols-3 gap-2">
            {PHASES.map((p) => {
              const v = shown[p.field]
              const idx = ORDER.indexOf(st?.phase ?? "done")
              const active = running && st?.phase === p.key
              const pending = running && ORDER.indexOf(p.key) > idx
              return (
                <div key={p.key} className={cn("rounded-lg border p-3 transition-colors", active && "border-foreground/25 bg-accent/50")}>
                  <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    <p.icon className="size-3.5" style={{ color: p.color }} />{p.label}
                  </div>
                  <div className={cn("tabular mt-1 text-lg font-semibold", pending && "text-muted-foreground/50")}>
                    {pending || v == null ? "–" : p.field === "ping_ms" ? (v as number).toFixed(0) : mbps(v as number)}
                    <span className="text-muted-foreground ml-1 text-xs font-normal">{p.unit}</span>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {st?.phase === "error" ? <span className="text-destructive">Failed: {st.error}</span> : last ? (
              <>
                <span>{ago(last.timestamp)}</span>
                <span>jitter {last.jitter_ms.toFixed(1)} ms</span>
                <span>used {last.data_mb.toFixed(0)} MB</span>
              </>
            ) : <span>Each test downloads and uploads for about {data ? data.settings.download_seconds + data.settings.upload_seconds : 14} s.</span>}
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">History</span>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5"><span className="bg-chart-1 size-2 rounded-sm" />Download</span>
              <span className="flex items-center gap-1.5"><span className="bg-chart-2 size-2 rounded-sm" />Upload</span>
            </div>
          </div>
          {history.length > 1 ? <SpeedHistory data={history} /> : (
            <div className="text-muted-foreground grid h-[180px] place-items-center rounded-lg border border-dashed text-sm">
              Run two or more tests to see a trend
            </div>
          )}
          <div className="overflow-hidden rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground text-xs">
                <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left [&>th]:font-medium">
                  <th>When</th><th className="!text-right">Down</th><th className="!text-right">Up</th><th className="!text-right">Ping</th><th className="hidden sm:table-cell">Server</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {(data?.history ?? []).slice(-5).reverse().map((r) => (
                  <tr key={r.id} className="border-t [&>td]:px-3 [&>td]:py-2">
                    <td className="text-muted-foreground whitespace-nowrap">
                      {new Date(r.timestamp * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      {r.trigger === "scheduled" && <Badge variant="secondary" className="ml-2">auto</Badge>}
                    </td>
                    <td className="text-right font-medium">{mbps(r.download_mbps)}</td>
                    <td className="text-right font-medium">{mbps(r.upload_mbps)}</td>
                    <td className="text-right">{r.ping_ms.toFixed(0)} ms</td>
                    <td className="text-muted-foreground hidden truncate sm:table-cell">{r.server?.replace("Cloudflare ", "") ?? "–"}</td>
                  </tr>
                ))}
                {!data?.history.length && (
                  <tr><td colSpan={5} className="text-muted-foreground px-3 py-6 text-center">No results yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {est != null && (
            <p className="text-muted-foreground text-xs">
              A test uses roughly {est} MB of data at your recent speeds. It counts towards your internet package quota.
              {data && data.settings.interval_hours > 0 && ` Automatic test every ${data.settings.interval_hours} h.`}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
