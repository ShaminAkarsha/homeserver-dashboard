import { useId } from "react"
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

/** Small SVG sparkline for headline stats. Values are 0..max. */
export function Sparkline({ values, max = 100, color = "var(--chart-1)", height = 28 }:
  { values: (number | null)[]; max?: number; color?: string; height?: number }) {
  const id = useId()
  const pts = values.map((v) => (v == null ? 0 : v))
  if (pts.length < 2) return <div style={{ height }} />
  const w = 100
  const top = Math.max(max, ...pts) || 1
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * w, height - 2 - (v / top) * (height - 4)])
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ")
  const [lx, ly] = xy[xy.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full overflow-visible" style={{ height }}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.35} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r={2.4} fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export type Series = { key: string; label: string; color: string; format?: (v: number) => string }

const timeFmt = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

function ChartTooltip({ active, payload, label, series, labelFormat }: {
  active?: boolean; payload?: { dataKey: string; value: number; color: string }[]; label?: number
  series: Series[]; labelFormat: (t: number) => string
}) {
  if (!active || !payload?.length || label == null) return null
  return (
    <div className="bg-popover text-popover-foreground rounded-lg border px-3 py-2 text-xs shadow-md">
      <div className="text-muted-foreground mb-1">{labelFormat(label)}</div>
      {payload.map((p) => {
        const s = series.find((x) => x.key === p.dataKey)
        return (
          <div key={p.dataKey} className="flex items-center gap-2">
            <span className="size-2 rounded-[2px]" style={{ background: s?.color }} />
            <span className="text-muted-foreground">{s?.label}</span>
            <span className="tabular ml-auto pl-3 font-medium">{s?.format ? s.format(p.value) : p.value}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Time-series area chart for the 6-minute live history. */
export function HistoryArea({ data, series, max, height = 140, yFormat }: {
  data: Record<string, number | null>[]; series: Series[]; max?: number; height?: number; yFormat?: (v: number) => string
}) {
  const id = useId().replace(/:/g, "")
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.3} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="t" tickFormatter={timeFmt} tickLine={false} axisLine={false} minTickGap={48}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <YAxis domain={[0, max ?? "auto"]} width={44} tickLine={false} axisLine={false} tickCount={3}
            tickFormatter={yFormat} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <Tooltip cursor={{ stroke: "var(--border)" }} isAnimationActive={false}
            content={(p) => <ChartTooltip {...(p as object)} series={series} labelFormat={timeFmt} />} />
          {series.map((s) => (
            <Area key={s.key} dataKey={s.key} type="monotone" stroke={s.color} strokeWidth={1.6}
              fill={`url(#${id}-${s.key})`} isAnimationActive={false} connectNulls />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Speed-test history (one point per test). */
export function SpeedHistory({ data, height = 180 }: { data: { t: number; download: number; upload: number }[]; height?: number }) {
  const dateFmt = (t: number) => new Date(t * 1000).toLocaleDateString([], { day: "numeric", month: "short" })
  const full = (t: number) => new Date(t * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  const series: Series[] = [
    { key: "download", label: "Download", color: "var(--chart-1)", format: (v) => `${v.toFixed(1)} Mbit/s` },
    { key: "upload", label: "Upload", color: "var(--chart-2)", format: (v) => `${v.toFixed(1)} Mbit/s` },
  ]
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="t" tickFormatter={dateFmt} tickLine={false} axisLine={false} minTickGap={40}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <YAxis width={44} tickLine={false} axisLine={false} tickCount={4} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <Tooltip cursor={{ stroke: "var(--border)" }} isAnimationActive={false}
            content={(p) => <ChartTooltip {...(p as object)} series={series} labelFormat={full} />} />
          {series.map((s) => (
            <Line key={s.key} dataKey={s.key} type="monotone" stroke={s.color} strokeWidth={2}
              dot={{ r: 2.5, fill: s.color, strokeWidth: 0 }} activeDot={{ r: 4 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
