import { useEffect, useRef, useState } from 'react'
import { MapPin } from 'lucide-react'
import Button from './Button.jsx'
import Card from './Card.jsx'
import Notice from './Notice.jsx'
import { shareLocation, stopSharingLocation } from '../api/index.js'
import { ageLabel, liveLocation } from '../utils/location.js'

/** Don't save more often than this. */
const SEND_EVERY_MS = 10_000

function problem(error) {
  if (error.code === 1) return 'Location is blocked. Allow location for this site in your browser, then try again.'
  return 'Your location isn’t available right now. Check that GPS is on.'
}

/**
 * Rider's trip: share this phone's GPS position while on the way. Sharing runs
 * only while this page is open, and ends when the trip is finished. The shop and
 * the customer see the map; the rider only needs Start and Stop.
 */
export default function ShareLocation({ order, riderId }) {
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState('')
  const lastSent = useRef(0)

  useEffect(() => {
    if (!sharing) return
    lastSent.current = 0
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setError('')
        if (Date.now() - lastSent.current < SEND_EVERY_MS) return
        lastSent.current = Date.now()
        shareLocation(order.id, { riderId, lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }).catch((e) => {
          setError(e.message)
          setSharing(false)
        })
      },
      (e) => {
        setError(problem(e))
        if (e.code === 1) setSharing(false)
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    )
    return () => navigator.geolocation.clearWatch(watch)
  }, [sharing, order.id, riderId])

  function start() {
    // Browsers only give a location on https or localhost.
    if (!navigator.geolocation || !window.isSecureContext) return setError('This browser can’t share location. Open the app over https.')
    setError('')
    setSharing(true)
  }

  async function stop() {
    setSharing(false)
    await stopSharingLocation(order.id, { riderId })
  }

  const location = liveLocation(order)

  return (
    <Card as="section" className="flex flex-col gap-3 p-4">
      <div>
        <h2 className="text-base font-semibold text-navy">Live location</h2>
        <p className="text-[13px] text-muted">
          {sharing
            ? location
              ? `Sharing with the shop and the customer. Last sent ${ageLabel(location.ageSeconds)}. Keep this page open.`
              : 'Finding your location…'
            : 'Let the shop and the customer see you on a map while you travel.'}
        </p>
      </div>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <Button variant="secondary" fullWidth icon={MapPin} onClick={sharing ? stop : start}>
        {sharing ? 'Stop sharing' : 'Start trip and share location'}
      </Button>
    </Card>
  )
}
