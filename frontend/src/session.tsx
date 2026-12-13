import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { list } from './api'
import type { Child } from './types'

interface SessionCtx {
  children: Child[]
  child: Child | null
  setChildId: (id: number) => void
  reloadChildren: () => Promise<void>
  loading: boolean
}

const Ctx = createContext<SessionCtx | null>(null)
const KEY = 'guardly.child'

export function SessionProvider({ children: node }: { children: ReactNode }) {
  const [kids, setKids] = useState<Child[]>([])
  const [childId, setChildIdState] = useState<number | null>(() => Number(localStorage.getItem(KEY)) || null)
  const [loading, setLoading] = useState(true)

  const reloadChildren = useCallback(async () => {
    try {
      setKids(await list<Child>('/children/'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { reloadChildren().catch(() => {}) }, [reloadChildren])

  const setChildId = (id: number) => {
    localStorage.setItem(KEY, String(id))
    setChildIdState(id)
  }

  const child = kids.find((k) => k.id === childId) ?? kids[0] ?? null

  return <Ctx.Provider value={{ children: kids, child, setChildId, reloadChildren, loading }}>{node}</Ctx.Provider>
}

export function useSession() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSession outside SessionProvider')
  return c
}
