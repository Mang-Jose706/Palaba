import { MapPin, Navigation, Phone } from 'lucide-react'
import Card from './Card.jsx'
import { cx, focusRing } from './cx.js'
import { formatMobile } from '../utils/format.js'
import { customerPin, directionsUrl, pinnedByLabel } from '../utils/location.js'

const action = cx(
  'flex min-h-control-mobile flex-1 items-center justify-center gap-2 rounded-control bg-tint text-[15px] font-semibold text-accent hover:bg-[#dce9fd]',
  focusRing,
)

/**
 * Customer name, number and address with big Call / Navigate buttons (rider pages).
 * `onCall` lets the page log the call attempt. Navigate goes straight to the
 * customer's pinned spot when there is one, otherwise searches the address.
 */
export default function ContactCard({ customer, address, landmark, onCall }) {
  const pin = customerPin(customer)
  const mapUrl = directionsUrl(address, pin)
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-lg font-semibold text-navy">{customer?.name}</p>
        <p className="text-sm text-muted">{formatMobile(customer?.mobile)}</p>
      </div>
      <div>
        <p className="text-sm text-navy">{address}</p>
        {landmark && <p className="text-[13px] text-muted">Landmark: {landmark}</p>}
        <p className={cx('mt-1 flex items-center gap-1 text-[13px] font-medium', pin ? 'text-success-fg' : 'text-warning-fg')}>
          <MapPin className="size-3.5" aria-hidden="true" />
          {pin ? `${pinnedByLabel(pin.by)}: Navigate goes to the exact spot` : 'No pin yet: address only. Check the landmark or call.'}
        </p>
      </div>
      <div className="flex gap-3">
        <a href={`tel:${customer?.mobile}`} onClick={onCall} className={action}>
          <Phone className="size-4.5" aria-hidden="true" />
          Call
        </a>
        <a href={mapUrl} target="_blank" rel="noopener noreferrer" className={action}>
          <Navigation className="size-4.5" aria-hidden="true" />
          Navigate
        </a>
      </div>
    </Card>
  )
}
