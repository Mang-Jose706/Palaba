import { Suspense, lazy, useState } from 'react'
import { LocateFixed } from 'lucide-react'
import Button from './Button.jsx'
import Notice from './Notice.jsx'

// The map library loads only when a map is shown.
const MapView = lazy(() => import('./MapView.jsx'))

function gpsProblem(error) {
  if (error?.code === 1) return 'Location is blocked. Allow location for this site in your browser, or drag the pin instead.'
  return 'Your location isn’t available right now. Check that GPS is on, or drag the pin instead.'
}

/** Read-only map of a pin. */
export function PinMap({ pin, label }) {
  return (
    <Suspense fallback={<p className="h-64 text-sm text-muted">Loading map…</p>}>
      <MapView pin={pin} label={label} />
    </Suspense>
  )
}

/**
 * Pick a spot: "Use my current location" (phone GPS), then drag the pin or tap
 * the map to fix it, then save. Used by the customer (tracking link), the rider
 * (at the door) and staff (order page).
 * @param {{ initialPin?, onSave: (pin) => Promise, onCancel?, saveLabel?, gpsLabel? }} props
 */
export default function PinPicker({ initialPin = null, onSave, onCancel, saveLabel = 'Save pin', gpsLabel = 'Use my current location' }) {
  const [pin, setPin] = useState(initialPin)
  const [locating, setLocating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function locate() {
    // Browsers only give a location on https or localhost.
    if (!navigator.geolocation || !window.isSecureContext) return setError('This browser can’t use GPS here (it needs https). Drag the pin instead.')
    setError('')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        setPin({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy })
      },
      (err) => {
        setLocating(false)
        setError(gpsProblem(err))
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    )
  }

  async function save() {
    if (!pin) return setError('Use your location or tap the map to place the pin first.')
    setBusy(true)
    setError('')
    try {
      await onSave({ lat: pin.lat, lng: pin.lng, accuracy: pin.accuracy ?? null })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button variant="secondary" fullWidth icon={LocateFixed} onClick={locate} disabled={locating || busy}>
        {locating ? 'Finding your location…' : gpsLabel}
      </Button>
      <Suspense fallback={<p className="h-64 text-sm text-muted">Loading map…</p>}>
        {/* Moving the pin by hand drops the GPS accuracy circle. */}
        <MapView pin={pin} editable onMove={(lat, lng) => setPin({ lat, lng, accuracy: null })} label="Map: drag the pin to the exact spot" />
      </Suspense>
      <p className="text-[13px] text-muted">{pin ? 'Drag the pin or tap the map to fix it.' : 'Tap the map to place the pin, or use your location.'}</p>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <div className="flex gap-3">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
        <Button fullWidth onClick={save} disabled={busy || !pin}>
          {busy ? 'Saving…' : saveLabel}
        </Button>
      </div>
    </div>
  )
}
