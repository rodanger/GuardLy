import { AppWindow, Ban, CalendarClock, CircleCheck, Clock, Globe, Hourglass, MonitorSmartphone, Plus, Save, Search, Settings2, ShieldBan, Timer, Trash2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { api, list } from '../api'
import { useConfirm } from '../components/confirm'
import { MotionItem } from '../components/motion'
import NeedChild from '../components/NeedChild'
import { useToast } from '../components/toast'
import { Badge, Button, Card, Empty, ErrorBox, Loading, Tabs, Toggle } from '../components/ui'
import { WEEKDAYS, WEEKDAYS_SHORT } from '../format'
import { useAction, useLoad } from '../hooks'
import { setDomainRule } from '../rules-api'
import { useSession } from '../session'
import type { AppRule, AppStatus, DomainRule, Policy, Schedule, ScreenTimeLimit } from '../types'

type Tab = 'apps' | 'web' | 'time' | 'settings'

export default function Rules() {
  const { child } = useSession()
  const [tab, setTab] = useState<Tab>('apps')
  if (!child) return <NeedChild />
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[['apps', 'Apps', AppWindow], ['web', 'Websites', Globe], ['time', 'Time and schedules', Clock], ['settings', 'Settings', Settings2]]} />
      {tab === 'apps' && <Apps childId={child.id} />}
      {tab === 'web' && <Domains childId={child.id} />}
      {tab === 'time' && <><Limits childId={child.id} /><Schedules childId={child.id} /></>}
      {tab === 'settings' && <Settings childId={child.id} />}
    </div>
  )
}

/* ---------- Apps ---------- */

const STATUS: Record<AppStatus, [string, 'mint' | 'rose' | 'amber']> = {
  allowed: ['Allowed', 'mint'], blocked: ['Blocked', 'rose'], pending: ['Pending', 'amber'],
}
const ORDER: Record<AppStatus, number> = { pending: 0, blocked: 1, allowed: 2 }

function Apps({ childId }: { childId: number }) {
  const rules = useLoad(() => list<AppRule>(`/app-rules/?child=${childId}`), [childId])
  const act = useAction()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [pkg, setPkg] = useState('')

  const patch = (r: AppRule, body: Partial<AppRule>) =>
    act.run(async () => {
      const updated = await api<AppRule>(`/app-rules/${r.id}/`, 'PATCH', body)
      rules.setData((rs) => rs?.map((x) => (x.id === r.id ? updated : x)))
    })

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const name = pkg.trim()
    const ok = await act.run(async () => {
      await api('/app-rules/', 'POST', { child: childId, package_name: name, status: 'blocked' })
      setPkg('')
      await rules.reload()
    })
    if (ok) toast(`${name} was added as blocked successfully`)
  }

  const shown = (rules.data ?? [])
    .filter((r) => !q || `${r.app_label} ${r.package_name}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.app_label || a.package_name).localeCompare(b.app_label || b.package_name))

  return (
    <Card title="Apps" icon={AppWindow} action={
      <span className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-silver-500" aria-hidden />
        <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="w-44 py-1 pl-8 text-sm" />
      </span>
    }>
      <p className="mb-3 text-sm text-silver-500">Newly installed apps show up here automatically. If approval is on, they stay pending until you decide.</p>
      <ErrorBox>{rules.error || act.error}</ErrorBox>
      {rules.loading ? <Loading /> : !shown.length ? <Empty icon={AppWindow}>No apps registered yet.</Empty> : (
        <ul className="divide-y divide-edge">
          <AnimatePresence>
          {shown.map((r, i) => (
            <MotionItem key={r.id} index={i} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-medium">{r.app_label || r.package_name} <Badge tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge></p>
                <p className="truncate font-mono text-xs text-silver-500">{r.package_name}</p>
              </div>
              <select value={r.status} onChange={(e) => patch(r, { status: e.target.value as AppStatus })} disabled={act.busy} className="py-1 text-sm" aria-label="Status">
                <option value="allowed">Allowed</option>
                <option value="blocked">Blocked</option>
                <option value="pending">Pending</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs text-silver-400" title="Own daily limit (minutes)">
                <Timer className="h-4 w-4" aria-label="Daily limit" />
                <input
                  type="number" min={0} placeholder="no limit" defaultValue={r.daily_limit_minutes ?? ''}
                  className="w-24 py-1 text-sm"
                  onBlur={(e) => {
                    const v = e.target.value === '' ? null : Number(e.target.value)
                    if (v !== r.daily_limit_minutes) patch(r, { daily_limit_minutes: v })
                  }}
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-silver-400" title="Available outside schedules too, and not counted toward the limit">
                <input type="checkbox" checked={r.always_allowed} onChange={(e) => patch(r, { always_allowed: e.target.checked })} disabled={act.busy} />
                Always
              </label>
            </MotionItem>
          ))}
          </AnimatePresence>
        </ul>
      )}
      <form onSubmit={add} className="mt-4 flex gap-2">
        <input placeholder="Add package (e.g. com.zhiliaoapp.musically)" value={pkg} onChange={(e) => setPkg(e.target.value)} className="min-w-0 flex-1 text-sm" required />
        <Button disabled={act.busy}><Ban />Block</Button>
      </form>
    </Card>
  )
}

/* ---------- Dominios ---------- */

function Domains({ childId }: { childId: number }) {
  const rules = useLoad(() => list<DomainRule>(`/domain-rules/?child=${childId}`), [childId])
  const act = useAction()
  const toast = useToast()
  const [confirm, confirmDialog] = useConfirm()
  const [domain, setDomain] = useState('')
  const [action, setAction] = useState<'block' | 'allow'>('block')

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const name = domain.trim().toLowerCase()
    const ok = await act.run(async () => {
      await setDomainRule(childId, name, action)
      setDomain('')
      await rules.reload()
    })
    if (ok) toast(`${name} was added to the ${action === 'block' ? 'block' : 'allow'} list successfully`)
  }
  const remove = async (r: DomainRule) => {
    if (!(await confirm({
      title: `Are you sure you want to delete "${r.domain}"?`,
      message: `It will no longer be ${r.action === 'block' ? 'blocked' : 'allowed'} by this rule.`,
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    const ok = await act.run(async () => { await api(`/domain-rules/${r.id}/`, 'DELETE'); await rules.reload() })
    if (ok) toast(`${r.domain} was deleted`, 'deleted')
  }

  const section = (a: 'block' | 'allow') => {
    const items = rules.data?.filter((r) => r.action === a) ?? []
    return (
      <Card title={a === 'block' ? 'Always blocked' : 'Always allowed'} icon={a === 'block' ? ShieldBan : CircleCheck}>
        {!items.length ? <Empty>None.</Empty> : (
          <ul className="divide-y divide-edge text-sm">
            <AnimatePresence>
              {items.map((r, i) => (
                <MotionItem key={r.id} index={i} className="flex items-center justify-between gap-2 py-2">
                  <span className="truncate">{r.domain}</span>
                  <button onClick={() => remove(r)} disabled={act.busy} title="Delete" aria-label={`Delete ${r.domain}`}
                    className="rounded-md p-1.5 text-silver-500 transition-colors hover:bg-rose/10 hover:text-rose disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                </MotionItem>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <Card title="Add website" icon={Plus}>
        <p className="mb-3 text-sm text-silver-500">These rules apply on top of the DNS filter's blocked categories.</p>
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input placeholder="example.com" value={domain} onChange={(e) => setDomain(e.target.value)} className="min-w-0 flex-1" required />
          <select value={action} onChange={(e) => setAction(e.target.value as 'block' | 'allow')}>
            <option value="block">Block</option>
            <option value="allow">Allow</option>
          </select>
          <Button variant="primary" disabled={act.busy}><Plus />Add</Button>
        </form>
        <div className="mt-3"><ErrorBox>{rules.error || act.error}</ErrorBox></div>
      </Card>
      {rules.loading ? <Loading /> : <div className="grid gap-4 md:grid-cols-2">{section('block')}{section('allow')}</div>}
      {confirmDialog}
    </div>
  )
}

/* ---------- Límites diarios ---------- */

function Limits({ childId }: { childId: number }) {
  const limits = useLoad(() => list<ScreenTimeLimit>(`/screen-time-limits/?child=${childId}`), [childId])
  const act = useAction()
  const toast = useToast()
  const [draft, setDraft] = useState<Record<number, string>>({})
  const byDay = new Map(limits.data?.map((l) => [l.weekday, l]))
  const value = (d: number) => draft[d] ?? (byDay.has(d) ? String(byDay.get(d)!.minutes) : '')
  const dirty = Object.keys(draft).length > 0

  const save = async () => {
    const ok = await act.run(async () => {
      for (const [k, v] of Object.entries(draft)) {
        const day = Number(k)
        const cur = byDay.get(day)
        if (v === '') { if (cur) await api(`/screen-time-limits/${cur.id}/`, 'DELETE') }
        else if (cur) await api(`/screen-time-limits/${cur.id}/`, 'PATCH', { minutes: Number(v) })
        else await api('/screen-time-limits/', 'POST', { child: childId, weekday: day, minutes: Number(v) })
      }
      setDraft({})
      await limits.reload()
    })
    if (ok) toast('Screen time limits saved successfully')
  }

  const applyAll = (v: string, days: number[]) => setDraft((d) => ({ ...d, ...Object.fromEntries(days.map((x) => [x, v])) }))

  return (
    <Card title="Daily screen time limit" icon={Hourglass} action={dirty && <Button variant="primary" onClick={save} disabled={act.busy}><Save />Save</Button>}>
      <p className="mb-3 text-sm text-silver-500">Minutes per day. Empty = no limit. Apps marked "Always" don't count.</p>
      {limits.loading ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {WEEKDAYS.map((name, d) => (
              <label key={d} className="rounded-lg border border-edge bg-ink/40 p-2">
                <span className="block text-xs text-silver-500">{name}</span>
                <input type="number" min={0} max={1440} step={15} placeholder="—" value={value(d)}
                  onChange={(e) => setDraft((x) => ({ ...x, [d]: e.target.value }))} className="mt-1 w-full py-1" />
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <Button className="py-1 text-xs" onClick={() => applyAll('120', [0, 1, 2, 3, 4])}>Mon–Fri: 2 h</Button>
            <Button className="py-1 text-xs" onClick={() => applyAll('180', [5, 6])}>Weekend: 3 h</Button>
          </div>
        </>
      )}
      <div className="mt-3"><ErrorBox>{limits.error || act.error}</ErrorBox></div>
    </Card>
  )
}

/* ---------- Horarios ---------- */

function Schedules({ childId }: { childId: number }) {
  const items = useLoad(() => list<Schedule>(`/schedules/?child=${childId}`), [childId])
  const act = useAction()
  const toast = useToast()
  const [confirm, confirmDialog] = useConfirm()
  const [form, setForm] = useState({ name: 'Bedtime', start: '20:30', end: '07:00', weekdays: [0, 1, 2, 3, 4, 5, 6] })

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await act.run(async () => {
      await api('/schedules/', 'POST', { child: childId, ...form })
      await items.reload()
    })
    if (ok) toast(`Schedule "${form.name}" was added successfully`)
  }
  const patch = (s: Schedule, body: Partial<Schedule>) => act.run(async () => { await api(`/schedules/${s.id}/`, 'PATCH', body); await items.reload() })
  const remove = async (s: Schedule) => {
    if (!(await confirm({
      title: `Are you sure you want to delete "${s.name}"?`,
      message: 'The tablet will no longer be locked during this time slot.',
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    const ok = await act.run(async () => { await api(`/schedules/${s.id}/`, 'DELETE'); await items.reload() })
    if (ok) toast(`Schedule "${s.name}" was deleted`, 'deleted')
  }
  const toggleDay = (d: number) => setForm((f) => ({ ...f, weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d].sort() }))

  return (
    <Card title="Lock schedules" icon={CalendarClock} className="mt-5">
      <p className="mb-3 text-sm text-silver-500">During these time slots the tablet is locked, except for apps marked "Always". They can cross midnight.</p>
      <ErrorBox>{items.error || act.error}</ErrorBox>
      {items.loading ? <Loading /> : !items.data?.length ? <Empty icon={CalendarClock}>No schedules.</Empty> : (
        <ul className="divide-y divide-edge">
          <AnimatePresence>
          {items.data.map((s, i) => (
            <MotionItem key={s.id} index={i} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.name}</p>
                <p className="text-sm text-silver-400">
                  <span className="font-mono">{s.start.slice(0, 5)} → {s.end.slice(0, 5)}</span> · {s.weekdays.length === 7 ? 'every day' : s.weekdays.map((d) => WEEKDAYS_SHORT[d]).join(' ')}
                </p>
              </div>
              <Toggle label="" checked={s.enabled} onChange={(v) => patch(s, { enabled: v })} disabled={act.busy} />
              <button onClick={() => remove(s)} disabled={act.busy} title="Delete" aria-label={`Delete ${s.name}`}
                className="rounded-md p-1.5 text-silver-500 transition-colors hover:bg-rose/10 hover:text-rose disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
            </MotionItem>
          ))}
          </AnimatePresence>
        </ul>
      )}
      <form onSubmit={add} className="mt-4 space-y-3 rounded-xl border border-edge bg-ink/30 p-3">
        <div className="flex flex-wrap gap-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="min-w-0 flex-1" required aria-label="Name" />
          <input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} required aria-label="Start" />
          <input type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} required aria-label="End" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {WEEKDAYS_SHORT.map((l, d) => (
            <button type="button" key={d} onClick={() => toggleDay(d)} title={WEEKDAYS[d]}
              className={`h-8 w-8 rounded-full border text-sm ${form.weekdays.includes(d) ? 'border-wine-light/50 bg-wine/35 text-silver-50' : 'border-edge text-silver-500'}`}>{l}</button>
          ))}
          <Button variant="primary" className="ml-auto" disabled={act.busy || !form.weekdays.length}><Plus />Add schedule</Button>
        </div>
      </form>
      {confirmDialog}
    </Card>
  )
}

/* ---------- Ajustes ---------- */

const CATEGORIES: [string, string][] = [
  ['porn', 'Adult content'], ['gambling', 'Gambling'], ['dating', 'Dating'], ['piracy', 'Piracy'],
  ['social-networks', 'Social networks'], ['gaming', 'Online games'], ['video-streaming', 'Video streaming'],
]

function Settings({ childId }: { childId: number }) {
  const p = useLoad(() => list<Policy>(`/policies/?child=${childId}`).then((r) => r[0]), [childId])
  const act = useAction()

  const patch = (body: Partial<Policy>) =>
    act.run(async () => p.setData(await api<Policy>(`/policies/${p.data!.id}/`, 'PATCH', body)))

  if (p.loading) return <Card><Loading /></Card>
  if (!p.data) return <ErrorBox>{p.error || 'Policy not found.'}</ErrorBox>
  const pol = p.data
  const toggleCat = (c: string) =>
    patch({ blocked_categories: pol.blocked_categories.includes(c) ? pol.blocked_categories.filter((x) => x !== c) : [...pol.blocked_categories, c] })

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Device" icon={MonitorSmartphone}>
        <div className="divide-y divide-edge">
          <Toggle label="Approve new apps" hint="Installed apps stay blocked until you approve them." checked={pol.require_app_approval} onChange={(v) => patch({ require_app_approval: v })} disabled={act.busy} />
          <Toggle label="Block external APKs" hint="Apps can only be installed from the Play Store." checked={pol.block_unknown_sources} onChange={(v) => patch({ block_unknown_sources: v })} disabled={act.busy} />
          <Toggle label="Prevent factory reset" checked={pol.block_factory_reset} onChange={(v) => patch({ block_factory_reset: v })} disabled={act.busy} />
          <Toggle label="Prevent safe mode" checked={pol.block_safe_mode} onChange={(v) => patch({ block_safe_mode: v })} disabled={act.busy} />
        </div>
      </Card>
      <Card title="Web filter" icon={Globe}>
        <Toggle label="SafeSearch" hint="Forces safe search on Google, Bing and YouTube." checked={pol.safe_search} onChange={(v) => patch({ safe_search: v })} disabled={act.busy} />
        <p className="mb-2 mt-3 text-sm text-silver-400">Blocked categories</p>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map(([k, label]) => {
            const on = pol.blocked_categories.includes(k)
            return (
              <button key={k} onClick={() => toggleCat(k)} disabled={act.busy}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${on ? 'border-wine-light/50 bg-wine/30 text-silver-50' : 'border-edge text-silver-400 hover:border-silver-600 hover:text-silver-200'}`}>
                {on && <Ban className="h-3.5 w-3.5" aria-hidden />}{label}
              </button>
            )
          })}
        </div>
      </Card>
      <div className="md:col-span-2"><ErrorBox>{act.error}</ErrorBox></div>
    </div>
  )
}
