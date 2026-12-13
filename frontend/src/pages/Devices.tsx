import { KeyRound, Link2, Plus, Tablet, Trash2, UserRound, Users } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { api, list } from '../api'
import { MotionItem } from '../components/motion'
import { useConfirm } from '../components/confirm'
import { useToast } from '../components/toast'
import { Badge, Button, Card, Empty, ErrorBox, Loading } from '../components/ui'
import { ago } from '../format'
import { useAction, useLoad } from '../hooks'
import { useSession } from '../session'
import type { Child, Device } from '../types'

export default function Devices() {
  const { children, reloadChildren, setChildId } = useSession()
  const devices = useLoad(() => list<Device>('/devices/'), [], 15_000)
  const act = useAction()
  const [childName, setChildName] = useState('')
  const [devName, setDevName] = useState('Tablet')
  const [devChild, setDevChild] = useState<number | ''>('')
  const [codes, setCodes] = useState<Record<number, { code: string; expires_at: string }>>({})
  const [confirm, confirmDialog] = useConfirm()
  const toast = useToast()

  const addChild = async (e: FormEvent) => {
    e.preventDefault()
    const name = childName.trim()
    const ok = await act.run(async () => {
      const c = await api<{ id: number }>('/children/', 'POST', { name })
      setChildName('')
      await reloadChildren()
      setChildId(c.id)
    })
    if (ok) toast(`${name} was added successfully`)
  }

  const addDevice = async (e: FormEvent) => {
    e.preventDefault()
    const child = devChild || children[0]?.id
    if (!child) return
    const name = devName.trim()
    const ok = await act.run(async () => {
      const d = await api<Device>('/devices/', 'POST', { child, name })
      await genCode(d.id)
      await devices.reload()
    })
    if (ok) toast(`${name} was added successfully`)
  }

  const genCode = async (id: number) => {
    const c = await api<{ code: string; expires_at: string }>(`/devices/${id}/enrollment-code/`, 'POST')
    setCodes((x) => ({ ...x, [id]: c }))
  }

  const relink = async (d: Device) => {
    if (d.is_enrolled && !(await confirm({
      title: `Unlink "${d.name}"?`,
      message: 'The agent will stop working until you enter the new code.',
      confirmLabel: 'Unlink',
      danger: true,
    }))) return
    act.run(async () => { await genCode(d.id); await devices.reload() })
  }

  const remove = async (d: Device) => {
    if (!(await confirm({
      title: `Are you sure you want to delete "${d.name}"?`,
      message: 'All of its history will be deleted too. This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    const ok = await act.run(async () => { await api(`/devices/${d.id}/`, 'DELETE'); await devices.reload() })
    if (ok) toast(`${d.name} was deleted`, 'deleted')
  }

  const removeChild = async (c: Child) => {
    const owned = devices.data?.filter((d) => d.child === c.id).length ?? 0
    if (!(await confirm({
      title: `Are you sure you want to delete "${c.name}"?`,
      message: `This also deletes ${owned ? `their ${owned} device${owned > 1 ? 's' : ''}, ` : ''}rules, activity and alerts. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    const ok = await act.run(async () => {
      await api(`/children/${c.id}/`, 'DELETE')
      await Promise.all([reloadChildren(), devices.reload()])
    })
    if (ok) toast(`${c.name} was deleted`, 'deleted')
  }

  const childName_ = (id: number) => children.find((c) => c.id === id)?.name ?? '—'

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4">
        <Card title="Children" icon={Users}>
          {children.length ? (
            <ul className="mb-3 space-y-1 text-sm">
              <AnimatePresence>{children.map((c, i) => (
                <MotionItem key={c.id} index={i} className="group flex items-center gap-2 rounded-lg py-1 pl-1 text-silver-200 hover:bg-raised/60">
                  <UserRound className="h-4 w-4 text-wine-light" aria-hidden />
                  <span className="flex-1 truncate">{c.name}</span>
                  <button onClick={() => removeChild(c)} disabled={act.busy} aria-label={`Delete ${c.name}`} title="Delete"
                    className="rounded-md p-1.5 text-silver-500 transition-colors hover:bg-rose/10 hover:text-rose disabled:opacity-50">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </MotionItem>
              ))}</AnimatePresence>
            </ul>
          ) : <p className="mb-3 text-sm text-silver-500">First, add who you are going to supervise.</p>}
          <form onSubmit={addChild} className="flex gap-2">
            <input placeholder="Name" value={childName} onChange={(e) => setChildName(e.target.value)} className="min-w-0 flex-1" required />
            <Button variant={children.length ? 'ghost' : 'primary'} disabled={act.busy}><Plus />Add</Button>
          </form>
        </Card>

        {children.length > 0 && (
          <Card title="New device" icon={Plus}>
            <form onSubmit={addDevice} className="space-y-2">
              <input placeholder="Name (e.g. Tablet)" value={devName} onChange={(e) => setDevName(e.target.value)} className="w-full" required />
              {children.length > 1 && (
                <select value={devChild} onChange={(e) => setDevChild(Number(e.target.value))} className="w-full" required>
                  <option value="">Whose is it?</option>
                  {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
              <Button variant="primary" className="w-full" disabled={act.busy}><KeyRound />Create and get code</Button>
            </form>
          </Card>
        )}
        <ErrorBox>{act.error}</ErrorBox>
      </div>

      <div className="space-y-4 lg:col-span-2">
        {devices.loading ? <Card><Loading /></Card> : devices.error ? <ErrorBox>{devices.error}</ErrorBox> : !devices.data?.length ? (
          <Card><Empty icon={Tablet}>No devices yet.</Empty></Card>
        ) : <AnimatePresence>{devices.data.map((d) => (
          <Card key={d.id} layout="position" exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <Tablet className="h-4 w-4 text-silver-400" aria-hidden />{d.name}
                  {d.is_enrolled ? <Badge tone="mint">Linked</Badge> : <Badge tone="amber">Not linked</Badge>}
                  {d.is_enrolled && !d.is_device_owner && <Badge tone="rose">Not Device Owner</Badge>}
                </p>
                <p className="mt-1 text-xs text-silver-500">
                  {childName_(d.child)} · {d.model || 'unknown model'}{d.agent_version && ` · agent ${d.agent_version}`} · seen {ago(d.last_seen)}
                </p>
              </div>
              <div className="flex gap-2">
                <Button className="py-1 text-xs" onClick={() => relink(d)} disabled={act.busy}><Link2 />{d.is_enrolled ? 'Relink' : 'New code'}</Button>
                <Button className="py-1 text-xs hover:border-rose/50 hover:text-rose" onClick={() => remove(d)} disabled={act.busy} aria-label={`Delete ${d.name}`}><Trash2 />Delete</Button>
              </div>
            </div>
            <AnimatePresence>
            {codes[d.id] && !d.is_enrolled && (
              <motion.div
                className="mt-4 rounded-xl border border-wine-light/30 bg-wine/15 p-5 text-center"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              >
                <p className="text-sm text-silver-400">Enter this code in the GuardLy app on the tablet</p>
                <p className="my-2 font-mono text-3xl font-semibold tracking-[0.3em] text-silver-50">{codes[d.id].code}</p>
                <p className="text-xs text-silver-500">Expires {ago(codes[d.id].expires_at)}</p>
              </motion.div>
            )}
            </AnimatePresence>
          </Card>
        ))}</AnimatePresence>}
      </div>
      {confirmDialog}
    </div>
  )
}
