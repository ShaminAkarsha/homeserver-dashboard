import { ArrowUpRight, Copy, Globe, Router, Shield, Terminal, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import type { Link } from "@/lib/api"

const ICONS: Record<string, LucideIcon> = { router: Router, shield: Shield, terminal: Terminal, globe: Globe }

export function Shortcuts({ links }: { links: Link[] }) {
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Copied to clipboard", { description: text })
    } catch {
      window.prompt("Copy this:", text)
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((l) => {
        const Icon = ICONS[l.icon ?? ""] ?? Globe
        const cls = "bg-card hover:bg-accent group inline-flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm shadow-xs transition-colors"
        return l.copy ? (
          <button key={l.label} onClick={() => copy(l.copy!)} className={cls}>
            <Icon className="text-muted-foreground size-4" />
            <span>{l.label}</span>
            <code className="text-muted-foreground font-mono text-xs">{l.copy}</code>
            <Copy className="text-muted-foreground size-3.5" />
          </button>
        ) : (
          <a key={l.label} href={l.href} target="_blank" rel="noopener" className={cls}>
            <Icon className="text-muted-foreground size-4" />
            <span>{l.label}</span>
            <ArrowUpRight className="text-muted-foreground size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
        )
      })}
    </div>
  )
}
