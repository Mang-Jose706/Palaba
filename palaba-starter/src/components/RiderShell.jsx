import { Link, NavLink } from 'react-router-dom'
import { ArrowLeft, ClipboardList, PackageOpen, Truck } from 'lucide-react'
import Logo from './Logo.jsx'
import { useAuth } from './AuthProvider.jsx'
import { Avatar } from './Sidebar.jsx'
import { cx, focusRing } from './cx.js'

const NAV = [
  { to: '/rider', label: 'Pick up', icon: PackageOpen, end: true },
  { to: '/rider/deliveries', label: 'Delivery', icon: Truck },
]

/**
 * Phone-only frame for rider pages (on a wide screen it stays a centered
 * phone-width column).
 *
 * - With `title` + `back`: back arrow header (Pickup, Delivery, Report, Profile…).
 * - Without: logo header with Report and the rider's name (opens Profile),
 *   plus the bottom tab bar (Pick up, Delivery).
 */
export default function RiderShell({ title, back, children }) {
  const { user } = useAuth()
  const detail = Boolean(title)
  return (
    <div className="min-h-screen bg-[#E9EDEC]">
      <div className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col bg-bg">
        <header className="sticky top-0 z-30 flex min-h-14 items-center gap-2 border-b border-line bg-surface px-4 py-2">
          {detail ? (
            <>
              <Link to={back ?? '/rider'} aria-label="Back" className={cx('-ml-2 grid size-12 place-items-center rounded-control text-navy', focusRing)}>
                <ArrowLeft className="size-5" aria-hidden="true" />
              </Link>
              <h1 className="truncate text-lg font-semibold text-navy">{title}</h1>
            </>
          ) : (
            <>
              <Logo size="sm" />
              <Link
                to="/rider/report"
                className={cx('ml-auto flex min-h-11 items-center gap-1.5 rounded-control px-2.5 text-sm font-semibold text-accent hover:bg-tint', focusRing)}
              >
                <ClipboardList className="size-4.5" aria-hidden="true" />
                Report
              </Link>
              <Link
                to="/rider/account"
                aria-label={`${user?.name ?? 'Rider'}: open profile`}
                className={cx('flex min-h-11 items-center gap-2 rounded-control py-1 pr-1 pl-2 hover:bg-tint', focusRing)}
              >
                <span className="max-w-[110px] truncate text-sm font-semibold text-navy">{user?.name?.split(' ')[0]}</span>
                <Avatar name={user?.name} className="size-8 text-xs" />
              </Link>
            </>
          )}
        </header>

        <main className={cx('flex flex-1 flex-col gap-4 px-4 py-4', !detail && 'pb-24')}>{children}</main>

        {!detail && (
          <nav
            aria-label="Rider"
            className="fixed inset-x-0 bottom-0 z-30 mx-auto flex w-full max-w-[480px] border-t border-line bg-surface px-2 py-1 pb-[max(4px,env(safe-area-inset-bottom))]"
          >
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-control-mobile flex-1 flex-col items-center justify-center gap-0.5 rounded-control text-[11px] font-medium',
                    isActive ? 'text-accent' : 'text-muted',
                    focusRing,
                  )
                }
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>
        )}
      </div>
    </div>
  )
}
