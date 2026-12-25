import type { ReactNode } from "react"
import { ArrowDown, ArrowUp, Cpu, HardDrive, MemoryStick, Network, CircuitBoard } from "lucide-react"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { HistoryArea } from "@/components/charts"
import type { Info, System } from "@/lib/api"
import { bits, bitsCompact, bitsStr, bytesStr, levelClass } from "@/lib/format"
import { cn } from "@/lib/utils"

const pct = (v: number) => `${v.toFixed(0)}%`

function Metric({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="tabular mt-0.5 truncate text-sm font-medium">{value}</div>
      {sub && <div className="text-muted-foreground truncate text-xs">{sub}</div>}
    </div>
  )
}

function Head({ icon: Icon, title, desc, big, unit }: { icon: typeof Cpu; title: string; desc?: string; big: ReactNode; unit?: string }) {
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base"><Icon className="text-muted-foreground size-4" />{title}</CardTitle>
      {desc && <CardDescription className="truncate">{desc}</CardDescription>}
      <CardAction className="tabular text-2xl font-semibold tracking-tight">
        {big}{unit && <span className="text-muted-foreground ml-0.5 text-sm font-medium">{unit}</span>}
      </CardAction>
    </CardHeader>
  )
}

export function CpuCard({ sys, info }: { sys: System; info: Info | null }) {
  const c = sys.cpu
  return (
    <Card>
      <Head icon={Cpu} title="Processor" desc={info ? `${info.cpu_model} · ${info.cores} cores / ${info.threads} threads` : undefined}
        big={c.percent.toFixed(1)} unit="%" />
      <CardContent className="space-y-4">
        <HistoryArea data={sys.history} max={100} yFormat={pct}
          series={[{ key: "cpu", label: "CPU", color: "var(--chart-1)", format: (v) => `${v.toFixed(1)}%` }]} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(2.5rem,1fr))] gap-1.5">
          {c.per_core.map((v, i) => (
            <Tooltip key={i}>
              <TooltipTrigger asChild>
                <div className="bg-muted relative h-10 overflow-hidden rounded-md">
                  <div className={cn("bg-chart-1/80 absolute inset-x-0 bottom-0 transition-all duration-700", levelClass(v, 80, 95))} style={{ height: `${v}%` }} />
                  <span className="tabular absolute inset-x-0 top-1 text-center text-[10px] font-medium">{v.toFixed(0)}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent>Thread {i}: {v.toFixed(1)}%</TooltipContent>
            </Tooltip>
          ))}
        </div>
        <Separator />
        <div className="grid grid-cols-3 gap-4">
          <Metric label="Load (1/5/15 min)" value={c.load.map((l) => l.toFixed(2)).join("  ")} />
          <Metric label="Frequency" value={c.freq_mhz ? `${(c.freq_mhz / 1000).toFixed(2)} GHz` : "–"} sub={c.max_freq_mhz ? `max ${(c.max_freq_mhz / 1000).toFixed(1)} GHz` : undefined} />
          <Metric label="Temperature" value={c.temp_c != null ? `${c.temp_c.toFixed(0)} °C` : "–"}
            sub={sys.temperatures.find((t) => t.chip === "coretemp")?.high ? `high ${sys.temperatures.find((t) => t.chip === "coretemp")?.high} °C` : undefined} />
        </div>
      </CardContent>
    </Card>
  )
}

export function MemoryCard({ sys }: { sys: System }) {
  const m = sys.memory
  const used = (m.used / m.total) * 100
  const cache = Math.min(100 - used, (m.cached / m.total) * 100)
  return (
    <Card>
      <Head icon={MemoryStick} title="Memory" desc={`${bytesStr(m.total)} installed`} big={m.percent.toFixed(0)} unit="%" />
      <CardContent className="space-y-4">
        <HistoryArea data={sys.history} max={100} yFormat={pct}
          series={[{ key: "mem", label: "Memory", color: "var(--chart-2)", format: (v) => `${v.toFixed(1)}%` }]} />
        <div className="bg-muted flex h-2.5 overflow-hidden rounded-full">
          <div className="bg-chart-2 transition-all duration-700" style={{ width: `${used}%` }} />
          <div className="bg-chart-2/35 transition-all duration-700" style={{ width: `${cache}%` }} />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Metric label={<span className="flex items-center gap-1.5"><span className="bg-chart-2 size-2 rounded-sm" />In use</span>} value={bytesStr(m.used)} />
          <Metric label={<span className="flex items-center gap-1.5"><span className="bg-chart-2/35 size-2 rounded-sm" />Cache</span>} value={bytesStr(m.cached)} sub="freed on demand" />
          <Metric label="Available" value={bytesStr(m.available)} />
        </div>
        <Separator />
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs"><span className="text-muted-foreground">Swap</span>
            <span className="tabular">{m.swap_total ? `${bytesStr(m.swap_used)} / ${bytesStr(m.swap_total)}` : "none"}</span></div>
          <Progress value={m.swap_percent} indicatorClassName={cn("bg-chart-3", levelClass(m.swap_percent, 50, 80))} />
        </div>
      </CardContent>
    </Card>
  )
}

export function GpuCard({ sys }: { sys: System }) {
  const g = sys.gpu
  const freqPct = g.freq_mhz && g.max_freq_mhz ? (g.freq_mhz / g.max_freq_mhz) * 100 : 0
  return (
    <Card>
      <Head icon={CircuitBoard} title="Graphics" desc={g.name}
        big={g.available && g.busy_percent != null ? g.busy_percent.toFixed(0) : "–"} unit={g.available ? "%" : undefined} />
      <CardContent className="space-y-4">
        {g.available ? (
          <>
            <HistoryArea data={sys.history} max={100} yFormat={pct}
              series={[{ key: "gpu", label: "GPU busy", color: "var(--chart-4)", format: (v) => `${v.toFixed(0)}%` }]} />
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs"><span className="text-muted-foreground">Clock</span>
                <span className="tabular">{g.freq_mhz ?? "–"} MHz <span className="text-muted-foreground">/ {g.max_freq_mhz ?? "–"} MHz</span></span></div>
              <Progress value={freqPct} indicatorClassName="bg-chart-4" />
            </div>
            <Separator />
            <p className="text-muted-foreground text-xs leading-relaxed">
              Busy = share of time the GPU is out of its RC6 sleep state. It rises when Jellyfin or Immich transcode
              with Quick Sync, and during Immich thumbnail jobs.
            </p>
          </>
        ) : (
          <p className="text-muted-foreground py-10 text-center text-sm">No Intel GPU visible to the dashboard container.</p>
        )}
      </CardContent>
    </Card>
  )
}

export function NetworkCard({ sys }: { sys: System }) {
  const n = sys.network
  const down = bits(n.rx_bps)
  return (
    <Card>
      <Head icon={Network} title="Network" desc={`${n.interface ?? "no interface"}${n.addresses.length ? ` · ${n.addresses.join(", ")}` : ""}`}
        big={down.value} unit={down.unit} />
      <CardContent className="space-y-4">
        <HistoryArea data={sys.history} yFormat={bitsCompact}
          series={[
            { key: "rx", label: "Download", color: "var(--chart-1)", format: bitsStr },
            { key: "tx", label: "Upload", color: "var(--chart-2)", format: bitsStr },
          ]} />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Metric label={<span className="flex items-center gap-1"><ArrowDown className="text-chart-1 size-3" />Receiving</span>} value={bitsStr(n.rx_bps)} />
          <Metric label={<span className="flex items-center gap-1"><ArrowUp className="text-chart-2 size-3" />Sending</span>} value={bitsStr(n.tx_bps)} />
          <Metric label="Since boot" value={`↓ ${bytesStr(n.total_rx)}`} sub={`↑ ${bytesStr(n.total_tx)}`} />
          <Metric label="Tailscale" value={n.tailscale ? `↓ ${bitsStr(n.ts_rx_bps)}` : "not running"} sub={n.tailscale ? `↑ ${bitsStr(n.ts_tx_bps)}` : undefined} />
        </div>
      </CardContent>
    </Card>
  )
}

export function StorageCard({ sys }: { sys: System }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><HardDrive className="text-muted-foreground size-4" />Storage</CardTitle>
        <CardDescription>{sys.disks.length} disks</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        {sys.disks.map((d) => (
          <div key={d.mount} className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <span className="font-medium">{d.label}</span>
                <span className="text-muted-foreground ml-2 truncate font-mono text-xs">{d.mount}{d.fstype ? ` · ${d.fstype}` : ""}</span>
              </div>
              <span className="tabular shrink-0 text-sm font-medium">{d.error ? <span className="text-destructive">{d.error}</span> : `${d.percent?.toFixed(0)}%`}</span>
            </div>
            <Progress value={d.percent ?? 0} className="h-2"
              indicatorClassName={cn("bg-chart-3", (d.percent ?? 0) < 75 && "bg-chart-1", levelClass(d.percent, 75, 90))} />
            <div className="text-muted-foreground tabular text-xs">
              {d.total ? `${bytesStr(d.used)} used · ${bytesStr(d.free)} free of ${bytesStr(d.total)}` : "—"}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
