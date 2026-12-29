import { NavLink, Outlet } from 'react-router-dom'
import { cn } from '@/lib/utils'

const NAV_ITEMS = [
  { to: '/', label: 'Log', end: true },
  { to: '/history', label: 'History', end: false },
  { to: '/daily', label: 'Daily', end: false },
  { to: '/progress', label: 'Progress', end: false },
  { to: '/account', label: 'Me', end: false },
]

export function AppShell() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#0a1220]/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-4 px-4">
          <NavLink
            to="/"
            className="shrink-0 text-lg font-bold tracking-tight"
            aria-label="Fitboii home"
          >
            <span className="text-slate-100">Fit</span>
            <span className="text-teal-400">boii</span>
          </NavLink>
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-teal-500 text-slate-950'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
