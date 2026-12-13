import { CircleAlert, CircleCheck, Trash2, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { spring } from './motion-presets'
import { ToastCtx, type ToastTone } from './toast'

type Toast = { id: number; message: string; tone: ToastTone }

const STYLE: Record<ToastTone, [typeof CircleCheck, string]> = {
  success: [CircleCheck, 'text-mint'],
  deleted: [Trash2, 'text-wine-light'],
  error: [CircleAlert, 'text-rose'],
}
const DURATION = 3500
const MAX = 3

export default function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts((t) => t.filter((x) => x.id !== id))
  }, [])

  const toast = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = ++nextId.current
    setToasts((t) => [...t.slice(-(MAX - 1)), { id, message, tone }])
    timers.current.set(id, setTimeout(() => dismiss(id), DURATION))
  }, [dismiss])

  useEffect(() => {
    const all = timers.current
    return () => all.forEach(clearTimeout)
  }, [])

  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {/* Portal: fuera de #root, sigue visible aunque el diálogo de confirmación vuelva la app inerte. */}
      {createPortal(
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:inset-x-auto md:bottom-6 md:right-6 md:items-end">
          <AnimatePresence initial={false}>
            {toasts.map((t) => {
              const [Icon, color] = STYLE[t.tone]
              return (
                <motion.div
                  key={t.id}
                  layout
                  initial={{ opacity: 0, y: 16, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}
                  transition={spring}
                  className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border border-edge bg-raised/95 py-3 pl-4 pr-2 text-sm text-silver-100 shadow-2xl shadow-black/50 backdrop-blur"
                >
                  <Icon className={`h-[18px] w-[18px] shrink-0 ${color}`} aria-hidden />
                  <span className="flex-1">{t.message}</span>
                  <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="rounded-md p-1 text-silver-500 hover:bg-edge hover:text-silver-200">
                    <X className="h-4 w-4" />
                  </button>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  )
}
