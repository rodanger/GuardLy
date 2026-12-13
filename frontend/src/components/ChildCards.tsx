import { Bell, Clock, Wifi, WifiOff } from 'lucide-react'
import { motion } from 'motion/react'
import { api } from '../api'
import { minutes } from '../format'
import { useLoad } from '../hooks'
import { useSession } from '../session'
import type { ChildOverview } from '../types'
import { spring } from './motion-presets'
import { Avatar } from './ui'

/** Selector de hijo/a en tarjetas (sustituye al selector de la cabecera): resumen de hoy de cada uno. */
export default function ChildCards() {
  const { children, child, setChildId } = useSession()
  const ids = children.map((c) => c.id).join(',')
  const { data } = useLoad(() => (ids ? api<ChildOverview[]>('/children/overview/') : Promise.resolve([])), [ids], 60_000)
  if (!children.length) return null
  const byId = new Map(data?.map((o) => [o.id, o]))

  return (
    <div role="group" aria-label="Choose a child" className="mb-6 flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:thin]">
      {children.map((c, i) => {
        const o = byId.get(c.id)
        const st = o?.screen_time
        const total = st?.limit_minutes != null ? st.limit_minutes + st.extra_minutes : null
        const pct = total ? Math.min(100, Math.round((st!.used_minutes / total) * 100)) : 0
        const selected = child?.id === c.id
        return (
          <motion.button
            key={c.id}
            type="button"
            aria-pressed={selected}
            onClick={() => setChildId(c.id)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 8) * 0.05, duration: 0.25, ease: 'easeOut' }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            className={`relative min-w-[15rem] flex-1 snap-start rounded-xl border p-3.5 text-left transition-colors sm:max-w-xs ${selected ? 'border-transparent' : 'border-edge bg-panel/80 hover:border-silver-600/60'}`}
          >
            {selected && (
              <motion.span layoutId="child-card" transition={spring} className="absolute inset-0 rounded-xl border border-wine-light/50 bg-wine/15 shadow-lg shadow-wine/10" />
            )}
            <span className="relative flex items-center gap-3">
              <Avatar name={c.name} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-silver-50">{c.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-silver-500">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  {st ? <>{minutes(st.used_minutes)}{total != null && <> of {minutes(total)}</>} today</> : '…'}
                </span>
              </span>
              {!!o?.open_alerts && (
                <span className="flex items-center gap-1 rounded-full bg-wine px-2 py-0.5 text-xs font-semibold text-white" title={`${o.open_alerts} open alert${o.open_alerts > 1 ? 's' : ''}`}>
                  <Bell className="h-3 w-3" aria-hidden />{o.open_alerts}
                </span>
              )}
            </span>
            <span className="relative mt-3 block h-1.5 overflow-hidden rounded-full bg-raised">
              {total != null && (
                <motion.span
                  className={`block h-full rounded-full ${pct >= 100 ? 'bg-rose' : pct >= 80 ? 'bg-amber' : 'bg-wine-light/80'}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                />
              )}
            </span>
            <span className="relative mt-2 flex items-center justify-between text-[11px] text-silver-500">
              <span className="flex items-center gap-1">
                {o?.devices_online ? <Wifi className="h-3.5 w-3.5 text-mint" aria-hidden /> : <WifiOff className="h-3.5 w-3.5" aria-hidden />}
                {o ? (o.devices ? `${o.devices_online}/${o.devices} online` : 'No linked devices') : '…'}
              </span>
              <span>
                {st?.remaining_minutes != null ? (st.remaining_minutes === 0 ? 'Time is up' : `${minutes(st.remaining_minutes)} left`) : total == null && st ? 'No limit' : ''}
              </span>
            </span>
          </motion.button>
        )
      })}
    </div>
  )
}
