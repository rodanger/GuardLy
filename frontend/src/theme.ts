import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'
const KEY = 'guardly.theme'
const listeners = new Set<() => void>()

/** El tema lo fija index.html antes de cargar React (data-theme en <html>). */
export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#eceef2' : '#0e0f11')
  try { localStorage.setItem(KEY, t) } catch { /* modo privado: solo para esta sesión */ }
  listeners.forEach((l) => l())
}

export function useTheme(): Theme {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, getTheme)
}
