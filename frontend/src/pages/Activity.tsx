import { AppWindow, Ban, CircleCheck, Clock, Globe, Search, TrendingUp } from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { api, list } from '../api'
import { MotionItem } from '../components/motion'
import NeedChild from '../components/NeedChild'
import { useToast } from '../components/toast'
import { Badge, Button, Card, Empty, ErrorBox, Loading, Tabs } from '../components/ui'
import { dateTime, minutes, today } from '../format'
import { useAction, useLoad } from '../hooks'
import { setDomainRule } from '../rules-api'
import { useSession } from '../session'
import type { DnsEvent, UsageSummary } from '../types'

export default function Activity() {
  const { child } = useSession()
  const [tab, setTab] = useState<'apps' | 'web'>('apps')
  if (!child) return <NeedChild />
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[['apps', 'App usage', AppWindow], ['web', 'Web browsing', Globe]]} />
      {tab === 'apps' ? <AppsUsage childId={child.id} /> : <Web childId={child.id} />}
    </div>
  )
}

function AppsUsage({ childId }: { childId: number }) {
  const [date, setDate] = useState(today())
  const s = useLoad(() => api<UsageSummary>(`/usage/summary/?child=${childId}&date=${date}`), [childId, date])
  const max = Math.max(1, ...(s.data?.apps.map((a) => a.minutes) ?? [1]))

  return (
    <Card
      title="Time per app"
      icon={Clock}
      action={<input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} className="py-1 text-sm" />}
    >
      {s.loading ? <Loading /> : s.error ? <ErrorBox>{s.error}</ErrorBox> : (
        <>
          <p className="mb-4 text-sm text-silver-400">
            Total: <span className="font-semibold text-silver-100">{minutes(s.data!.screen_time.used_minutes)}</span>
            {s.data!.screen_time.limit_minutes != null && <> · limit {minutes(s.data!.screen_time.limit_minutes)}</>}
          </p>
          {s.data!.apps.length === 0 ? <Empty>No usage data for this day.</Empty> : (
            <ul className="space-y-3">
              {s.data!.apps.map((a, i) => (
                <MotionItem key={a.package_name} index={i}>
                  <div className="mb-1 flex justify-between gap-2 text-sm">
                    <span className="truncate">{a.app_label || a.package_name}</span>
                    <span className="shrink-0 font-mono text-silver-400">{minutes(a.minutes)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-edge">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-wine to-wine-light"
                      initial={{ width: 0 }}
                      animate={{ width: `${(a.minutes / max) * 100}%` }}
                      transition={{ duration: 0.6, ease: 'easeOut', delay: Math.min(i, 12) * 0.03 }}
                    />
                  </div>
                </MotionItem>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  )
}

function Web({ childId }: { childId: number }) {
  const [q, setQ] = useState('')
  const [onlyBlocked, setOnlyBlocked] = useState(false)
  const top = useLoad(() => api<{ domain: string; hits: number }[]>(`/dns-events/top-domains/?child=${childId}`), [childId])
  const events = useLoad(
    () => list<DnsEvent>(`/dns-events/?child=${childId}${onlyBlocked ? '&blocked=true' : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    [childId, onlyBlocked, q],
  )
  const act = useAction()
  const toast = useToast()
  const [done, setDone] = useState<Record<string, string>>({})

  const rule = async (domain: string, action: 'allow' | 'block') => {
    const ok = await act.run(async () => {
      await setDomainRule(childId, domain, action)
      setDone((d) => ({ ...d, [domain]: action }))
    })
    if (ok) toast(`${domain} added to the ${action === 'allow' ? 'allow' : 'block'} list successfully`)
  }

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card title="Most visited" icon={TrendingUp} className="lg:col-span-2">
        {top.loading ? <Loading /> : !top.data?.length ? <Empty>No DNS data yet. It will arrive in Phase 3.</Empty> : (
          <ol className="space-y-1.5 text-sm">
            {top.data.slice(0, 20).map((t, i) => (
              <MotionItem key={t.domain} index={i} className="flex justify-between gap-2">
                <span className="truncate">{t.domain}</span>
                <span className="font-mono text-silver-500">{t.hits}</span>
              </MotionItem>
            ))}
          </ol>
        )}
      </Card>
      <Card title="Recent lookups" icon={Globe} className="lg:col-span-3">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <span className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-silver-500" aria-hidden />
            <input placeholder="Search domain…" value={q} onChange={(e) => setQ(e.target.value)} className="w-full py-1.5 pl-9 text-sm" />
          </span>
          <label className="flex items-center gap-2 text-sm text-silver-400">
            <input type="checkbox" checked={onlyBlocked} onChange={(e) => setOnlyBlocked(e.target.checked)} /> Blocked only
          </label>
        </div>
        <ErrorBox>{events.error || act.error}</ErrorBox>
        {events.loading ? <Loading /> : !events.data?.length ? <Empty>No lookups.</Empty> : (
          <ul className="divide-y divide-edge text-sm">
            {events.data.slice(0, 200).map((e, i) => (
              <MotionItem key={e.id} index={i} layout={false} className="flex items-center gap-3 py-2">
                {e.blocked
                  ? <Ban className="h-4 w-4 shrink-0 text-rose" aria-label="Blocked" />
                  : <CircleCheck className="h-4 w-4 shrink-0 text-silver-500" aria-label="Allowed" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate">{e.domain}</p>
                  <p className="text-xs text-silver-500">{dateTime(e.timestamp)}{e.category && ` · ${e.category}`}</p>
                </div>
                {done[e.domain] ? (
                  <Badge tone={done[e.domain] === 'allow' ? 'mint' : 'rose'}>{done[e.domain] === 'allow' ? 'Allowed' : 'Blocked'}</Badge>
                ) : e.blocked ? (
                  <Button className="py-1 text-xs" onClick={() => rule(e.domain, 'allow')} disabled={act.busy}>Allow</Button>
                ) : (
                  <Button className="py-1 text-xs" onClick={() => rule(e.domain, 'block')} disabled={act.busy}>Block</Button>
                )}
              </MotionItem>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
