// Customer location pins. Pure helpers.
//
// The rider's position is never tracked. Instead the CUSTOMER's spot is pinned
// once, on the customer record, and every later pickup or delivery uses it:
//   - the customer pins it from the tracking link (phone GPS, then drag to fix),
//   - or the rider pins it at the door when the customer hasn't,
//   - staff can place, move or remove it from the order page.

/** Trips happen only while a pickup is scheduled or a delivery is out. */
export const TRIP_STATUSES = ['pickup_scheduled', 'out_for_delivery']

/** Where a map starts when there is no pin and no GPS yet (Metro Manila). */
export const DEFAULT_CENTER = { lat: 14.5995, lng: 120.9842, zoom: 12 }

export const PIN_SOURCES = { customer: 'customer', rider: 'rider', staff: 'staff' }

export function isValidCoords(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}

/** The customer's pinned spot, or null. @returns {{ lat, lng, accuracy, at, by } | null} */
export function customerPin(customer) {
  if (!customer || !isValidCoords(customer.pinLat, customer.pinLng)) return null
  return { lat: customer.pinLat, lng: customer.pinLng, accuracy: customer.pinAccuracy ?? null, at: customer.pinnedAt ?? null, by: customer.pinnedBy ?? null }
}

/** Fields to store on the customer for a new pin. Throws on bad coordinates. */
export function pinFields({ lat, lng, accuracy = null }, by) {
  lat = Number(lat)
  lng = Number(lng)
  if (!isValidCoords(lat, lng)) throw new Error('That location is not valid.')
  const acc = Number(accuracy)
  return {
    pinLat: Math.round(lat * 1e6) / 1e6,
    pinLng: Math.round(lng * 1e6) / 1e6,
    pinAccuracy: accuracy != null && Number.isFinite(acc) && acc >= 0 ? Math.round(acc) : null,
    pinnedAt: new Date().toISOString(),
    pinnedBy: by,
  }
}

export const NO_PIN = { pinLat: null, pinLng: null, pinAccuracy: null, pinnedAt: null, pinnedBy: null }

/** The order has a trip to the customer's door: a home pickup, a home delivery, or both. */
export function hasHomeTrip(order) {
  return order?.type === 'home_pickup' || order?.returnMethod === 'home_delivery'
}

const FINISHED = ['delivered', 'claimed', 'cancelled']

/** The customer can pin (or re-pin) from the tracking link while a trip to their door is still ahead. */
export function canCustomerPin(order) {
  if (!hasHomeTrip(order) || FINISHED.includes(order.status)) return false
  // A drop-off that goes back home: the trip is the delivery, still ahead until delivered.
  return true
}

/** The rider can pin only during their trip, and only when the customer has no pin yet. */
export function canRiderPin(order, customer) {
  return TRIP_STATUSES.includes(order?.status) && !customerPin(customer)
}

/** "Pinned by the customer" / "Pinned by the rider" / "Pinned by the shop" */
export function pinnedByLabel(by) {
  return { customer: 'Pinned by the customer', rider: 'Pinned by the rider', staff: 'Pinned by the shop' }[by] ?? 'Pinned'
}

/**
 * Google Maps directions (an ordinary link, no API key): straight to the pin
 * when there is one, otherwise a search for the typed address.
 */
export function directionsUrl(address, pin = null) {
  const destination = pin && isValidCoords(pin.lat, pin.lng) ? `${pin.lat},${pin.lng}` : address ?? ''
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
}
