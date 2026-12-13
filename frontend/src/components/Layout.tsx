import { Activity as ActivityIcon, BarChart3, Bell, LayoutDashboard, ShieldCheck, Tablet, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { NavLink, useLocation, useOutlet } from 'react-router-dom'
import { api } from '../api'
import { useLoad } from '../hooks'
import { useSession } from '../session'
import type { Alert, Page } from '../types'
import { page, spring } from './motion-presets'
import AnimatedLogo from './AnimatedLogo'
import ChildCards from './ChildCards'
import ThemeToggle from './ThemeToggle'
import UserMenu from './UserMenu'

const NAV: [string, string, LucideIcon][] = [
  ['/', 'Home', LayoutDashboard],
  ['/statistics', 'Statistics', BarChart3],
  ['/alerts', 'Alerts', Bell],
  ['/activity', 'Activity', ActivityIcon],
  ['/rules', 'Rules', ShieldCheck],
  ['/devices', 'Devices', Tablet],
]

const TITLES: Record<string, [string, string]> = {
  '/': ['Overview', "Today's status at a glance"],
  '/statistics': ['Statistics', 'Usage trends, recurring sites and browsing history'],
  '/alerts': ['Alerts', 'What needs your attention'],
  '/activity': ['Activity', 'App usage and web browsing'],
  '/rules': ['Rules', 'Apps, websites, schedules and settings'],
  '/devices': ['Devices', 'Children and linked tablets'],
}

export default function Layout() {
  const { child } = useSession()
  const { pathname } = useLocation()
  const [title, subtitle] = TITLES[pathname] ?? TITLES['/']
  const { data: unread } = useLoad(
    () => (child ? api<Page<Alert>>(`/alerts/?child=${child.id}&open=true&limit=1`).then((p) => p.count) : Promise.resolve(0)),
    [child?.id],
    30_000,
  )

  return (
    <div className="flex min-h-dvh">
      {/* Barra lateral (escritorio) */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-edge bg-panel/50 px-3 py-5 md:flex">
        <div className="px-2"><Brand /></div>
        <p className="mb-2 mt-8 px-3 text-[11px] font-semibold uppercase tracking-wider text-silver-600">Dashboard</p>
        <nav className="flex flex-col gap-0.5">
          {NAV.map(([to, label, Icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${isActive ? 'text-silver-50' : 'text-silver-400 hover:bg-raised/70 hover:text-silver-200'}`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span layoutId="nav-side" className="absolute inset-0 rounded-lg border border-wine-light/25 bg-wine/30" transition={spring}>
                      <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-wine-light" />
                    </motion.span>
                  )}
                  <Icon className={`relative h-[18px] w-[18px] ${isActive ? 'text-wine-light' : ''}`} aria-hidden />
                  <span className="relative">{label}</span>
                  {to === '/alerts' && (
                    <AnimatePresence>
                      {!!unread && (
                        <motion.span
                          initial={{ scale: 0.5, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.5, opacity: 0 }}
                          transition={spring}
                          className="relative ml-auto min-w-5 rounded-full bg-wine px-1.5 text-center text-xs font-semibold text-white"
                        >
                          {unread}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <p className="mt-auto px-3 text-[11px] text-silver-600">GuardLy · parental control</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-edge bg-ink/85 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
            <div className="md:hidden"><Brand compact /></div>
            <div className="hidden min-w-0 md:block">
              <h1 className="text-lg font-semibold tracking-tight text-silver-50">{title}</h1>
              <p className="text-xs text-silver-500">{subtitle}</p>
            </div>
            <div className="ml-auto flex items-center gap-3">
              <ThemeToggle />
              <span className="h-6 w-px bg-edge" aria-hidden />
              <UserMenu />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:pb-10">
          <div className="mb-5 md:hidden">
            <h1 className="text-lg font-semibold text-silver-50">{title}</h1>
            <p className="text-xs text-silver-500">{subtitle}</p>
          </div>
          {pathname !== '/devices' && <ChildCards />}
          <AnimatedOutlet />
        </main>
      </div>

      {/* Barra inferior (móvil) */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-edge bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map(([to, label, Icon]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => `relative flex flex-col items-center gap-1 py-2 text-[11px] font-medium transition-colors ${isActive ? 'text-silver-50' : 'text-silver-500'}`}
          >
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="nav-bottom" className="absolute inset-x-[25%] top-0 h-0.5 rounded-full bg-wine-light" transition={spring} />}
                <Icon className={`h-5 w-5 ${isActive ? 'text-wine-light' : ''}`} aria-hidden />
                {label}
                <AnimatePresence>
                  {to === '/alerts' && !!unread && (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      transition={spring}
                      className="absolute right-[24%] top-1.5 h-2 w-2 rounded-full bg-wine-light"
                    />
                  )}
                </AnimatePresence>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

/** Outlet con transición: useOutlet() congela la página saliente mientras hace su animación de salida. */
function AnimatedOutlet() {
  const location = useLocation()
  const outlet = useOutlet()
  return (
    <AnimatePresence mode="wait">
      <motion.div key={location.pathname} variants={page} initial="hidden" animate="show" exit="exit">
        {outlet}
      </motion.div>
    </AnimatePresence>
  )
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <AnimatedLogo size={36} className="" />
      {!compact && (
        <span className="leading-tight">
          <span className="block font-semibold tracking-tight text-silver-50">GuardLy</span>
          <span className="block text-[11px] text-silver-500">Parental control</span>
        </span>
      )}
    </div>
  )
}
