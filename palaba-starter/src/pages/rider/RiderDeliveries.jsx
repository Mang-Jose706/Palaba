// Rider "Delivery" tab: deliveries on the way, and cash still to hand in.
import { useLocation } from 'react-router-dom'
import RiderShell from '../../components/RiderShell.jsx'
import Notice from '../../components/Notice.jsx'
import useApiData from '../../components/useApiData.js'
import { useAuth } from '../../components/AuthProvider.jsx'
import TripCard from './TripCard.jsx'
import { getRiderDay } from '../../api/index.js'
import { formatPeso } from '../../utils/pricing.js'

export default function RiderDeliveries() {
  const { user } = useAuth()
  const location = useLocation()
  const day = useApiData(() => getRiderDay(user.id), [user.id])
  const d = day.data
  const flash = location.state?.message

  return (
    <RiderShell>
      <h1 className="text-xl font-bold text-navy">Deliveries</h1>
      {flash && (
        <Notice tone="success" role="status">
          {flash}
        </Notice>
      )}
      {d?.cashToHandIn > 0 && <Notice tone="warning">You have {formatPeso(d.cashToHandIn)} cash to hand in at the shop.</Notice>}
      {!d ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : d.now.length ? (
        d.now.map((o) => <TripCard key={o.id} order={o} highlight />)
      ) : (
        <p className="rounded-card border border-dashed border-line bg-surface p-4 text-sm text-muted">No deliveries on the way.</p>
      )}
    </RiderShell>
  )
}
