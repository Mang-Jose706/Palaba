import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import RiderShell from '../../components/RiderShell.jsx'
import { PaymentBadge, StatusBadge } from '../../components/Badge.jsx'
import Button from '../../components/Button.jsx'
import Card from '../../components/Card.jsx'
import ContactCard from '../../components/ContactCard.jsx'
import Checkbox from '../../components/Checkbox.jsx'
import Notice from '../../components/Notice.jsx'
import ShareLocation from '../../components/ShareLocation.jsx'
import PriceLines from '../../components/PriceLines.jsx'
import { cx, focusRing } from '../../components/cx.js'
import useApiData from '../../components/useApiData.js'
import { useAuth } from '../../components/AuthProvider.jsx'
import { useConfirm } from '../../components/ConfirmProvider.jsx'
import { completeDelivery, getRiderTrip, logRiderCall } from '../../api/index.js'
import { PAYMENT_METHODS, isPaid } from '../../utils/orderRules.js'
import { formatPeso, orderPrice } from '../../utils/pricing.js'

export default function Delivery() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const trip = useApiData(() => getRiderTrip(id, user.id), [id, user.id])
  const o = trip.data
  const [cashCollected, setCashCollected] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()

  if (!o) {
    return (
      <RiderShell title={`Delivery · ${id}`}>
        {trip.error ? <Notice tone="danger">{trip.error.message}</Notice> : <p className="text-sm text-muted">Loading…</p>}
      </RiderShell>
    )
  }

  const price = orderPrice(o)
  const paid = isPaid(o)
  const paidMethod = PAYMENT_METHODS.find((m) => m.id === o.payment?.method)?.label

  async function run(fn) {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <RiderShell title={`Delivery · ${o.id}`}>
      <div className="flex flex-wrap gap-2">
        <StatusBadge status={o.status} />
        <PaymentBadge order={o} />
      </div>

      <ContactCard
        customer={o.customer}
        address={o.deliveryTo?.address ?? o.pickup?.address ?? o.customer?.address}
        landmark={o.deliveryTo?.landmark ?? o.pickup?.landmark ?? o.customer?.landmark}
        onCall={() => logRiderCall(o.id, user.id)}
      />

      <Card as="section" className="flex flex-col gap-3 p-4">
        <h2 className="text-base font-semibold text-navy">{paid ? 'Payment' : 'Amount to collect'}</h2>
        <PriceLines price={price} service={o.service} sessionPrice={o.rates?.sessionPrice ?? 0} totalLabel={paid ? 'Total' : 'Collect'} />
        {paid ? (
          <Notice tone="success">
            Paid · {formatPeso(o.payment.amount)} · {paidMethod}. Hand over the laundry.
          </Notice>
        ) : o.riderCash ? (
          <Notice tone="warning">You collected {formatPeso(o.riderCash.amount)} cash. Hand it in at the shop.</Notice>
        ) : (
          <Notice tone="warning">
            Collect {formatPeso(price.total)} in cash before handing over the laundry. Bring it back to the shop: staff record the payment.
          </Notice>
        )}
      </Card>

      {o.status === 'out_for_delivery' && <ShareLocation order={o} riderId={user.id} />}

      {!paid && o.status === 'out_for_delivery' && (
        <Card as="section" className="p-4">
          {/* Riders only take cash and never record payments: staff do, when the cash is handed in. */}
          <Checkbox checked={cashCollected} onChange={setCashCollected}>
            I collected {formatPeso(price.total)} in cash
          </Checkbox>
        </Card>
      )}

      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}

      {o.status === 'delivered' ? (
        <Notice tone="success">Delivered.</Notice>
      ) : (
        <>
          {/* Rule 2: never Delivered unless paid, or the rider confirms the cash. */}
          <Button
            fullWidth
            className="min-h-12 disabled:bg-none disabled:bg-[#E5E9EC] disabled:text-muted disabled:opacity-100"
            disabled={busy || o.status !== 'out_for_delivery' || (!paid && !cashCollected)}
            onClick={async () => {
              const ok = await confirm({
                title: `Mark ${o.id} delivered?`,
                message: paid
                  ? `Only after you have handed the laundry to ${o.customer?.name ?? 'the customer'}.`
                  : `You collected ${formatPeso(price.total)} cash. Hand it in at the shop when you get back.`,
                confirmLabel: 'Mark delivered',
                tone: 'primary',
              })
              if (!ok) return
              run(async () => {
                await completeDelivery(o.id, { riderId: user.id, cashCollected: !paid && cashCollected })
                navigate('/rider', { state: { message: `${o.id} delivered.` } })
              })
            }}
          >
            Mark delivered
          </Button>
          <Link
            to={`/rider/delivery/${o.id}/not-done`}
            className={cx('flex min-h-control-mobile items-center justify-center rounded-control text-[15px] font-semibold text-muted hover:text-navy', focusRing)}
          >
            Customer not home
          </Link>
        </>
      )}
    </RiderShell>
  )
}
