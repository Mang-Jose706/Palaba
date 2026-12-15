// Rider "Report": what the rider finished today (opened from the header).
import RiderShell from '../../components/RiderShell.jsx'
import { StatCard } from '../../components/Card.jsx'
import Notice from '../../components/Notice.jsx'
import useApiData from '../../components/useApiData.js'
import { useAuth } from '../../components/AuthProvider.jsx'
import TripCard from './TripCard.jsx'
import { getRiderDay } from '../../api/index.js'
import { formatPeso } from '../../utils/pricing.js'

export default function RiderReport() {
  const { user } = useAuth()
  const day = useApiData(() => getRiderDay(user.id), [user.id])
  const d = day.data
  const done = d?.done ?? []
  return (
    <RiderShell title="Today's report" back="/rider">
      {!d ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <StatCard label="Pickups" value={d.report.pickups} caption="Picked up today" className="min-h-0 p-4 [&>span:nth-child(2)]:text-2xl" />
            <StatCard label="Deliveries" value={d.report.deliveries} caption="Delivered today" className="min-h-0 p-4 [&>span:nth-child(2)]:text-2xl" />
          </div>
          {d.cashToHandIn > 0 && <Notice tone="warning">Cash to hand in at the shop: {formatPeso(d.cashToHandIn)}.</Notice>}
          <h2 className="text-base font-semibold text-navy">Finished trips</h2>
          {done.length ? (
            done.map((o) => <TripCard key={o.id} order={o} done />)
          ) : (
            <p className="rounded-card border border-dashed border-line bg-surface p-4 text-sm text-muted">No finished trips yet today.</p>
          )}
        </>
      )}
    </RiderShell>
  )
}
