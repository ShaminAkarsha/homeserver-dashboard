import { useEffect, useState } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useTheme, type Theme } from "@/hooks/useTheme"
import type { Info } from "@/lib/api"

function viaLabel(host: string) {
  if (host.startsWith("100.") || host.endsWith(".ts.net") || !host.includes(".")) return "Tailscale"
  if (host.startsWith("192.168.") || host.startsWith("10.") || host.endsWith(".local")) return "Home network"
  return host === "localhost" || host === "127.0.0.1" ? "This server" : "Remote"
}

export function Header({ info, online, total, connected }: { info: Info | null; online: number; total: number; connected: boolean }) {
  const { theme, setTheme } = useTheme()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 10_000); return () => clearInterval(t) }, [])
  const host = window.location.hostname
  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor
  const options: { value: Theme; label: string; icon: typeof Sun }[] = [
    { value: "light", label: "Light", icon: Sun }, { value: "dark", label: "Dark", icon: Moon }, { value: "system", label: "System", icon: Monitor },
  ]
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{info?.title ?? "homeserver"}</h1>
          {total > 0 && (
            <Badge variant={online === total ? "success" : "warning"} className="gap-1.5">
              <span className={`size-1.5 rounded-full ${online === total ? "bg-success" : "bg-warning"}`} />
              {online === total ? "All services up" : `${online}/${total} up`}
            </Badge>
          )}
          {!connected && <Badge variant="destructive">API unreachable</Badge>}
        </div>
        <p className="text-muted-foreground mt-1.5 truncate text-sm">
          {info ? `${info.os} · kernel ${info.kernel} · ` : ""}
          <span className="text-foreground/80">{host}</span> · {viaLabel(host)}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <div className="text-right">
          <div className="tabular text-xl font-semibold leading-none">
            {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
          <div className="text-muted-foreground mt-1 text-xs">
            {now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Theme"><ThemeIcon /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {options.map((o) => (
              <DropdownMenuItem key={o.value} onSelect={() => setTheme(o.value)}>
                <o.icon /> {o.label}{theme === o.value && <span className="text-muted-foreground ml-auto pl-4 text-xs">✓</span>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
