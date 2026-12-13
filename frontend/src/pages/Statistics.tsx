import {
  AppWindow, Ban, CalendarDays, CircleCheck, Clock, Globe, History, Info, Repeat, Search, ShieldBan, Sigma, type LucideIcon,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../api'
import BarChart from '../components/BarChart'
import { MotionItem } from '../components/motion'
import { fadeUp } from '../components/motion-presets'
import NeedChild from '../components/NeedChild'
import { Button, Card, Empty, ErrorBox, Loading, Tabs } from '../components/ui'
import { ago, minutes } from '../format'
import { useLoad } from '../hooks'
import { useSession } from '../session'
import type { DnsEvent, Page, Statistics as Stats } from '../types'

type Days = '7' | '14' | '30'

export default function Statistics() {
  const { child } = useSession()
  const [days, setDays] = useState<Days>('7')
  if (!child) return <NeedChild />
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={days} onChange={setDays} items={[['7', 'Last 7 days', CalendarDays], ['14', 'Last 14 days'], ['30', 'Last 30 days']]} />
        <p className="text-sm text-silver-500">Showing <span className="font-medium text-silver-200">{child.name}</span></p>
      </div>
      <Overview key={`${child.id}-${days}`} childId={child.id} days={Number(days)} />
    </div>
  )
}

function Overview({ childId, days }: { childId: number; days: number }) {
  const s = useLoad(() => api<Stats>(`/statistics/?child=${childId}&days=${days}`), [childId, days], 120_000)
  if (s.loading) return <Card><Loading /></Card>
  if (s.error || !s.data) return <ErrorBox>{s.error || 'Statistics are not available.'}</ErrorBox>
  const d = s.data

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={Sigma} label="Total screen time" value={minutes(d.totals.screen_minutes)} hint={`over ${days} days`} />
        <Kpi icon={Clock} label="Daily average" value={minutes(d.totals.avg_daily_minutes)} hint="per day" />
        <Kpi icon={Globe} label="Sites visited" value={d.totals.unique_domains.toLocaleString('en')} hint={`${d.totals.lookups.toLocaleString('en')} lookups`} />
        <Kpi icon={ShieldBan} label="Blocked" value={d.totals.blocked.toLocaleString('en')} hint={d.totals.lookups ? `${Math.round((d.totals.blocked / d.totals.lookups) * 100)}% of lookups` : 'no lookups'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Daily screen time" icon={Clock} className="lg:col-span-2">
          {!d.totals.screen_minutes ? <Empty icon={Clock}>No screen time recorded in this period.</Empty> : <BarChart
            title="Day"
            bars={d.daily.map((x, i) => {
              const date = new Date(`${x.date}T00:00`)
              const showAxis = days <= 14 || i % 5 === 0 || i === d.daily.length - 1
              const over = x.limit_minutes != null && x.minutes > x.limit_minutes
              return {
                key: x.date,
                axis: showAxis ? date.toLocaleDateString('en', days <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }) : '',
                label: date.toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' }),
                value: x.minutes,
                marker: x.limit_minutes,
                note: x.limit_minutes == null ? 'No limit' : over ? `${minutes(x.minutes - x.limit_minutes)} over the limit` : `Limit ${minutes(x.limit_minutes)}`,
              }
            })}
            format={minutes}
            axisFormat={(v) => (v >= 60 ? `${+(v / 60).toFixed(1)}h` : `${v}m`)}
            niceMax={(v) => (v <= 60 ? ([15, 30, 60].find((m) => m >= v) ?? 60) : Math.ceil(v / 120) * 120)}
            markerLabel="Daily limit"
          />}
        </Card>

        <Card title="Most used apps" icon={AppWindow}>
          {!d.top_apps.length ? <Empty icon={AppWindow}>No app usage in this period.</Empty> : (
            <ul className="space-y-3">
              {d.top_apps.slice(0, 8).map((a, i) => (
                <MotionItem key={a.package_name} index={i} layout={false} className="text-sm">
                  <div className="mb-1 flex justify-between gap-2">
                    <span className="truncate text-silver-200">{a.app_label || a.package_name}</span>
                    <span className="shrink-0 font-mono text-xs text-silver-400">{minutes(a.minutes)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-raised">
                    <motion.div
                      className="h-full rounded-full bg-wine-light/75"
                      initial={{ width: 0 }}
                      animate={{ width: `${(a.minutes / Math.max(1, d.top_apps[0]!.minutes)) * 100}%` }}
                      transition={{ duration: 0.6, ease: 'easeOut', delay: i * 0.04 }}
                    />
                  </div>
                  <p className="mt-0.5 text-[11px] text-silver-500">used on {a.days} of {days} days</p>
                </MotionItem>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="Recurring sites" icon={Repeat} className="lg:col-span-3">
          <p className="mb-3 text-sm text-silver-500">Websites ordered by how many different days they were visited.</p>
          {!d.recurring_sites.length ? <Empty icon={Globe}>No browsing data in this period.</Empty> : (
            <div className="text-sm">
              <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_3rem] gap-3 pb-2 text-xs font-medium text-silver-500 sm:grid-cols-[minmax(0,1fr)_7rem_3.5rem_6rem]">
                <span>Website</span><span>Days visited</span><span className="text-right">Visits</span><span className="hidden text-right sm:block">Last visit</span>
              </div>
              <ul className="divide-y divide-edge border-t border-edge">
                {d.recurring_sites.map((r) => (
                  <li key={r.domain} className="grid grid-cols-[minmax(0,1fr)_6.5rem_3rem] items-center gap-3 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_3.5rem_6rem]">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-silver-200" title={r.domain}>{r.domain}</span>
                      {r.blocked_visits > 0 && (
                        <span className="flex shrink-0 items-center gap-1 text-xs text-rose" title={`${r.blocked_visits} blocked visit${r.blocked_visits > 1 ? 's' : ''}`}>
                          <Ban className="h-3.5 w-3.5" aria-hidden />Blocked
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2" title={`${r.days} of ${days} days`}>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                        <span className="block h-full rounded-full bg-wine-light/75" style={{ width: `${(r.days / days) * 100}%` }} />
                      </span>
                      <span className="w-9 font-mono text-xs text-silver-400">{r.days}/{days}</span>
                    </span>
                    <span className="text-right font-mono text-xs text-silver-300">{r.visits.toLocaleString('en')}</span>
                    <span className="hidden whitespace-nowrap text-right text-xs text-silver-500 sm:block">{ago(r.last_seen)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Activity by hour" icon={Clock} className="lg:col-span-2">
          <p className="mb-3 text-sm text-silver-500">Web lookups by time of day.</p>
          {!d.totals.lookups ? <Empty icon={Clock}>No browsing data in this period.</Empty> : <BarChart
            title="Hour"
            height={150}
            bars={d.hourly.map((n, h) => ({ key: String(h), axis: h % 6 === 0 ? hourLabel(h) : '', label: `${hourLabel(h)} – ${hourLabel((h + 1) % 24)}`, value: n }))}
            format={(v) => `${v.toLocaleString('en')} lookups`}
            axisFormat={(v) => v.toLocaleString('en')}
          />}
        </Card>
      </div>

      <BrowsingHistory childId={childId} since={d.since} days={days} />
    </>
  )
}

const PAGE = 50

function BrowsingHistory({ childId, since, days }: { childId: number; since: string; days: number }) {
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [onlyBlocked, setOnlyBlocked] = useState(false)
  // Más páginas («Load more»), guardadas junto a los filtros con que se pidieron: al cambiar
  // un filtro dejan de coincidir y se descartan sin un efecto que las limpie.
  const [extra, setExtra] = useState<{ key: string; items: DnsEvent[] }>({ key: '', items: [] })
  const [moreBusy, setMoreBusy] = useState(false)
  const [moreError, setMoreError] = useState('')

  // Busca al dejar de escribir (300 ms), no en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])

  const key = `${childId}|${since}|${query}|${onlyBlocked}`
  const url = (offset: number) =>
    `/dns-events/?child=${childId}&since=${encodeURIComponent(since)}&limit=${PAGE}&offset=${offset}` +
    `${onlyBlocked ? '&blocked=true' : ''}${query ? `&q=${encodeURIComponent(query)}` : ''}`

  const first = useLoad(() => api<Page<DnsEvent>>(url(0)), [key])
  const items = [...(first.data?.results ?? []), ...(extra.key === key ? extra.items : [])]
  const count = first.data?.count ?? 0
  const busy = first.loading || moreBusy
  const error = first.error || moreError

  const more = async () => {
    setMoreBusy(true)
    setMoreError('')
    try {
      const p = await api<Page<DnsEvent>>(url(items.length))
      setExtra((x) => ({ key, items: [...(x.key === key ? x.items : []), ...p.results] }))
    } catch (e) {
      setMoreError((e as Error).message)
    } finally {
      setMoreBusy(false)
    }
  }

  // Agrupa por día local.
  const groups: [string, DnsEvent[]][] = []
  for (const e of items) {
    const day = new Date(e.timestamp).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })
    const last = groups[groups.length - 1]
    if (last && last[0] === day) last[1].push(e)
    else groups.push([day, [e]])
  }

  return (
    <Card title="Browsing history" icon={History} action={<span className="text-xs text-silver-500">{count.toLocaleString('en')} in {days} days</span>}>
      <p className="mb-3 flex items-start gap-2 rounded-lg border border-edge bg-raised/50 p-2.5 text-xs text-silver-400">
        <Info className="mt-px h-3.5 w-3.5 shrink-0 text-silver-500" aria-hidden />
        Websites (domains) the device connected to. Search terms typed into Google or YouTube are not recorded yet.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-silver-500" aria-hidden />
          <input placeholder="Search website…" value={q} onChange={(e) => setQ(e.target.value)} className="w-full py-1.5 pl-9 text-sm" aria-label="Search website" />
        </span>
        <label className="flex items-center gap-2 text-sm text-silver-400">
          <input type="checkbox" checked={onlyBlocked} onChange={(e) => setOnlyBlocked(e.target.checked)} /> Blocked only
        </label>
      </div>
      <ErrorBox>{error}</ErrorBox>
      {busy && !items.length ? <Loading /> : !items.length ? <Empty icon={History}>{query || onlyBlocked ? 'Nothing matches these filters.' : 'No browsing history in this period.'}</Empty> : (
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {groups.map(([day, evs]) => (
              <motion.section key={day} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <h3 className="mb-1 py-1 text-xs font-semibold uppercase tracking-wide text-silver-500">{day}</h3>
                <ul className="divide-y divide-edge text-sm">
                  {evs.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 py-2">
                      <span className="w-16 shrink-0 font-mono text-xs text-silver-500">
                        {new Date(e.timestamp).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}
                      </span>
                      {e.blocked
                        ? <Ban className="h-4 w-4 shrink-0 text-rose" aria-label="Blocked" />
                        : <CircleCheck className="h-4 w-4 shrink-0 text-silver-600" aria-label="Allowed" />}
                      <span className={`min-w-0 flex-1 truncate ${e.blocked ? 'text-silver-400' : 'text-silver-200'}`}>{e.domain}</span>
                      {e.category && <span className="hidden text-xs text-silver-500 sm:inline">{e.category}</span>}
                    </li>
                  ))}
                </ul>
              </motion.section>
            ))}
          </AnimatePresence>
          {items.length < count && (
            <div className="flex justify-center">
              <Button onClick={more} disabled={busy}>{busy ? 'Loading…' : `Load more (${(count - items.length).toLocaleString('en')} left)`}</Button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function hourLabel(h: number) {
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
}

function Kpi({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: ReactNode; hint: string }) {
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" className="rounded-xl border border-edge bg-panel/90 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-silver-400">{label}</span>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-wine/25 text-wine-light"><Icon className="h-4 w-4" aria-hidden /></span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-silver-50 tabular-nums">{value}</p>
      <p className="mt-0.5 truncate text-xs text-silver-500">{hint}</p>
    </motion.div>
  )
}
