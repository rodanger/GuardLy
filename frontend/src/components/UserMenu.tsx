import { ChevronDown, LogOut } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { api, logout, storedPicture } from '../api'
import { useLoad } from '../hooks'
import type { Me } from '../types'
import { Avatar } from './ui'

/** Avatar del padre con menú desplegable (nombre, email, cerrar sesión). */
export default function UserMenu() {
  const { data: me } = useLoad(() => api<Me>('/auth/me/'), [])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const picture = storedPicture()
  const name = me?.name ?? ''

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="User menu"
        className="flex items-center gap-2 rounded-full border border-transparent py-0.5 pl-0.5 pr-2 transition-colors hover:border-edge hover:bg-raised"
      >
        <Avatar name={name} picture={picture} />
        <span className="hidden max-w-32 truncate text-sm font-medium text-silver-200 sm:block">{name}</span>
        <ChevronDown className={`h-4 w-4 text-silver-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-full z-30 mt-2 w-64 overflow-hidden rounded-xl border border-edge bg-raised shadow-2xl shadow-black/50"
          >
            <div className="flex items-center gap-3 border-b border-edge p-3">
              <Avatar name={name} picture={picture} size={40} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-silver-50">{name}</p>
                <p className="truncate text-xs text-silver-500">{me?.email || me?.username}</p>
              </div>
            </div>
            <button
              role="menuitem"
              onClick={logout}
              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-silver-300 transition-colors hover:bg-wine/25 hover:text-silver-50"
            >
              <LogOut className="h-4 w-4" aria-hidden /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
