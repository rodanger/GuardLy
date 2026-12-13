import { motion, useReducedMotion } from 'motion/react'
import logoDark from '../assets/logo-shield-dark-256.png'
import logoLight from '../assets/logo-shield-256.png'
import { useTheme } from '../theme'

/**
 * Logo animado (login y barra lateral; escudo sin fondo, trazos claros u oscuros según el tema): entra con un muelle (escala, giro y desenfoque), luego flota y
 * respira con un halo vino; un reflejo recorre solo los trazos del escudo de vez en cuando. Mientras `busy`, el halo late más rápido.
 * Con «reducir movimiento» solo queda la entrada (MotionConfig la convierte en un fundido).
 */
export default function AnimatedLogo({ busy = false, size = 80, className = 'mx-auto mb-5' }: { busy?: boolean; size?: number; className?: string }) {
  const reduce = useReducedMotion()
  const loop = !reduce
  const logo = useTheme() === 'light' ? logoDark : logoLight
  const small = size < 56

  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      {/* Halo */}
      <motion.span
        aria-hidden
        className={`absolute rounded-full bg-wine/45 ${small ? 'blur-lg' : 'blur-2xl'}`}
        style={{ inset: -size * 0.2 }}
        initial={{ opacity: 0, scale: 0.6 }}
        animate={loop
          ? { opacity: busy ? [0.5, 0.95, 0.5] : [0.3, 0.6, 0.3], scale: busy ? [0.95, 1.12, 0.95] : [0.92, 1.04, 0.92] }
          : { opacity: 0.45, scale: 1 }}
        transition={loop
          ? { duration: busy ? 1.1 : 4, repeat: Infinity, ease: 'easeInOut', delay: busy ? 0 : 0.6 }
          : { duration: 0.4 }}
      />

      {/* Flotación continua (envoltorio) + entrada con muelle (logo) */}
      <motion.div
        className="relative h-full w-full"
        animate={loop ? { y: [0, small ? -2 : -4, 0] } : undefined}
        transition={loop ? { duration: 5, repeat: Infinity, ease: 'easeInOut', delay: 1 } : undefined}
      >
        <motion.div
          className={`relative h-full w-full ${small ? 'drop-shadow-[0_2px_6px_rgb(139_30_63/0.5)]' : 'drop-shadow-[0_4px_14px_rgb(139_30_63/0.55)]'}`}
          initial={{ opacity: 0, scale: 0.5, rotate: -14, filter: 'blur(8px)' }}
          animate={{ opacity: 1, scale: 1, rotate: 0, filter: 'blur(0px)' }}
          transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.1 }}
          whileHover={{ scale: 1.06, rotate: 3 }}
          whileTap={{ scale: 0.95 }}
        >
          <img src={logo} alt="GuardLy" width={size} height={size} className="h-full w-full select-none" draggable={false} />
          {/* Reflejo: recortado con la propia imagen como máscara, así solo brilla sobre los trazos. */}
          {loop && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{ maskImage: `url(${logo})`, WebkitMaskImage: `url(${logo})`, maskSize: '100% 100%', WebkitMaskSize: '100% 100%' }}
            >
              <motion.span
                className="absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-wine-light/90 to-transparent"
                initial={{ left: '-70%' }}
                animate={{ left: '130%' }}
                transition={{ duration: 1, ease: 'easeInOut', delay: 0.8, repeat: Infinity, repeatDelay: 6 }}
              />
            </span>
          )}
        </motion.div>
      </motion.div>
    </div>
  )
}
