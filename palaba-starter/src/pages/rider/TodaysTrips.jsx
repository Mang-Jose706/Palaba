// Rider "Pick up" tab: a switch between
//   - To pick up: today's home pickups (and missed ones), one card each;
//   - To drop off: laundry already picked up, in the rider's vehicle. The rider
//     ticks one or many and marks them dropped off at the shop in one tap.
import { useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { Store } from 'lucide-react'
import RiderShell from '../../components/RiderShell.jsx'
import Notice from '../../components/Notice.jsx'
import Button from '../../components/Button.jsx'
import SegmentedControl from '../../components/SegmentedControl.jsx'
import useApiData from '../../components/useApiData.js'
import { useAuth } from '../../components/AuthProvider.jsx'
import { useConfirm } from '../../components/ConfirmProvider.jsx'
import { cx, focusRing } from '../../components/cx.js'
import TripCard from './TripCard.jsx'
import { dropOffAtShop, getRiderDay } from '../../api/index.js'
import { formatTime } from '../../utils/format.js'

function Empty({ children }) {
  return <p className="rounded-card border border-dashed border-line bg-surface p-4 text-sm text-muted">{children}</p>
}

/** One order in the vehicle: tick it to drop it off. */
function DropOffRow({ order, checked, onToggle }) {
  return (
    <label
      className={cx(
        'flex cursor-pointer items-start gap-3 rounded-card border bg-surface p-4',
        checked ? 'border-2 border-accent p-[15px]' : 'border-line',
        focusRing,
      )}
    >
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-1 size-5 shrink-0 accent-[var(--color-accent)]" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="font-semibold text-navy">
            {order.customer?.name} · {order.id}
          </span>
          {order.rush && <span className="rounded-full bg-danger-bg px-2 text-[12px] font-semibold text-danger-fg">Rush</span>}
        </span>
        <span className="block text-[13px] text-muted">
          {order.bags ?? 1} {order.bags === 1 ? 'bag' : 'bags'}
          {order.pickedUpAt && ` · picked up ${formatTime(order.pickedUpAt)}`}
        </span>
      </span>
    </label>
  )
}

export default function TodaysTrips() {
  const { user } = useAuth()
  const confirm = useConfirm()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'dropoff' ? 'dropoff' : 'pickup'
  const day = useApiData(() => getRiderDay(user.id), [user.id])
  const d = day.data
  const [selected, setSelected] = useState([])
  const [notice, setNotice] = useState(location.state?.message ? { tone: 'success', text: location.state.message } : null)
  const [busy, setBusy] = useState(false)

  const inVehicle = d?.inVehicle ?? []
  // Forget ticks for orders that are no longer in the vehicle.
  useEffect(() => {
    setSelected((s) => s.filter((id) => inVehicle.some((o) => o.id === id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d])

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const allPicked = inVehicle.length > 0 && selected.length === inVehicle.length

  async function dropOff() {
    const n = selected.length
    const ok = await confirm({
      title: `Drop off ${n} ${n === 1 ? 'order' : 'orders'} at the shop?`,
      message: `${selected.join(', ')} will be marked received at the shop. Hand the bags to the staff.`,
      confirmLabel: 'Dropped off',
      tone: 'primary',
    })
    if (!ok) return
    setBusy(true)
    try {
      await dropOffAtShop(selected, { riderId: user.id })
      setNotice({ tone: 'success', text: `${n} ${n === 1 ? 'order' : 'orders'} dropped off at the shop.` })
      setSelected([])
      day.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <RiderShell>
      <SegmentedControl
        label="Pickups"
        size="lg"
        value={tab}
        onChange={(v) => setParams(v === 'dropoff' ? { tab: 'dropoff' } : {}, { replace: true })}
        options={[
          { value: 'pickup', label: `To pick up${d ? ` (${d.later.length})` : ''}` },
          { value: 'dropoff', label: `To drop off${d ? ` (${inVehicle.length})` : ''}` },
        ]}
      />

      {notice && (
        <Notice tone={notice.tone} role="status">
          {notice.text}
        </Notice>
      )}

      {!d ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : tab === 'pickup' ? (
        d.later.length ? d.later.map((o) => <TripCard key={o.id} order={o} />) : <Empty>No more pickups today.</Empty>
      ) : inVehicle.length ? (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted">Laundry in your vehicle</p>
            <button
              type="button"
              onClick={() => setSelected(allPicked ? [] : inVehicle.map((o) => o.id))}
              className={cx('min-h-11 rounded-control px-2 text-sm font-semibold text-accent hover:bg-tint', focusRing)}
            >
              {allPicked ? 'Clear all' : 'Select all'}
            </button>
          </div>
          {inVehicle.map((o) => (
            <DropOffRow key={o.id} order={o} checked={selected.includes(o.id)} onToggle={() => toggle(o.id)} />
          ))}
          <div className="sticky bottom-20 z-10 pt-2">
            <Button fullWidth icon={Store} onClick={dropOff} disabled={!selected.length || busy} className="min-h-12 shadow-lg">
              {busy ? 'Saving…' : selected.length ? `Dropped off at the shop (${selected.length})` : 'Tick the orders you dropped off'}
            </Button>
          </div>
        </>
      ) : (
        <Empty>Nothing to drop off. Picked-up laundry shows here until you leave it at the shop.</Empty>
      )}
    </RiderShell>
  )
}
