import { useEffect, useRef, useState } from 'react'
import { Menu, X } from 'lucide-react'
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
  const [menuOpen, setMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    const onMouseDown = (event: MouseEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [menuOpen])

  const navClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-medium transition-colors',
      isActive
        ? 'bg-teal-500 text-slate-950'
        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100',
    )

  return (
    <div className="min-h-screen">
      <header
        ref={headerRef}
        className="sticky top-0 z-40 border-b border-slate-800 bg-[#0a1220]/90 backdrop-blur"
      >
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-4 px-4">
          <NavLink
            to="/"
            className="shrink-0 text-lg font-bold tracking-tight"
            aria-label="Fitboii home"
            onClick={() => setMenuOpen(false)}
          >
            <span className="text-slate-100">Fit</span>
            <span className="text-teal-400">boii</span>
          </NavLink>
          <nav aria-label="Main navigation" className="hidden flex-1 items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <button
            ref={menuButtonRef}
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
            className="ml-auto inline-flex size-10 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-slate-100 md:hidden"
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
        {menuOpen && (
          <nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="border-t border-slate-800 md:hidden"
          >
            <div className="mx-auto flex max-w-3xl flex-col gap-1 px-4 py-3">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-teal-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
