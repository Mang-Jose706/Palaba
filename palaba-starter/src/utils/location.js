// Rider GPS location for a pickup or delivery trip. Pure helpers.

/** Older than this, the position is shown as paused. */
export const STALE_AFTER_SECONDS = 120

/** Trips happen only while a pickup is scheduled or a delivery is out. */
export const TRIP_STATUSES = ['pickup_scheduled', 'out_for_delivery']

export function isValidCoords(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}

/**
 * The rider's shared position, or null when there is nothing to show.
 * Returns an age instead of a time, so public pages carry no timestamps.
 * @returns {{ lat, lng, accuracy, ageSeconds, stale } | null}
 */
export function liveLocation(order, now = new Date()) {
  const live = order.live
  if (!live || !TRIP_STATUSES.includes(order.status)) return null
  const ageSeconds = Math.max(0, Math.round((new Date(now).getTime() - new Date(live.at).getTime()) / 1000))
  return { lat: live.lat, lng: live.lng, accuracy: live.accuracy, ageSeconds, stale: ageSeconds > STALE_AFTER_SECONDS }
}

/** "just now" / "3 min ago" */
export function ageLabel(seconds) {
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes} min ago` : 'over an hour ago'
}

/** Google Maps directions from where the rider is to an address (an ordinary link, no API key). */
export function directionsUrl(address) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address ?? '')}`
}
