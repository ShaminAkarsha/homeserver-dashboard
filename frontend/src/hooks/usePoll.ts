import { useCallback, useEffect, useRef, useState } from "react"
import { getJSON } from "@/lib/api"

export function usePoll<T>(path: string, intervalMs: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const refresh = useCallback(async () => {
    try {
      setData(await getJSON<T>(path))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [path])

  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      if (!document.hidden) await refresh()
      if (!cancelled) timer.current = window.setTimeout(tick, intervalMs)
    }
    tick()
    const onVisible = () => { if (!document.hidden) refresh() }
    document.addEventListener("visibilitychange", onVisible)
    return () => { cancelled = true; window.clearTimeout(timer.current); document.removeEventListener("visibilitychange", onVisible) }
  }, [refresh, intervalMs])

  return { data, error, refresh }
}
