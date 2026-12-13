import { LockKeyhole, UserRound } from 'lucide-react'
import { motion, useAnimate } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { authConfig, login, loginWithGoogle } from '../api'
import AnimatedLogo from '../components/AnimatedLogo'
import ThemeToggle from '../components/ThemeToggle'
import { Button, ErrorBox } from '../components/ui'
import { useTheme } from '../theme'

const GIS_SRC = 'https://accounts.google.com/gsi/client?hl=en'

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scope, animate] = useAnimate<HTMLFormElement>()

  const fail = (err: unknown) => {
    setError((err as Error).message)
    animate(scope.current, { x: [0, -10, 10, -6, 6, 0] }, { duration: 0.4 })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(username, password)
      onLogin()
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  const onGoogle = async (credential: string) => {
    setBusy(true)
    setError('')
    try {
      await loginWithGoogle(credential)
      onLogin()
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative grid min-h-dvh place-items-center px-4 py-10">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <motion.form
        ref={scope}
        onSubmit={submit}
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-sm space-y-5 rounded-2xl border border-edge bg-panel/90 p-7 shadow-2xl shadow-black/40"
      >
        <div className="text-center">
          <AnimatedLogo busy={busy} />
          <motion.h1
            className="text-xl font-semibold tracking-tight text-silver-50"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.3, ease: 'easeOut' }}
          >
            GuardLy
          </motion.h1>
          <motion.p
            className="text-sm text-silver-500"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.3, ease: 'easeOut' }}
          >
            Sign in to the parental control dashboard
          </motion.p>
        </div>

        <GoogleButton onCredential={onGoogle} />

        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-silver-300">Username</span>
          <span className="relative block">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-silver-500" aria-hidden />
            <input className="w-full pl-9" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
          </span>
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-silver-300">Password</span>
          <span className="relative block">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-silver-500" aria-hidden />
            <input className="w-full pl-9" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </span>
        </label>
        <ErrorBox>{error}</ErrorBox>
        <Button variant="primary" className="w-full py-2.5" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </motion.form>
    </div>
  )
}

/** Botón oficial de Google (Identity Services). Solo aparece si el servidor tiene GOOGLE_OAUTH_CLIENT_ID. */
function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const [clientId, setClientId] = useState<string | null>(null)
  const target = useRef<HTMLDivElement>(null)
  const callback = useRef(onCredential)
  const theme = useTheme()
  useEffect(() => { callback.current = onCredential })

  useEffect(() => {
    authConfig().then((c) => setClientId(c.google_client_id)).catch(() => {})
  }, [])

  useEffect(() => {
    if (!clientId) return
    const render = () => {
      if (!window.google || !target.current) return
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (r) => callback.current(r.credential),
        ux_mode: 'popup',
        cancel_on_tap_outside: true,
      })
      window.google.accounts.id.renderButton(target.current, {
        theme: theme === 'light' ? 'outline' : 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'en', width: 300,
      })
    }
    if (window.google) return render()
    let script = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`)
    if (!script) {
      script = Object.assign(document.createElement('script'), { src: GIS_SRC, async: true, defer: true })
      document.head.appendChild(script)
    }
    script.addEventListener('load', render)
    return () => script.removeEventListener('load', render)
  }, [clientId, theme])

  if (!clientId) return null
  return (
    <>
      <div className="flex justify-center"><div ref={target} className="min-h-10" /></div>
      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-silver-600">
        <span className="h-px flex-1 bg-edge" /> or with username <span className="h-px flex-1 bg-edge" />
      </div>
    </>
  )
}
