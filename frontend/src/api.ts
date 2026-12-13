import type { Page } from './types'

const ACCESS = 'guardly.access'
const REFRESH = 'guardly.refresh'
const PICTURE = 'guardly.picture' // foto de Google (solo si se entró con Google)

export class ApiError extends Error {
  status: number
  data: unknown
  constructor(status: number, data: unknown) {
    super(formatError(data) || `Error ${status}`)
    this.status = status
    this.data = data
  }
}

/** Convierte errores de DRF ({detail} o {campo: [msgs]}) en un texto legible. */
function formatError(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const d = data as Record<string, unknown>
  if (typeof d.detail === 'string') return d.detail
  return Object.entries(d)
    .map(([k, v]) => `${k === 'non_field_errors' ? '' : k + ': '}${Array.isArray(v) ? v.join(' ') : String(v)}`)
    .join(' · ')
}

let onLogout: (() => void) | null = null
export const setLogoutHandler = (fn: () => void) => { onLogout = fn }

export const isLoggedIn = () => !!localStorage.getItem(REFRESH)

export function logout() {
  localStorage.removeItem(ACCESS)
  localStorage.removeItem(REFRESH)
  localStorage.removeItem(PICTURE)
  window.google?.accounts.id.disableAutoSelect() // tras salir, Google no vuelve a entrar solo
  onLogout?.()
}

export const storedPicture = () => localStorage.getItem(PICTURE) ?? ''

export async function login(username: string, password: string) {
  const r = await fetch('/api/auth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, r.status === 401 ? { detail: 'Incorrect username or password.' } : data)
  localStorage.setItem(ACCESS, data.access)
  localStorage.setItem(REFRESH, data.refresh)
  localStorage.removeItem(PICTURE)
}

/** Métodos de login que ofrece el servidor (público). */
export type AuthConfig = { google_client_id: string | null; github_client_id: string | null }

export async function authConfig(): Promise<AuthConfig> {
  const r = await fetch('/api/auth/config/')
  if (!r.ok) return { google_client_id: null, github_client_id: null }
  return r.json()
}

/** Canjea la credencial (ID token) de Google Identity Services por el JWT del panel. */
export async function loginWithGoogle(credential: string) {
  const r = await fetch('/api/auth/google/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data)
  localStorage.setItem(ACCESS, data.access)
  localStorage.setItem(REFRESH, data.refresh)
  if (data.user?.picture?.startsWith('https://')) localStorage.setItem(PICTURE, data.user.picture)
  else localStorage.removeItem(PICTURE)
}

/** Canjea el `code` que GitHub devuelve a /login/github por el JWT del panel. */
export async function loginWithGitHub(code: string) {
  const r = await fetch('/api/auth/github/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data)
  localStorage.setItem(ACCESS, data.access)
  localStorage.setItem(REFRESH, data.refresh)
  if (data.user?.picture?.startsWith('https://')) localStorage.setItem(PICTURE, data.user.picture)
  else localStorage.removeItem(PICTURE)
}

let refreshing: Promise<boolean> | null = null
function refreshAccess(): Promise<boolean> {
  const refresh = localStorage.getItem(REFRESH)
  if (!refresh) return Promise.resolve(false)
  refreshing ??= fetch('/api/auth/token/refresh/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })
    .then(async (r) => {
      if (!r.ok) return false
      localStorage.setItem(ACCESS, (await r.json()).access)
      return true
    })
    .catch(() => false)
    .finally(() => { refreshing = null })
  return refreshing
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

export async function api<T = unknown>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  const send = () =>
    fetch(`/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem(ACCESS) ?? ''}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  let r = await send()
  if (r.status === 401 && (await refreshAccess())) r = await send()
  if (r.status === 401) {
    logout()
    throw new ApiError(401, { detail: 'Session expired.' })
  }
  const data = r.status === 204 ? undefined : await r.json().catch(() => undefined)
  if (!r.ok) throw new ApiError(r.status, data)
  return data as T
}

/** Lista paginada → array (hasta 500 elementos). */
export async function list<T>(path: string): Promise<T[]> {
  const sep = path.includes('?') ? '&' : '?'
  return (await api<Page<T>>(`${path}${sep}limit=500`)).results
}
