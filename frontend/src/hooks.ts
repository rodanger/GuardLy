import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Carga datos asíncronos; opcionalmente refresca cada `intervalMs`. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[], intervalMs?: number) {
  const [data, setData] = useState<T | undefined>()
  const [error, setError] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  useLayoutEffect(() => { fnRef.current = fn })
  const seq = useRef(0)

  const reload = useCallback(async () => {
    const id = ++seq.current
    try {
      const d = await fnRef.current()
      if (id === seq.current) { setData(d); setError('') }
    } catch (e) {
      if (id === seq.current) setError((e as Error).message)
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    setLoading(true)
    setData(undefined)
    reload()
    if (!intervalMs) return
    const t = setInterval(() => { if (!document.hidden) reload() }, intervalMs)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { data, setData, error, loading, reload }
}

/** Envuelve una acción: estado `busy` y error mostrado al usuario. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, setError, run }
}
