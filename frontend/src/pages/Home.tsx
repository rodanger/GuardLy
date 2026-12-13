import {
  AppWindow, ArrowRight, BatteryMedium, Bell, BellOff, Clock, HardDrive, Hourglass, Lock, LockOpen, Plus,
  Tablet, Wifi, WifiOff, type LucideIcon,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, list } from '../api'
import { AnimatedNumber, MotionItem } from '../components/motion'
import { fadeUp } from '../components/motion-presets'
import NeedChild from '../components/NeedChild'
import { useToast } from '../components/toast'
import { Badge, Button, Card, Empty, ErrorBox, Loading, type Tone } from '../components/ui'
import { ago, gb, minutes } from '../format'
import { useAction, useLoad } from '../hooks'
import { useSession } from '../session'
import type { Alert, Device, Page, UsageSummary } from '../types'

export default function Home() {
  const { child } = useSession()
  if (!child) return <NeedChild />
  return <Dashboard childId={child.id} name={child.name} />
}

function Dashboard({ childId, name }: { childId: number; name: string }) {
  const devices = useLoad(() => list<Device>(`/devices/?child=${childId}`), [childId], 20_000)
  const summary = useLoad(() => api<UsageSummary>(`/usage/summary/?child=${childId}`), [childId], 60_000)
  const alerts = useLoad(() => api<Page<Alert>>(`/alerts/?child=${childId}&open=true&limit=4`), [childId], 30_000)
  const act = useAction()
  const toast = useToast()

  const addTime = async (m: number) => {
    const ok = await act.run(async () => {
      await api('/extra-time/', 'POST', { child: childId, minutes: m, reason: 'From the dashboard' })
      await summary.reload()
    })
    if (ok) toast(`${m} min of extra time added successfully`)
  }

  const st = summary.data?.screen_time
  const total = st?.limit_minutes != null ? st.limit_minutes + st.extra_minutes : null
  const pct = total ? Math.min(100, Math.round(((st?.used_minutes ?? 0) / total) * 100)) : 0
  const online = devices.data?.filter((d) => d.is_online).length ?? 0
  const enrolled = devices.data?.filter((d) => d.is_enrolled).length ?? 0
  const remainingTone: Tone = st?.remaining_minutes == null ? 'silver' : st.remaining_minutes === 0 ? 'rose' : st.remaining_minutes < 15 ? 'amber' : 'mint'

  return (
    <div className="space-y-5">
      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={Clock} label="Screen time today" value={st ? <AnimatedNumber value={st.used_minutes} format={minutes} /> : '—'} hint={total != null ? `of ${minutes(total)}` : 'no limit'} />
        <Kpi icon={Hourglass} label="Time left" value={st?.remaining_minutes != null ? minutes(st.remaining_minutes) : '—'} hint={st?.extra_minutes ? `+${st.extra_minutes} min extra` : 'today'} tone={remainingTone} />
        <Kpi icon={Bell} label="Open alerts" value={alerts.data ? String(alerts.data.count) : '—'} hint={alerts.data?.count ? 'need review' : 'all clear'} tone={alerts.data?.count ? 'wine' : 'silver'} />
        <Kpi icon={Wifi} label="Online" value={devices.data ? `${online}/${enrolled}` : '—'} hint="linked devices" tone={online ? 'mint' : 'silver'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title={`Screen time · ${name}`} icon={Clock} className="lg:col-span-2">
          {summary.loading ? <Loading /> : summary.error ? <ErrorBox>{summary.error}</ErrorBox> : st && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-4xl font-semibold tracking-tight text-silver-50 tabular-nums"><AnimatedNumber value={st.used_minutes} format={minutes} /></p>
                  <p className="mt-1 text-sm text-silver-500">
                    {total == null ? 'No limit today' : <>of {minutes(total)}{st.extra_minutes > 0 && <> · includes +{st.extra_minutes} min extra</>}</>}
                  </p>
                </div>
                {st.remaining_minutes != null && (
                  <Badge tone={remainingTone}>{st.remaining_minutes === 0 ? 'Time is up' : `${minutes(st.remaining_minutes)} left`}</Badge>
                )}
              </div>
              {total != null && (
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <motion.div
                    className={`h-full rounded-full ${pct >= 100 ? 'bg-rose' : pct >= 80 ? 'bg-amber' : 'bg-gradient-to-r from-wine to-wine-light'}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.8, ease: 'easeOut' }}
                  />
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs font-medium uppercase tracking-wide text-silver-500">Extra time</span>
                {[15, 30, 60].map((m) => (
                  <Button key={m} onClick={() => addTime(m)} disabled={act.busy}><Plus />{m} min</Button>
                ))}
              </div>
              {summary.data!.apps.length > 0 && (
                <div className="mt-6 border-t border-edge pt-4">
                  <p className="mb-3 text-xs font-medium uppercase tracking-wide text-silver-500">Most used apps</p>
                  <ul className="space-y-2.5">
                    <AnimatePresence>
                      {summary.data!.apps.slice(0, 5).map((a, i) => {
                        const max = summary.data!.apps[0]!.minutes || 1
                        return (
                          <MotionItem key={a.package_name} index={i} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
                            <span className="truncate text-silver-200">{a.app_label || a.package_name}</span>
                            <span className="font-mono text-xs text-silver-400">{minutes(a.minutes)}</span>
                            <span className="col-span-2 h-1 overflow-hidden rounded-full bg-raised">
                              <motion.span
                                className="block h-full rounded-full bg-silver-400/70"
                                initial={{ width: 0 }}
                                animate={{ width: `${(a.minutes / max) * 100}%` }}
                                transition={{ duration: 0.6, ease: 'easeOut', delay: i * 0.04 }}
                              />
                            </span>
                          </MotionItem>
                        )
                      })}
                    </AnimatePresence>
                  </ul>
                </div>
              )}
            </>
          )}
          <div className="mt-3"><ErrorBox>{act.error}</ErrorBox></div>
        </Card>

        <Card
          title="Open alerts"
          icon={Bell}
          action={<Link to="/alerts" className="flex items-center gap-1 text-xs font-medium text-wine-light hover:underline">View all <ArrowRight className="h-3.5 w-3.5" /></Link>}
        >
          {alerts.loading ? <Loading /> : alerts.data?.results.length ? (
            <ul className="space-y-1">
              <AnimatePresence>
                {alerts.data.results.map((a, i) => (
                  <MotionItem key={a.id} index={i} className="rounded-lg px-2 py-2 text-sm transition-colors hover:bg-raised">
                    <p className="text-silver-200">{a.title}</p>
                    <p className="text-xs text-silver-500">{ago(a.created_at)}</p>
                  </MotionItem>
                ))}
              </AnimatePresence>
              {alerts.data.count > 4 && <li className="px-2 pt-1 text-xs text-silver-500">and {alerts.data.count - 4} more…</li>}
            </ul>
          ) : <Empty icon={BellOff}>All quiet</Empty>}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {devices.loading ? <Card><Loading /></Card> : devices.error ? <ErrorBox>{devices.error}</ErrorBox> :
          devices.data?.length ? devices.data.map((d) => <DeviceCard key={d.id} device={d} onChange={devices.reload} />) : (
            <Card><Empty icon={Tablet}>No devices yet. <Link to="/devices" className="text-wine-light hover:underline">Add the tablet</Link>.</Empty></Card>
          )}
      </div>
    </div>
  )
}

const KPI_TONE: Record<Tone, string> = {
  wine: 'bg-wine/25 text-wine-light', mint: 'bg-mint/10 text-mint', amber: 'bg-amber/10 text-amber',
  rose: 'bg-rose/10 text-rose', violet: 'bg-violet/10 text-violet', silver: 'bg-raised text-silver-400',
}

function Kpi({ icon: Icon, label, value, hint, tone = 'silver' }: { icon: LucideIcon; label: string; value: ReactNode; hint: string; tone?: Tone }) {
  return (
    <motion.div variants={fadeUp} className="rounded-xl border border-edge bg-panel/90 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-silver-400">{label}</span>
        <span className={`grid h-8 w-8 place-items-center rounded-lg ${KPI_TONE[tone]}`}><Icon className="h-4 w-4" aria-hidden /></span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-silver-50 tabular-nums">{value}</p>
      <p className="mt-0.5 truncate text-xs text-silver-500">{hint}</p>
    </motion.div>
  )
}

function DeviceCard({ device: d, onChange }: { device: Device; onChange: () => void }) {
  const act = useAction()
  const send = (cmd: 'lock' | 'unlock') => act.run(async () => { await api(`/devices/${d.id}/${cmd}/`, 'POST'); onChange() })
  const used = d.storage_total_bytes && d.storage_free_bytes != null ? d.storage_total_bytes - d.storage_free_bytes : null

  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-edge bg-raised"><Tablet className="h-5 w-5 text-silver-300" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-silver-50">
            {d.name}
            {!d.is_enrolled ? <Badge tone="amber">Not linked</Badge> : d.is_online ? <Badge tone="mint"><Wifi />Online</Badge> : <Badge><WifiOff />Offline</Badge>}
            {d.is_locked && <Badge tone="wine"><Lock />Locked</Badge>}
          </p>
          <p className="mt-0.5 truncate text-xs text-silver-500">
            {d.model || 'Unknown model'}{d.android_version && ` · Android ${d.android_version}`} · seen {ago(d.last_seen)}
          </p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        <Stat icon={BatteryMedium} label="Battery" value={d.battery_level != null ? `${d.battery_level}%` : '—'} />
        <Stat icon={HardDrive} label="Storage" value={used != null ? `${gb(used)} / ${gb(d.storage_total_bytes)}` : '—'} />
        <Stat icon={AppWindow} label="Open app" value={d.foreground_app ? d.foreground_app.split('.').pop()! : '—'} />
      </dl>
      {d.is_enrolled && (
        <div className="mt-4">
          {d.is_locked
            ? <Button className="w-full" onClick={() => send('unlock')} disabled={act.busy}><LockOpen />Unlock</Button>
            : <Button variant="primary" className="w-full" onClick={() => send('lock')} disabled={act.busy}><Lock />Lock now</Button>}
        </div>
      )}
      <div className="mt-2"><ErrorBox>{act.error}</ErrorBox></div>
    </Card>
  )
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-edge bg-raised/60 p-2.5">
      <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-silver-500"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</dt>
      <dd className="mt-1 truncate text-sm font-medium text-silver-100" title={value}>{value}</dd>
    </div>
  )
}
