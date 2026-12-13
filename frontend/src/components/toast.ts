import { createContext, useContext } from 'react'

export type ToastTone = 'success' | 'deleted' | 'error'
export type ToastFn = (message: string, tone?: ToastTone) => void

export const ToastCtx = createContext<ToastFn | null>(null)

/**
 * Aviso breve tras una acción:
 *   const toast = useToast()
 *   toast('Child added successfully')            // éxito
 *   toast('Device deleted', 'deleted')
 */
export function useToast(): ToastFn {
  const t = useContext(ToastCtx)
  if (!t) throw new Error('useToast outside ToastProvider')
  return t
}
