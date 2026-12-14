import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { PackageCheck, Play, Plus, Scale, Search, Truck, WashingMachine } from 'lucide-react'
import Button from '../components/Button.jsx'
import Input from '../components/Input.jsx'
import Tabs from '../components/Tabs.jsx'
import Card from '../components/Card.jsx'
import OrderRow, { OrderList } from '../components/OrderRow.jsx'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import OrderDialogs, { dialogForAction } from '../dialogs/OrderDialogs.jsx'
import SetupChecklist from '../components/SetupChecklist.jsx'
import CapacityCard from '../components/CapacityCard.jsx'
import AttentionButton from '../components/AttentionButton.jsx'
import ActionNotice, { useMarkReady } from '../components/ActionNotice.jsx'
import { getDashboardSummary, getSettings, listOrders } from '../api/index.js'
import { formatPeso } from '../utils/pricing.js'
import { isOverdue, isWeighed } from '../utils/orderRules.js'
import { cx, pageShell } from '../components/cx.js'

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
    statuses: ['pickup_scheduled', 'out_for_delivery'],
  },
]

const ACTIVE_STATUSES = [...new Set(TABS.flatMap((t) => t.statuses))]
const inTab = (t, o) => t.statuses.includes(o.status) && (!t.test || t.test(o))

function todayHeading(date = new Date()) {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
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
      <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center justify-between gap-4">
          {/* Phones: "Today" + short date (staff-mobile-dashboard.html); desktop: full date (Figma). */}
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-navy">
              <span className="md:hidden">Today</span>
              <span className="max-md:hidden">{todayHeading()}</span>
            </h1>
            <p className="text-sm text-muted md:hidden">
              {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
          </div>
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

      <section aria-label="Today's summary" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <CapacityCard />
        <Card as="section" aria-label="Collected today" className="flex flex-col gap-2 max-md:hidden">
          <span className="text-sm text-muted">Collected today</span>
          <span className="text-[28px] leading-9 font-bold text-navy">{s ? formatPeso(s.collectedToday) : '–'}</span>
          {s && (
            <dl className="mt-1 grid grid-cols-3 gap-2 text-sm">
              {[
                ['Cash', s.collectedByKind?.cash],
                ['GCash / Maya / bank', s.collectedByKind?.ewallet],
                ['Online', s.collectedByKind?.online],
              ].map(([label, amount]) => (
                <div key={label} className="rounded-control bg-[#F3F5F6] px-3 py-2">
                  <dt className="text-[12px] text-muted">{label}</dt>
                  <dd className="font-semibold text-navy">{formatPeso(amount ?? 0)}</dd>
                </div>
              ))}
            </dl>
          )}
          <span className="mt-auto text-[13px] text-muted">Washed today: {s ? `${s.kilosWashedToday} kg` : '–'}</span>
        </Card>
      </section>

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
        onDone={(text) => {
          const done = dialog
          setDialog(null)
          // Offer Undo for status moves and payments made from this dialog.
          const undo = done?.name === 'record-payment' ? 'payment' : ['change-status', 'mark-claimed'].includes(done?.name) ? 'status' : null
          setNotice({ tone: 'success', text, orderId: done?.order?.id, undo })
        }}
      />
    </main>
  )
}
