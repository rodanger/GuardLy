import { useCallback, useEffect, useRef, useState } from 'react'
import ConfirmDialog, { type ConfirmOptions, type ConfirmState } from './ConfirmDialog'

/* ---------- Diálogo de confirmación ---------- */

/**
 * Sustituto animado de window.confirm():
 *   const [confirm, confirmDialog] = useConfirm()
 *   if (!(await confirm({ title: '¿Eliminar?' }))) return
 *   … y renderizar {confirmDialog} en el componente.
 */
export function useConfirm() {
  const [state, setState] = useState<ConfirmState | null>(null)
  const current = useRef<ConfirmState | null>(null)
  // Se guarda aquí (al abrir) y no en un efecto del diálogo: para entonces autoFocus ya movió el foco a «Cancelar».
  const returnFocus = useRef<HTMLElement | null>(null)
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => {
    current.current?.resolve(false) // si ya había uno abierto, se da por cancelado
    if (!current.current) returnFocus.current = document.activeElement as HTMLElement | null
    current.current = { ...o, resolve }
    // El diálogo vive en un portal fuera de #root: volver inerte la app atrapa el foco (Tab) en el diálogo.
    setAppInert(true)
    setState(current.current)
  }), [])
  const close = useCallback((ok: boolean) => {
    current.current?.resolve(ok)
    current.current = null
    setState(null)
    setAppInert(false) // antes de devolver el foco: no se puede enfocar dentro de un elemento inerte
    returnFocus.current?.focus()
    returnFocus.current = null
  }, [])
  // Si el componente se desmonta con el diálogo abierto (p. ej. botón «atrás»), no dejar la app inerte.
  useEffect(() => () => {
    if (current.current) {
      current.current.resolve(false)
      setAppInert(false)
    }
  }, [])
  return [confirm, <ConfirmDialog key="confirm" state={state} onClose={close} />] as const
}

function setAppInert(inert: boolean) {
  const root = document.getElementById('root')
  if (root) root.inert = inert
}
