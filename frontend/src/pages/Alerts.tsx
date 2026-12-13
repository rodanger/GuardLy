import { Ban, Inbox, BellOff, CheckCheck, Check, Globe, Info, Package, ShieldAlert, TimerOff, WifiOff, X, type LucideIcon } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { api, list } from '../api'
import { MotionItem } from '../components/motion'
import NeedChild from '../components/NeedChild'
import { Badge, Button, Card, Empty, ErrorBox, Loading, Tabs, type Tone } from '../components/ui'
import { dateTime } from '../format'
import { useAction, useLoad } from '../hooks'
import { useSession } from '../session'
import type { Alert, AlertKind } from '../types'

const KIND: Record<AlertKind, [string, Tone, LucideIcon]> = {
  app_approval: ['New app', 'amber', Package],
  domain_blocked: ['Blocked site', 'violet', Globe],
  limit_reached: ['Limit', 'wine', TimerOff],
  tamper: ['Tampering', 'rose', ShieldAlert],
  device_offline: ['Offline', 'silver', WifiOff],
  info: ['Info', 'silver', Info],
}
const ICON_BG: Record<Tone, string> = {
  amber: 'bg-amber/10 text-amber', violet: 'bg-violet/10 text-violet', wine: 'bg-wine/25 text-wine-light',
  rose: 'bg-rose/10 text-rose', silver: 'bg-raised text-silver-400', mint: 'bg-mint/10 text-mint',
}

export default function Alerts() {
  const { child } = useSession()
  const [filter, setFilter] = useState<'open' | 'all'>('open')
  const alerts = useLoad(
    () => (child ? list<Alert>(`/alerts/?child=${child.id}${filter === 'open' ? '&open=true' : ''}`) : Promise.resolve([])),
    [child?.id, filter],
    30_000,
  )
  const act = useAction()
  if (!child) return <NeedChild />

  const readAll = () => act.run(async () => { await api('/alerts/read-all/', 'POST'); await alerts.reload() })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={filter} onChange={setFilter} items={[['open', 'Pending', Inbox], ['all', 'All', CheckCheck]]} />
        <Button onClick={readAll} disabled={act.busy}><CheckCheck />Mark all as read</Button>
      </div>
      <ErrorBox>{alerts.error || act.error}</ErrorBox>
      {alerts.loading ? <Loading /> : !alerts.data?.length ? <Card><Empty icon={BellOff}>{filter === 'open' ? 'No pending alerts' : 'No alerts'}</Empty></Card> : (
        <ul className="space-y-3">
          <AnimatePresence>
            {alerts.data.map((a, i) => <AlertRow key={a.id} index={i} alert={a} onDone={alerts.reload} />)}
          </AnimatePresence>
        </ul>
      )}
    </div>
  )
}

function AlertRow({ alert: a, index, onDone }: { alert: Alert; index: number; onDone: () => void }) {
  const act = useAction()
  const [label, tone, Icon] = KIND[a.kind] ?? KIND.info
  const decidable = a.kind === 'app_approval' || a.kind === 'domain_blocked'
  const resolve = (decision: 'allow' | 'block' | 'dismiss') =>
    act.run(async () => { await api(`/alerts/${a.id}/resolve/`, 'POST', { decision }); onDone() })

  return (
    <MotionItem index={index} className={`rounded-xl border bg-panel/90 p-4 transition-colors ${a.is_read ? 'border-edge' : 'border-wine-light/35'}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${ICON_BG[tone]}`} aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tone}>{label}</Badge>
            <span className="text-xs text-silver-500">{dateTime(a.created_at)}</span>
          </div>
          <p className="mt-1 font-medium">{a.title}</p>
          {a.message && <p className="text-sm text-silver-400">{a.message}</p>}
          {a.resolved_at ? (
            <p className="mt-2 text-xs text-silver-500">
              Resolved: {{ allow: 'allowed', block: 'blocked', dismiss: 'dismissed' }[a.resolution] ?? a.resolution}
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {decidable && <>
                <Button variant="success" onClick={() => resolve('allow')} disabled={act.busy}><Check />Allow</Button>
                <Button variant="primary" onClick={() => resolve('block')} disabled={act.busy}><Ban />Keep blocked</Button>
              </>}
              <Button onClick={() => resolve('dismiss')} disabled={act.busy}><X />Dismiss</Button>
            </div>
          )}
          <div className="mt-2"><ErrorBox>{act.error}</ErrorBox></div>
        </div>
      </div>
    </MotionItem>
  )
}
