import type { LucideIcon } from 'lucide-react'
import { AnimatePresence, motion, type HTMLMotionProps } from 'motion/react'
import { useId, type ReactNode } from 'react'
import { fadeUp, spring } from './motion-presets'

type CardProps = {
  title?: ReactNode
  icon?: LucideIcon
  action?: ReactNode
  children: ReactNode
  className?: string
} & Omit<HTMLMotionProps<'section'>, 'title' | 'children'>

/** Hereda hidden/show de la página (entrada escalonada). Acepta props de motion (layout, exit…). */
export function Card({ title, icon: Icon, action, children, className = '', ...motionProps }: CardProps) {
  return (
    <motion.section
      variants={fadeUp}
      {...motionProps}
      className={`rounded-xl border border-edge bg-panel/90 p-4 card-shadow sm:p-5 ${className}`}
    >
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          {title && (
            <h2 className="flex items-center gap-2 text-sm font-semibold text-silver-100">
              {Icon && <Icon className="h-4 w-4 text-wine-light" strokeWidth={2} aria-hidden />}
              {title}
            </h2>
          )}
          {action}
        </header>
      )}
      {children}
    </motion.section>
  )
}

const variants = {
  primary: 'bg-wine text-white hover:bg-wine-dark shadow-sm shadow-wine/30',
  danger: 'bg-rose/90 text-ink hover:bg-rose',
  success: 'bg-mint/90 text-ink hover:bg-mint',
  ghost: 'border border-edge bg-raised/60 text-silver-200 hover:border-silver-600 hover:bg-raised',
}

export function Button({ variant = 'ghost', className = '', ...props }: HTMLMotionProps<'button'> & { variant?: keyof typeof variants }) {
  return (
    <motion.button
      whileTap={props.disabled ? undefined : { scale: 0.97 }}
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4 ${variants[variant]} ${className}`}
    />
  )
}

const tones = {
  wine: 'border-wine-light/35 bg-wine/20 text-wine-light',
  mint: 'border-mint/35 bg-mint/10 text-mint',
  rose: 'border-rose/35 bg-rose/10 text-rose',
  amber: 'border-amber/35 bg-amber/10 text-amber',
  violet: 'border-violet/35 bg-violet/10 text-violet',
  silver: 'border-edge bg-raised text-silver-400',
}
export type Tone = keyof typeof tones

export function Badge({ tone = 'silver', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium [&_svg]:h-3 [&_svg]:w-3 ${tones[tone]}`}>{children}</span>
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {children ? (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.18 }}
          className="overflow-hidden"
        >
          <p role="alert" className="rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-sm text-rose">{children}</p>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

export function Empty({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-silver-500">
      {Icon && <Icon className="h-6 w-6 text-silver-600" strokeWidth={1.5} aria-hidden />}
      <p>{children}</p>
    </div>
  )
}

export function Loading() {
  return <p className="py-6 text-center text-sm text-silver-500 animate-pulse">Loading…</p>
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
      <span>
        <span className="block text-sm text-silver-100">{label}</span>
        {hint && <span className="block text-xs text-silver-500">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label || undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-50 ${checked ? 'border-wine-light/40 bg-wine' : 'border-edge bg-raised'}`}
      >
        <motion.span
          className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full ${checked ? 'bg-white' : 'bg-silver-400'}`}
          initial={false}
          animate={{ x: checked ? 20 : 0 }}
          transition={spring}
        />
      </button>
    </label>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string, LucideIcon?][] }) {
  const id = useId() // layoutId único: varias Tabs en pantalla no comparten indicador
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl border border-edge bg-panel/80 p-1" role="tablist">
      {items.map(([k, label, Icon]) => (
        <button
          key={k}
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={`relative flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${value === k ? 'text-silver-50' : 'text-silver-400 hover:text-silver-200'}`}
        >
          {value === k && <motion.span layoutId={`tab-${id}`} className="absolute inset-0 rounded-lg border border-wine-light/30 bg-wine/35" transition={spring} />}
          {Icon && <Icon className="relative h-4 w-4" aria-hidden />}
          <span className="relative">{label}</span>
        </button>
      ))}
    </div>
  )
}

/** Avatar circular: foto (si hay) o iniciales sobre vino. */
export function Avatar({ name, picture, size = 32 }: { name: string; picture?: string; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'
  const style = { width: size, height: size }
  return picture ? (
    <img src={picture} alt="" referrerPolicy="no-referrer" style={style} className="rounded-full border border-edge object-cover" />
  ) : (
    <span style={{ ...style, fontSize: size * 0.4 }} className="grid place-items-center rounded-full border border-wine-light/40 bg-wine font-semibold text-silver-50" aria-hidden>
      {initials}
    </span>
  )
}
