import clsx from 'clsx'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { CalendarClock, Inbox, IndianRupee, LayoutGrid, LogOut, Smartphone, Tractor } from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'
import { ROLES } from '../services/auth.js'
import BrandMark from '../components/BrandMark.jsx'
import { api, USE_MOCKS } from '../services/api.js'
import { formatLongDate } from '../services/format.js'
import { AdminContext } from './AdminContext.jsx'

const NAV = [
  { to: '/admin', end: true, label: 'Overview', short: 'Overview', icon: LayoutGrid },
  { to: '/admin/bookings', label: 'Booking requests', short: 'Requests', icon: Inbox, count: 'drafts_to_review' },
  { to: '/admin/schedule', label: 'Schedule', short: 'Schedule', icon: CalendarClock, count: 'queued' },
  { to: '/admin/jobs', label: 'Field jobs', short: 'Jobs', icon: Tractor, count: 'in_field' },
  { to: '/admin/field-operations', label: 'Field operations', short: 'Field ops', icon: Tractor },
  { to: '/admin/billing', label: 'Billing and dues', short: 'Billing', icon: IndianRupee },
]

function CountBubble({ value, active }) {
  if (!value) return null
  return (
    <span
      className={clsx(
        'tabular grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.6875rem] font-bold',
        active ? 'bg-lime text-lime-ink' : 'bg-lime/80 text-lime-ink',
      )}
    >
      {value}
    </span>
  )
}

function useActiveNavIndex() {
  const { pathname } = useLocation()
  return NAV.findIndex(({ to, end }) => pathname === to || (!end && pathname.startsWith(to + '/')))
}

function Sidebar({ counts, user, onSignOut }) {
  const activeIndex = useActiveNavIndex()
  return (
    <aside className="sticky top-0 hidden h-dvh w-[15.5rem] shrink-0 flex-col px-4 pt-6 pb-5 lg:flex">
      <BrandMark className="px-2" />
      <nav aria-label="Office" className="relative mt-10 flex flex-col gap-1">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-11 rounded-full bg-surface shadow-[0_1px_0_rgb(0_0_0/0.03)] motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out"
          style={{ transform: `translateY(calc(var(--spacing) * ${12 * activeIndex}))` }} />
        {NAV.map(({ to, end, label, icon: Icon, count }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              clsx(
                'press group relative flex h-11 items-center gap-3 rounded-full pr-3 pl-1.5 text-[0.875rem] font-medium',
                isActive ? 'text-ink' : 'text-ink-soft hover:bg-paper-deep/70 hover:text-ink',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={clsx(
                    'grid size-8 place-items-center rounded-full transition-colors',
                    isActive ? 'bg-field-900 text-lime' : 'bg-surface/60 text-ink-soft group-hover:text-ink',
                  )}
                >
                  <Icon className="size-4" strokeWidth={1.6} aria-hidden />
                </span>
                <span className="flex-1">{label}</span>
                <CountBubble value={count ? counts?.[count] : 0} active={isActive} />
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-4">
        <div className="px-2">
          <p className="mb-1.5 text-[0.75rem] text-ink-faint">Other screens</p>
          {user.role === 'admin' && <a href="/operator" className="flex h-8 items-center gap-2 text-[0.8125rem] text-ink-soft hover:text-ink">
            <Tractor className="size-3.5" strokeWidth={1.6} aria-hidden /> Operator app
          </a>}
          <a href="/simulator" className="flex h-8 items-center gap-2 text-[0.8125rem] text-ink-soft hover:text-ink">
            <Smartphone className="size-3.5" strokeWidth={1.6} aria-hidden /> Farmer phone simulator
          </a>
        </div>
        <div className="flex items-center gap-3 rounded-full bg-surface/70 p-1.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-field-100 text-[0.75rem] font-bold text-field-800">
            {user.initials}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[0.8125rem] font-semibold">{user.name}</span>
            <span className="block text-[0.75rem] text-ink-soft">{ROLES[user.role].label}</span>
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="press grid size-9 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-paper-deep hover:text-ink"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-4" strokeWidth={1.7} />
          </button>
        </div>
      </div>
    </aside>
  )
}

function MobileTabBar({ counts }) {
  const activeIndex = useActiveNavIndex()
  return (
    <nav
      aria-label="Office"
      className="glass-light fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-between rounded-full p-1.5 shadow-[0_12px_32px_-16px_rgb(19_37_26/0.45)] lg:hidden"
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-1.5">
        <span
          className="block h-full rounded-full bg-field-900 motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out"
          style={{ width: `${100 / NAV.length}%`, transform: `translateX(${Math.max(0, activeIndex) * 100}%)` }}
        />
      </span>
      {NAV.map(({ to, end, short, icon: Icon, count }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            clsx(
              'press relative flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-semibold',
              isActive ? 'text-white' : 'text-ink-soft',
            )
          }
        >
          {({ isActive }) => (
            <>
              <Icon className={clsx('size-[1.125rem]', isActive && 'text-lime')} strokeWidth={1.7} aria-hidden />
              {short}
              {count && counts?.[count] ? (
                <span className="tabular absolute top-1 right-[calc(50%-1.25rem)] grid h-4 min-w-4 place-items-center rounded-full bg-lime px-1 text-[0.625rem] font-bold text-lime-ink">
                  {counts[count]}
                </span>
              ) : null}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

export default function AdminLayout() {
  const [counts, setCounts] = useState(null)
  const { pathname } = useLocation()
  const { user, signOut } = useAuth()

  const refreshCounts = useCallback(async () => {
    try {
      const report = await api.dashboard('day')
      setCounts(report.counts)
    } catch {
      // Nav badges are a convenience; pages show their own errors.
    }
  }, [])

  useEffect(() => {
    refreshCounts()
  }, [refreshCounts])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])

  const value = useMemo(() => ({ counts, refreshCounts, staff: user }), [counts, refreshCounts, user])

  return (
    <AdminContext.Provider value={value}>
      <div className="flex min-h-dvh">
        <Sidebar counts={counts} user={user} onSignOut={signOut} />
        <div className="min-w-0 flex-1 lg:py-3 lg:pr-3">
          <div className="min-h-full lg:rounded-[calc(var(--radius-panel)+6px)] lg:bg-paper-deep/55 lg:p-2">
            <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-6 lg:px-6 lg:pt-4">
              <BrandMark className="lg:hidden" />
              <p className="hidden text-[0.875rem] text-ink-soft lg:block">{formatLongDate()}</p>
              <div className="flex items-center gap-2">
              {USE_MOCKS ? (
                <span
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface px-3 text-[0.75rem] font-medium text-ink-soft"
                  title="VITE_USE_MOCKS is on: responses come from src/services/mock"
                >
                  <span className="size-1.5 rounded-full bg-amber" aria-hidden />
                  Sample data
                </span>
              ) : null}
                <button
                  type="button"
                  onClick={signOut}
                  className="press flex h-9 items-center gap-2 rounded-full bg-surface pr-3 pl-1 lg:hidden"
                  aria-label={`Sign out ${user.name}`}
                >
                  <span className="grid size-7 place-items-center rounded-full bg-field-100 text-[0.6875rem] font-bold text-field-800">{user.initials}</span>
                  <LogOut className="size-3.5 text-ink-soft" aria-hidden />
                </button>
              </div>
            </header>
            {user.accountRole === 'owner' && (
              <div className="px-4 pt-2 sm:px-6"><Link className="text-sm font-semibold text-field-600 hover:underline" to="/admin/accounts">Manage accounts</Link></div>
            )}
            <main className="px-4 pt-3 pb-32 sm:px-6 lg:pb-8">
              <Outlet />
            </main>
          </div>
        </div>
        <MobileTabBar counts={counts} />
      </div>
    </AdminContext.Provider>
  )
}
