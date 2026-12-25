import { useEffect, useState } from "react"
import { Toaster } from "sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Skeleton } from "@/components/ui/skeleton"
import { Header } from "@/components/header"
import { Overview } from "@/components/overview"
import { ServicesGrid } from "@/components/services"
import { CpuCard, GpuCard, MemoryCard, NetworkCard, StorageCard } from "@/components/metrics"
import { SpeedTestCard } from "@/components/speedtest"
import { Shortcuts } from "@/components/shortcuts"
import { usePoll } from "@/hooks/usePoll"
import { useTheme } from "@/hooks/useTheme"
import type { Info, Services, SpeedState, System } from "@/lib/api"

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export default function App() {
  const { theme } = useTheme()
  const info = usePoll<Info>("/api/info", 300_000)
  const sys = usePoll<System>("/api/system", 2_000)
  const svc = usePoll<Services>("/api/services", 15_000)
  const [testing, setTesting] = useState(false)
  const speed = usePoll<SpeedState>("/api/speedtest", testing ? 700 : 20_000)
  const running = !!speed.data?.state.running
  useEffect(() => setTesting(running), [running])

  const services = info.data?.services ?? []
  const online = services.filter((s) => svc.data?.results[s.id]?.up).length

  return (
    <TooltipProvider>
      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:py-12">
        <Header info={info.data} online={online} total={svc.data?.checked_at ? services.length : 0} connected={!sys.error} />

        <Section title="Services" aside={<span className="text-muted-foreground hidden text-xs sm:block">press 1–{services.length || 4} to open</span>}>
          {services.length ? <ServicesGrid services={services} status={svc.data} /> : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[104px] rounded-xl" />)}</div>
          )}
        </Section>

        <Section title="System">
          <div className="space-y-4">
            <Overview sys={sys.data} />
            {sys.data && (
              <>
                <div className="grid gap-4 lg:grid-cols-2">
                  <CpuCard sys={sys.data} info={info.data} />
                  <MemoryCard sys={sys.data} />
                  <GpuCard sys={sys.data} />
                  <NetworkCard sys={sys.data} />
                </div>
                <StorageCard sys={sys.data} />
              </>
            )}
          </div>
        </Section>

        <Section title="Internet">
          <SpeedTestCard data={speed.data} refresh={speed.refresh} />
        </Section>

        {!!info.data?.links.length && (
          <Section title="Shortcuts"><Shortcuts links={info.data.links} /></Section>
        )}

        <footer className="text-muted-foreground flex flex-wrap justify-between gap-2 border-t pt-6 text-xs">
          <span>{info.data ? `${info.data.hostname} · ${info.data.cpu_model}` : ""}</span>
          <span>Live data every 2 s · services checked every 15 s</span>
        </footer>
      </main>
      <Toaster theme={theme === "system" ? "system" : theme} position="bottom-center" richColors />
    </TooltipProvider>
  )
}
