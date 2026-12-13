import { animate, motion, useMotionValue, useTransform, type HTMLMotionProps } from 'motion/react'
import { useEffect } from 'react'
import { fadeUp, itemExit } from './motion-presets'

/**
 * Elemento de lista animado: entra escalonado, sale deslizándose y, gracias a `layout`, sus
 * hermanos se recolocan con suavidad. Usar dentro de <AnimatePresence> para la salida.
 */
export function MotionItem({ index = 0, ...props }: HTMLMotionProps<'li'> & { index?: number }) {
  return <motion.li layout="position" variants={fadeUp} custom={index} exit={itemExit} {...props} />
}

/** Número que se anima desde su valor anterior hasta el nuevo. */
export function AnimatedNumber({ value, format = (n) => String(n) }: { value: number; format?: (n: number) => string }) {
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => format(Math.round(v)))
  useEffect(() => {
    const controls = animate(mv, value, { duration: 0.8, ease: 'easeOut' })
    return () => controls.stop()
  }, [mv, value])
  return <motion.span>{text}</motion.span>
}
