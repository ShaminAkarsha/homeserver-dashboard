import type { ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Sparkline } from "@/components/charts"
import type { System } from "@/lib/api"
import { bytes, bytesStr, duration } from "@/lib/format"
import { cn } from "@/lib/utils"

function Stat({ value, unit, label, children, hint }: { value: ReactNode; unit?: string; label: string; children?: ReactNode; hint?: string }) {
  const body = (
    <div className="flex min-w-0 flex-col gap-3">
      <div>
        <div className="tabular flex items-baseline gap-0.5 text-3xl font-semibold tracking-tight">
          {value}{unit && <span className="text-muted-foreground text-base font-medium">{unit}</span>}
        </div>
        <div className="text-muted-foreground mt-1 text-sm">{label}</div>
      </div>
      <div className="flex h-7 items-end">{children}</div>
    </div>
  )
  if (!hint) return body
  return (
    <Tooltip>
      <TooltipTrigger asChild><div className="cursor-default">{body}</div></TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  )
}

function Bar({ pct, className }: { pct: number; className?: string }) {
  return (
    <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
      <div className={cn("h-full rounded-full transition-all duration-700", className)} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  )
}

export function Overview({ sys }: { sys: System | null }) {
  if (!sys) {
    return (
      <Card>
        <CardHeader><CardTitle>Server</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-2 gap-6 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </CardContent>
      </Card>
    )
  }
  const h = sys.history
  const mem = sys.memory
  const memUsed = bytes(mem.used)
  const usedPct = (mem.used / mem.total) * 100
  const cachePct = Math.min(100 - usedPct, (mem.cached / mem.total) * 100)
  const disks = sys.disks.filter((d) => d.total)
  const total = disks.reduce((a, d) => a + (d.total ?? 0), 0)
  const used = disks.reduce((a, d) => a + (d.used ?? 0), 0)
  const storagePct = total ? (used / total) * 100 : 0
  const up = duration(sys.uptime_seconds)
  const gpu = sys.gpu
  const bat = sys.battery
  const temp = sys.cpu.temp_c

  return (
    <Card>
      <CardHeader className="flex items-center justify-between">
        <CardTitle className="text-base">Server</CardTitle>
        {bat && temp != null && (
          <span className={cn("tabular text-sm", temp >= 85 ? "text-chart-5" : temp >= 70 ? "text-chart-3" : "text-muted-foreground")}>
            CPU {temp.toFixed(0)} °C
          </span>
        )}
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-x-8 gap-y-6 border-t pt-5 md:grid-cols-3 xl:grid-cols-6">
        <Stat value={sys.cpu.percent.toFixed(1)} unit="%" label="CPU"
          hint={`Load ${sys.cpu.load.join(" / ")} (1, 5, 15 min)`}>
          <Sparkline values={h.map((p) => p.cpu)} color="var(--chart-1)" />
        </Stat>
        <Stat value={memUsed.value} unit={memUsed.unit} label="Memory in use"
          hint={`${bytesStr(mem.used)} used · ${bytesStr(mem.cached)} cache · ${bytesStr(mem.total)} total`}>
          <div className="flex w-full gap-1">
            <div className="bg-chart-1 h-1.5 rounded-full transition-all duration-700" style={{ width: `${usedPct}%` }} />
            <div className="bg-chart-1/45 h-1.5 rounded-full transition-all duration-700" style={{ width: `${cachePct}%` }} />
            <div className="bg-muted h-1.5 flex-1 rounded-full" />
          </div>
        </Stat>
        <Stat value={gpu.available && gpu.busy_percent != null ? gpu.busy_percent.toFixed(0) : "–"} unit={gpu.available ? "%" : undefined}
          label="GPU" hint={gpu.available ? `${gpu.name} · ${gpu.freq_mhz ?? "–"} MHz` : gpu.name}>
          <Sparkline values={h.map((p) => p.gpu)} color="var(--chart-4)" />
        </Stat>
        <Stat value={storagePct.toFixed(0)} unit="%" label="Storage" hint={`${bytesStr(used)} of ${bytesStr(total)} across ${disks.length} disks`}>
          <Bar pct={storagePct} className={storagePct >= 90 ? "bg-chart-5" : "bg-chart-3"} />
        </Stat>
        <Stat value={<>{up.d}<span className="text-muted-foreground text-base font-medium">d</span>&nbsp;{up.h}</>} unit="h" label="Uptime"
          hint={`Since ${new Date((sys.time - sys.uptime_seconds) * 1000).toLocaleString()}`}>
          <div className="text-muted-foreground text-xs">Load {sys.cpu.load[0].toFixed(2)}</div>
        </Stat>
        {bat ? (
          <Stat value={bat.percent.toFixed(0)} unit="%" label={bat.plugged ? "UPS (battery)" : "On battery"}
            hint={bat.plugged ? "On mains power" : `On battery${bat.seconds_left ? `, about ${Math.round(bat.seconds_left / 60)} min left` : ""}`}>
            <Bar pct={bat.percent} className={bat.plugged ? "bg-chart-1" : "bg-chart-5"} />
          </Stat>
        ) : (
          <Stat value={temp != null ? temp.toFixed(0) : "–"} unit={temp != null ? "°C" : undefined} label="CPU temperature"
            hint={(() => { const hi = sys.temperatures.find((t) => t.chip === "coretemp")?.high; return hi ? `Throttles near ${hi} °C` : "Package temperature" })()}>
            <Bar pct={temp != null ? Math.min(100, (temp / 100) * 100) : 0}
              className={temp != null && temp >= 85 ? "bg-chart-5" : temp != null && temp >= 70 ? "bg-chart-3" : "bg-chart-2"} />
          </Stat>
        )}
      </CardContent>
    </Card>
  )
}
