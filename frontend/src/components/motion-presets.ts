import type { Transition, Variants } from 'motion/react'

/** Muelle corto para indicadores (pestaña activa, interruptores). */
export const spring: Transition = { type: 'spring', stiffness: 500, damping: 38 }

/**
 * Transición de página. Sus hijos con `variants={fadeUp}` (las Card) heredan los estados
 * hidden/show y entran escalonados.
 */
export const page: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: 'easeOut', staggerChildren: 0.05 } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.12, ease: 'easeIn' } },
}

/** Entrada de tarjetas y elementos de lista. `custom` = índice: escalona hasta 12 elementos (listas largas no esperan). */
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.24, ease: 'easeOut', delay: Math.min(i, 12) * 0.03 } }),
}

export const itemExit = { opacity: 0, x: -16, transition: { duration: 0.18 } }
