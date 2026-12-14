import { useState } from 'react'
import { MapPin } from 'lucide-react'
import Button from './Button.jsx'
import Card from './Card.jsx'
import PinPicker from './PinPicker.jsx'
import { pinCustomerLocation } from '../api/index.js'
import { canRiderPin } from '../utils/location.js'

/**
 * Rider's trip: when the customer hasn't pinned their location, the rider pins
 * it at the door, so the next pickup or delivery goes straight there.
 */
export default function RiderPin({ order, riderId, onSaved }) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  if (saved) {
    return (
      <Card as="section" className="p-4 text-sm text-success-fg">
        Location pinned. Next time, Navigate goes straight to this spot.
      </Card>
    )
  }
  if (!canRiderPin(order, order.customer)) return null
  return (
    <Card as="section" className="flex flex-col gap-3 p-4">
      <div>
        <h2 className="text-base font-semibold text-navy">Pin the customer's location</h2>
        <p className="text-[13px] text-muted">
          {order.customer?.name?.split(' ')[0] ?? 'The customer'} hasn't pinned their spot. Once you're at the door, pin it so the next trip is easy.
        </p>
      </div>
      {open ? (
        <PinPicker
          gpsLabel="Use my location (I'm at the door)"
          saveLabel="Save this spot"
          onCancel={() => setOpen(false)}
          onSave={async (pin) => {
            await pinCustomerLocation(order.id, { riderId, ...pin })
            setSaved(true)
            onSaved?.()
          }}
        />
      ) : (
        <Button variant="secondary" fullWidth icon={MapPin} onClick={() => setOpen(true)}>
          Pin this spot
        </Button>
      )}
    </Card>
  )
}
