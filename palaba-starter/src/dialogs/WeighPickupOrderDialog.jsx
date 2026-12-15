import { useState } from 'react'
import Modal from '../components/Modal.jsx'
import Button from '../components/Button.jsx'
import Input from '../components/Input.jsx'
import Notice from '../components/Notice.jsx'
import Badge from '../components/Badge.jsx'
import PriceLines from '../components/PriceLines.jsx'
import { notSentNotice, textOutcome, textToSend, weighOrder } from '../api/index.js'
import { canWeigh, paymentOptionLabel } from '../utils/orderRules.js'
import { bulkyCount, orderPrice, roundKg, serviceLabel } from '../utils/pricing.js'
import { formatTime } from '../utils/format.js'
import { ErrorNotice, useSubmit } from './shared.jsx'

/**
 * Staff weigh a home-pickup order at the shop. Price comes from computePrice
 * (via orderPrice). The rider never weighs; staff weigh at the shop.
 */
export default function WeighPickupOrderDialog({ order, user, onClose, onDone }) {
  const [kg, setKg] = useState('')
  const { busy, error, run } = useSubmit()
  const allowed = canWeigh(order)
  // Bulky items only (comforters…): 0 kg of clothes is a valid weight.
  const bulkyOnly = bulkyCount(order.bulky) > 0
  const weightOk = Boolean(roundKg(kg)) || (bulkyOnly && kg !== '' && Number(kg) === 0)
  const preview = { ...order, kg: weightOk ? Number(kg) : null }
  const price = orderPrice(preview)
  const sendsText = Boolean(textToSend(order, 'weighed_by_staff'))
  // When the rider picked it up (picked_up), or older orders: when it was received.
  const pickedUp = order.history?.find((h) => h.status === 'picked_up') ?? order.history?.find((h) => h.status === 'received')

  function submit() {
    run(async () => {
      const updated = await weighOrder(order.id, Number(kg), { by: 'staff', userId: user?.id })
      // Say what really happened to the text, not what should have.
      const outcome = sendsText ? textOutcome(updated, 'amount_after_weighing') : null
      const weighed = `${order.id} weighed at ${roundKg(kg) ?? 0} kg.`
      if (outcome && !outcome.sent) onDone(`${weighed} ${notSentNotice(outcome)}`, 'warning')
      else onDone(`${weighed}${outcome?.sent ? (outcome.queued ? ' The amount-due text is on its way (Order details shows when it is delivered).' : ' The customer was texted the amount due.') : ''}`)
    })
  }

  const details = [
    pickedUp && `Picked up${order.rider ? ` by ${order.rider.name.split(' ')[0]}` : ''} at ${formatTime(pickedUp.at)}`,
    `${order.bags ?? 1} ${order.bags === 1 ? 'bag' : 'bags'}`,
    order.returnMethod === 'home_delivery' ? 'Deliver back home' : 'Customer picks up at the shop',
  ].filter(Boolean)

  return (
    <Modal
      open
      onClose={onClose}
      title={`Weigh ${order.id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !allowed || !weightOk}>
            {sendsText ? 'Save and send text' : 'Save weight'}
          </Button>
        </>
      }
    >
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-semibold">
          {order.customer?.name} · {serviceLabel(order.service)}
        </p>
        <Badge tone="info">Pay {paymentOptionLabel(order.paymentOption).toLowerCase()}</Badge>
      </div>
      <p className="-mt-2 text-[13px] text-muted">{details.join(' · ')}</p>

      {!allowed ? (
        <Notice tone="warning">
          This order can no longer be weighed.
        </Notice>
      ) : (
        <>
          <Input
            label="Weight (kg)"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.1"
            suffix="kg"
            value={kg}
            onChange={(e) => setKg(e.target.value)}
            className="[&_input]:text-lg [&_input]:font-semibold"
            data-autofocus
          />
          {weightOk ? (
            <PriceLines price={price} service={order.service} sessionPrice={order.rates?.sessionPrice ?? 0} totalLabel="Amount due" />
          ) : (
            <p className="text-sm text-muted">Enter the weight to see the amount due.</p>
          )}
        </>
      )}
      <ErrorNotice error={error} />
    </Modal>
  )
}
