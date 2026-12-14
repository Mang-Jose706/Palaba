import { useState } from 'react'
import { MapPin } from 'lucide-react'
import Button from './Button.jsx'
import PinPicker, { PinMap } from './PinPicker.jsx'
import { useConfirm } from './ConfirmProvider.jsx'
import { setCustomerPin } from '../api/index.js'
import { customerPin, pinnedByLabel } from '../utils/location.js'
import { formatShortDate } from '../utils/format.js'

/**
 * Staff view of the customer's pinned location (order page): see it, place it
 * (e.g. from a location the customer sent in Messenger), move it or remove it.
 */
export default function CustomerPinCard({ customer }) {
  const [editing, setEditing] = useState(false)
  const confirm = useConfirm()
  const pin = customerPin(customer)
  if (!customer) return null

  if (editing) {
    return (
      <PinPicker
        initialPin={pin}
        gpsLabel="Use this device's location"
        onCancel={() => setEditing(false)}
        onSave={async (p) => {
          await setCustomerPin(customer.id, p)
          setEditing(false)
        }}
      />
    )
  }

  if (!pin) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">Not pinned yet. The customer can pin it from the tracking page (QR on the slip, or a link sent by chat), or the rider at the door.</p>
        <Button variant="secondary" icon={MapPin} onClick={() => setEditing(true)} className="self-start">
          Pin on map
        </Button>
      </div>
    )
  }

  async function remove() {
    const ok = await confirm({
      title: 'Remove this pin?',
      message: `Riders will go by ${customer.name.split(' ')[0]}'s typed address until someone pins it again.`,
      confirmLabel: 'Remove pin',
      tone: 'danger',
    })
    if (ok) await setCustomerPin(customer.id, { remove: true })
  }

  return (
    <div className="flex flex-col gap-3">
      <PinMap pin={pin} label={`Map of ${customer.name}'s pinned location`} />
      <p className="text-[13px] text-muted">
        {pinnedByLabel(pin.by)}
        {pin.at && ` · ${formatShortDate(pin.at)}`}
        {pin.accuracy ? ` · within about ${pin.accuracy} m` : ''}
      </p>
      <div className="flex gap-3">
        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
          Move pin
        </Button>
        <Button variant="ghost" size="sm" onClick={remove}>
          Remove
        </Button>
      </div>
    </div>
  )
}
