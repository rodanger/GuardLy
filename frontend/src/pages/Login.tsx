import { LockKeyhole, UserRound } from 'lucide-react'
import { motion, useAnimate } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { authConfig, login, loginWithGitHub, loginWithGoogle, type AuthConfig } from '../api'
import AnimatedLogo from '../components/AnimatedLogo'
import ThemeToggle from '../components/ThemeToggle'
import { Button, ErrorBox } from '../components/ui'
import { useTheme } from '../theme'

const GIS_SRC = 'https://accounts.google.com/gsi/client?hl=en'
const GITHUB_STATE = 'guardly.github_state'
const GITHUB_CALLBACK = '/login/github'
// El `code` de GitHub es de un solo uso: StrictMode monta dos veces en desarrollo.
let githubCallbackHandled = false

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scope, animate] = useAnimate<HTMLFormElement>()
  const [config, setConfig] = useState<AuthConfig | null>(null)

  useEffect(() => {
    authConfig().then(setConfig).catch(() => {})
  }, [])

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

  // Vuelta de GitHub: /login/github?code=…&state=…
  useEffect(() => {
    if (window.location.pathname !== GITHUB_CALLBACK || githubCallbackHandled) return
    githubCallbackHandled = true
    const params = new URLSearchParams(window.location.search)
    const expected = sessionStorage.getItem(GITHUB_STATE)
    sessionStorage.removeItem(GITHUB_STATE)
    window.history.replaceState(null, '', '/') // el code no se queda en la barra ni en el historial
    const code = params.get('code')
    if (params.get('error')) return fail(new Error('GitHub sign-in was cancelled.'))
    // state distinto = la vuelta no la inició este navegador (CSRF): no se canjea el code.
    if (!code || !expected || params.get('state') !== expected) return fail(new Error('GitHub sign-in could not be verified. Try again.'))
    setBusy(true)
    loginWithGitHub(code)
      .then(onLogin)
      .catch(fail)
      .finally(() => setBusy(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hasOAuth = !!(config?.google_client_id || config?.github_client_id)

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

        {config?.google_client_id && <GoogleButton clientId={config.google_client_id} onCredential={onGoogle} />}
        {config?.github_client_id && <GitHubButton clientId={config.github_client_id} disabled={busy} />}
        {hasOAuth && (
          <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-silver-600">
            <span className="h-px flex-1 bg-edge" /> or with username <span className="h-px flex-1 bg-edge" />
          </div>
        )}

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
function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const target = useRef<HTMLDivElement>(null)
  const callback = useRef(onCredential)
  const theme = useTheme()
  useEffect(() => { callback.current = onCredential })

  useEffect(() => {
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

  return <div className="flex justify-center"><div ref={target} className="min-h-10" /></div>
}

/** Login con GitHub (OAuth App). Solo aparece si el servidor tiene client ID y secret de GitHub. */
function GitHubButton({ clientId, disabled }: { clientId: string; disabled: boolean }) {
  const start = () => {
    const state = crypto.randomUUID()
    sessionStorage.setItem(GITHUB_STATE, state)
    const url = new URL('https://github.com/login/oauth/authorize')
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: window.location.origin + GITHUB_CALLBACK,
      scope: 'user:email', // solo para leer los emails verificados
      state,
      allow_signup: 'false',
    }).toString()
    window.location.assign(url)
  }

  return (
    <div className="flex justify-center">
      <button
        type="button"
        onClick={start}
        disabled={disabled}
        className="inline-flex h-10 w-[300px] items-center justify-center gap-2.5 rounded-full border border-edge bg-silver-50 text-sm font-medium text-neutral-900 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <svg viewBox="0 0 16 16" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
        </svg>
        Continue with GitHub
      </button>
    </div>
  )
}
