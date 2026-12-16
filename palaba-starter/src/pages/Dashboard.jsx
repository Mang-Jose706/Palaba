import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { PackageCheck, Play, Plus, Scale, Search, Truck, WashingMachine } from 'lucide-react'
import Button from '../components/Button.jsx'
import Input from '../components/Input.jsx'
import Tabs from '../components/Tabs.jsx'
import OrderRow, { OrderList } from '../components/OrderRow.jsx'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import OrderDialogs, { dialogForAction } from '../dialogs/OrderDialogs.jsx'
import SetupChecklist from '../components/SetupChecklist.jsx'
import AttentionButton from '../components/AttentionButton.jsx'
import ActionNotice, { useMarkReady } from '../components/ActionNotice.jsx'
import { getDashboardSummary, getSettings, getSlots, listOrders } from '../api/index.js'
import { toDateKey } from '../utils/format.js'
import { isOverdue, isWeighed } from '../utils/orderRules.js'
import { cx, focusRing, pageShell } from '../components/cx.js'

// Dashboard tabs (CLAUDE.md "Dashboard behavior").
const TABS = [
  {
    id: 'to_weigh',
    label: 'To weigh',
    icon: Scale,
    shortLabel: 'Weigh',
    statuses: ['received'],
    test: (o) => !isWeighed(o),
  },
  {
    id: 'to_start',
    label: 'To start',
    icon: Play,
    shortLabel: 'Start',
    statuses: ['received'],
    test: (o) => isWeighed(o),
  },
  {
    id: 'processing',
    label: 'Processing',
    icon: WashingMachine,
    shortLabel: 'Washing',
    statuses: ['in_progress'],
  },
  {
    id: 'ready',
    label: 'Ready',
    icon: PackageCheck,
    shortLabel: 'Ready',
    statuses: ['ready'],
  },
  {
    id: 'on_the_way',
    label: 'On the way',
    icon: Truck,
    shortLabel: 'Trips',
    statuses: ['pickup_scheduled', 'picked_up', 'out_for_delivery'],
  },
]

const ACTIVE_STATUSES = [...new Set(TABS.flatMap((t) => t.statuses))]
const inTab = (t, o) => t.statuses.includes(o.status) && (!t.test || t.test(o))

/**
 * The Dashboard's headline: today's washing slots (the shop's daily capacity),
 * e.g. "17 slots left today · 13 of 30 booked", with a bar.
 */
/** The next 7 days, today first: [{ key: "2026-12-15", day: "Tue", date: 15 }] */
function weekDays(from = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(from)
    d.setDate(d.getDate() + i)
    return { key: toDateKey(d), day: i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' }), date: d.getDate() }
  })
}

/** Small week calendar of washing slots: one column per day, slots left and a bar. */
function WeekSlots({ week, slots }) {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {week.map((d, i) => {
        const s = slots?.find((x) => x.date === d.key)
        const full = s?.capacity > 0 && s.left === 0
        const pct = s?.capacity ? Math.min(100, Math.round((s.used / s.capacity) * 100)) : 0
        return (
          <div
            key={d.key}
            className={cx('flex flex-col items-center gap-1 rounded-control px-1 py-2 text-center', i === 0 ? 'bg-tint ring-1 ring-accent/40' : 'bg-bg')}
          >
            <span className="text-[11px] font-medium text-muted">{d.day}</span>
            <span className="text-base leading-none font-semibold text-navy">{d.date}</span>
            <span className={cx('text-[13px] leading-none font-bold', full ? 'text-danger-fg' : 'text-navy')}>
              {!s ? '…' : !s.capacity ? '–' : full ? 'Full' : s.left}
            </span>
            <span className="h-1 w-full overflow-hidden rounded-full bg-[#E3E8F0]" role="presentation">
              <span className={cx('block h-full rounded-full', full ? 'bg-danger-fg' : 'bg-accent')} style={{ width: `${pct}%` }} />
            </span>
          </div>
        )
      })}
    </div>
  )
}

function TodaySlots() {
  const week = useMemo(() => weekDays(), [])
  const slots = useApiData(() => getSlots(week.map((d) => d.key)), [week])
  const [open, setOpen] = useState(false)
  const s = slots.data?.[0]
  if (!s) return <h1 className="text-2xl font-bold tracking-tight text-navy">Slots today</h1>
  if (!s.capacity) return <h1 className="text-2xl font-bold tracking-tight text-navy">No slot limit today</h1>
  const pct = Math.min(100, Math.round((s.used / s.capacity) * 100))
  const full = s.left === 0
  return (
    // Hover, focus or tap the slots box: a small week calendar of slots left opens under it.
    <div
      className="relative min-w-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-controls="week-slots"
        aria-label={`${full ? 'No' : s.left} slots left today, ${s.used} of ${s.capacity} booked. Show this week's slots.`}
        onClick={() => setOpen((v) => !v)}
        className={cx('-m-2 flex cursor-default flex-col gap-1.5 rounded-control p-2 transition-colors hover:bg-tint', focusRing)}
      >
        <h1 className="flex items-baseline gap-2 text-navy">
          <span className={cx('text-4xl leading-none font-bold tracking-tight', full && 'text-danger-fg')}>{full ? 'Full' : s.left}</span>
          <span className="text-lg font-semibold">{full ? 'no slots left today' : `${s.left === 1 ? 'slot' : 'slots'} left today`}</span>
        </h1>
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-40 overflow-hidden rounded-full bg-[#EEF2F7] md:w-56" role="presentation">
            <span className={cx('block h-full rounded-full', full ? 'bg-danger-fg' : 'bg-accent')} style={{ width: `${pct}%` }} />
          </span>
          <span className="text-sm whitespace-nowrap text-muted">
            {s.used} of {s.capacity} booked
          </span>
          {s.temp > 0 && (
            <span className="rounded-full bg-warning-bg px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-warning-fg">+{s.temp} in temporary slot</span>
          )}
        </div>
      </div>
      {open && (
        <div
          id="week-slots"
          role="dialog"
          aria-label="Slots left this week"
          className="absolute top-full left-0 z-40 mt-2 w-[min(400px,calc(100vw-2rem))] rounded-card border border-line bg-surface p-3 shadow-xl"
        >
          <p className="mb-2 text-[13px] font-semibold text-navy">Slots left this week</p>
          <WeekSlots week={week} slots={slots.data} />
          {s.temp > 0 && (
            <p className="mt-2 text-[12px] text-muted">
              Temporary slot: {s.temp} more today, held tomorrow. Wash them today if the day's work is done; if not, they move to tomorrow.
            </p>
          )}
        </div>
      )}
    </div>
  )
}


function matches(order, q) {
  if (!q) return true
  const s = q.toLowerCase()
  return (
    order.id.toLowerCase().includes(s) ||
    order.customer?.name.toLowerCase().includes(s) ||
    order.customer?.mobile.replace(/\s/g, '').includes(s.replace(/\s/g, ''))
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const chosenTab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : null
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState(null) // { name, order, to }
  const markOrderReady = useMarkReady()
  const location = useLocation()
  const [notice, setNotice] = useState(location.state?.message ? { tone: 'success', text: location.state.message } : null) // { tone, text }

  const orders = useApiData(() => listOrders({ status: ACTIVE_STATUSES }), [])
  const summary = useApiData(() => getDashboardSummary(), [])
  const settings = useApiData(() => getSettings(), [])

  const all = useMemo(() => orders.data ?? [], [orders.data])
  const counts = Object.fromEntries(TABS.map((t) => [t.id, all.filter((o) => inTab(t, o)).length]))
  // No tab chosen: open the first tab that has orders (To start when all are empty).
  const tabId = chosenTab ?? (orders.data ? TABS.find((t) => counts[t.id] > 0)?.id : null) ?? 'to_start'
  const tab = TABS.find((t) => t.id === tabId)
  const rows = all
    .filter((o) => inTab(tab, o))
    .filter((o) => matches(o, query.trim()))
    // Do these first: overdue, then rush, then the order waiting longest.
    .sort(
      (a, b) =>
        Number(isOverdue(b)) - Number(isOverdue(a)) ||
        Number(Boolean(b.rush)) - Number(Boolean(a.rush)) ||
        a.createdAt.localeCompare(b.createdAt),
    )

  // Search matches in the other tabs, so a search never looks empty by mistake.
  const elsewhere = query.trim()
    ? TABS.filter((t) => t.id !== tabId)
        .map((t) => ({ ...t, count: all.filter((o) => inTab(t, o) && matches(o, query.trim())).length }))
        .filter((t) => t.count > 0)
    : []

  function changeTab(id) {
    setParams({ tab: id }, { replace: true })
  }

  async function handleAction(action, order) {
    setNotice(null)
    if (action.type === 'mark_ready') {
      // No dialog in the design, but it texts the customer: confirm first.
      try {
        const result = await markOrderReady(order)
        if (result) setNotice(result)
      } catch (err) {
        setNotice({ tone: 'danger', text: err.message })
      }
      return
    }
    setDialog(dialogForAction(action, order))
  }

  const s = summary.data

  return (
    <main className={cx(pageShell, 'flex flex-col gap-6')}>
      <header className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center justify-between gap-4">
          {/* Phones: "Today" + short date (staff-mobile-dashboard.html); desktop: full date (Figma). */}
          <TodaySlots />
          <div className="flex items-center gap-2 md:hidden">
            <AttentionButton />
            <Button to="/orders/new" icon={Plus}>
              New order
            </Button>
          </div>
        </div>
        <div className="flex gap-3 md:items-center">
          <Input
            icon={Search}
            type="search"
            placeholder="Search orders"
            aria-label="Search orders"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 md:w-[340px] md:flex-none"
          />
          <AttentionButton className="max-md:hidden" />
          <Button to="/orders/new" icon={Plus} className="max-md:hidden md:px-5">
            New order
          </Button>
        </div>
      </header>

      {user?.role === 'owner' && <SetupChecklist />}

      <section aria-label="Order board" className="flex flex-col gap-4">
        <Tabs
          label="Order board"
          value={tabId}
          onChange={changeTab}
          tabs={TABS.map((t) => ({ id: t.id, label: t.label, shortLabel: t.shortLabel, icon: t.icon, count: counts[t.id] }))}
        />

        <ActionNotice notice={notice} onChange={setNotice} />

        <div role="tabpanel" aria-label={tab.label}>
          {orders.loading ? (
            <p className="py-10 text-center text-sm text-muted">Loading orders…</p>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center text-sm text-muted">
              {query ? `No orders in “${tab.label}” match “${query}”.` : `Nothing in “${tab.label}” right now.`}
              {query && elsewhere.length > 0 && (
                <span className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  Found in:
                  {elsewhere.map((t) => (
                    <Button key={t.id} size="sm" variant="secondary" onClick={() => changeTab(t.id)}>
                      {t.label} ({t.count})
                    </Button>
                  ))}
                </span>
              )}
            </div>
          ) : (
            <OrderList>
              {rows.map((order) => (
                <OrderRow
                  key={order.id}
                  order={order}
                  settings={settings.data}
                  onAction={handleAction}
                  showStatus={tabId === 'on_the_way'}
                />
              ))}
            </OrderList>
          )}
        </div>
      </section>

      <OrderDialogs
        dialog={dialog}
        user={user}
        onClose={() => setDialog(null)}
        onSwitch={setDialog}
        onDone={(text, tone = 'success') => {
          const done = dialog
          setDialog(null)
          // Offer Undo for status moves and payments made from this dialog.
          const undo = done?.name === 'record-payment' ? 'payment' : ['change-status', 'mark-claimed'].includes(done?.name) ? 'status' : null
          setNotice({ tone, text, orderId: done?.order?.id, undo })
        }}
      />
    </main>
  )
}
