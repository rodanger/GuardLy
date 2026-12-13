import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import { spring } from './motion-presets'
import { Button } from './ui'

export type ConfirmOptions = { title: string; message?: string; confirmLabel?: string; danger?: boolean }
export type ConfirmState = ConfirmOptions & { resolve: (ok: boolean) => void }

export default function ConfirmDialog({ state, onClose }: { state: ConfirmState | null; onClose: (ok: boolean) => void }) {
  const titleId = useId()
  const open = state !== null

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Portal: un ancestro con transform (la transición de página) rompería position: fixed.
  return createPortal(
    <AnimatePresence>
      {state && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-ink/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => onClose(false)}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="w-full max-w-sm rounded-2xl border border-edge bg-panel p-5 shadow-2xl"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={titleId} className="font-semibold">{state.title}</h2>
            {state.message && <p className="mt-2 text-sm text-silver-400">{state.message}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button onClick={() => onClose(false)} autoFocus>Cancel</Button>
              <Button variant={state.danger ? 'danger' : 'primary'} onClick={() => onClose(true)}>{state.confirmLabel ?? 'OK'}</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
