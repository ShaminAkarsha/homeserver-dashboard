import { useEffect } from "react"
import { ArrowUpRight, Camera, Clapperboard, Fish, Folder, Globe, Radar, Server, type LucideIcon } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Service, Services as ServicesData } from "@/lib/api"
import { cn } from "@/lib/utils"

export const ICONS: Record<string, LucideIcon> = { camera: Camera, clapperboard: Clapperboard, folder: Folder, radar: Radar, fish: Fish, globe: Globe, server: Server }

export const serviceUrl = (s: Service) => `${window.location.protocol}//${window.location.hostname}:${s.port}${s.path ?? "/"}`

export function ServicesGrid({ services, status }: { services: Service[]; status: ServicesData | null }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.tagName === "INPUT") return
      const n = Number.parseInt(e.key, 10)
      if (n >= 1 && n <= services.length) window.open(serviceUrl(services[n - 1]), "_blank", "noopener")
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [services])

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
      {services.map((s, i) => {
        const r = status?.results[s.id]
        const Icon = ICONS[s.icon ?? ""] ?? Server
        const state = r == null ? "checking" : r.up ? "online" : "offline"
        return (
          <a key={s.id} href={serviceUrl(s)} target="_blank" rel="noopener"
            className="group bg-card hover:border-foreground/20 focus-visible:ring-ring/50 relative flex gap-4 rounded-xl border p-4 shadow-sm outline-none transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-[3px]">
            <div className="grid size-11 shrink-0 place-items-center rounded-lg text-white shadow-sm" style={{ background: s.color ?? "#525252" }}>
              <Icon className="size-5" strokeWidth={1.9} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-semibold">{s.name}</span>
                <ArrowUpRight className="text-muted-foreground size-4 opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
              <p className="text-muted-foreground line-clamp-2 text-sm leading-snug">{s.description}</p>
              <div className="mt-2.5 flex items-center gap-2 text-xs">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <span className={cn("size-2 rounded-full",
                        state === "online" && "bg-success shadow-[0_0_0_3px] shadow-success/20",
                        state === "offline" && "bg-destructive", state === "checking" && "bg-muted-foreground/40 animate-pulse")} />
                      {state === "online" && r?.latency_ms != null ? `${r.latency_ms.toFixed(0)} ms` : state}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {r == null ? "Not checked yet" : r.up ? `Answered HTTP ${r.status} in ${r.latency_ms} ms` : `No answer on port ${s.port} (${r.error ?? "down"})`}
                  </TooltipContent>
                </Tooltip>
                <span className="text-muted-foreground rounded border px-1.5 font-mono text-[11px]">:{s.port}</span>
                <kbd className="text-muted-foreground ml-auto rounded border px-1.5 font-mono text-[10px]">{i + 1}</kbd>
              </div>
            </div>
          </a>
        )
      })}
    </div>
  )
}
