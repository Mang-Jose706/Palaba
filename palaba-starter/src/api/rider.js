// Rider API (mock): today's trips, pickups at the door, deliveries, problems.
// Business rules come from src/utils; the API enforces them.

import { orderPrice, orderTotal } from '../utils/pricing.js'
import { isPaid } from '../utils/orderRules.js'
import { toDateKey } from '../utils/format.js'
import { TRIP_STATUSES, isValidCoords } from '../utils/location.js'
import { getData, mutate, respond, snapshot } from './store.js'
import { getOrder, changeStatus } from './orders.js'
import { sendOrderText } from './sms.js'
import { cashWithRider } from '../utils/payments.js'

/** Payment methods a rider can take at the door. */
export const RIDER_PAYMENT_METHODS = [
  { id: 'cash', label: 'Cash' },
  { id: 'gcash', label: 'GCash' },
  { id: 'maya', label: 'Maya' },
]

function withPeople(data, o) {
  return {
    ...o,
    customer: data.customers.find((c) => c.id === o.customerId) ?? null,
    rider: data.riders.find((r) => r.id === o.riderId) ?? null,
    price: orderPrice(o),
  }
}

function findRiderOrder(data, id, riderId) {
  const order = data.orders.find((o) => o.id === id)
  if (!order) throw new Error(`Order ${id} not found`)
  if (riderId && order.riderId !== riderId) throw new Error('This trip is not assigned to you.')
  return order
}

/**
 * Everything the rider's "Today's trips" page needs.
 * - now: deliveries on the way
 * - later: today's scheduled pickups, earliest first
 * - done: pickups and deliveries finished today
 */
export async function getRiderDay(riderId, now = new Date()) {
  const data = getData()
  const today = toDateKey(now)
  const mine = data.orders.filter((o) => o.riderId === riderId).map((o) => withPeople(data, o))

  const nowTrips = mine.filter((o) => o.status === 'out_for_delivery')
  const later = mine
    // Today's pickups plus overdue ones (e.g. "try again" after a missed pickup).
    .filter((o) => o.status === 'pickup_scheduled' && o.pickup?.date && o.pickup.date <= today)
    .map((o) => ({ ...o, overdue: o.pickup.date < today }))
    .sort((a, b) => a.pickup.date.localeCompare(b.pickup.date) || a.createdAt.localeCompare(b.createdAt))
  const done = mine.filter(
    (o) =>
      (o.status === 'delivered' && o.closedAt && toDateKey(o.closedAt) === today) ||
      (o.pickedUpAt && toDateKey(o.pickedUpAt) === today),
  )

  return respond({
    now: nowTrips,
    later,
    done,
    toCollectOnDelivery: nowTrips.filter((o) => !isPaid(o)).reduce((s, o) => s + (orderTotal(o) ?? 0), 0),
    // Cash this rider collected and still has to hand to the shop.
    cashToTurnOver: data.orders.filter((o) => cashWithRider(o) && o.payment.recordedBy === riderId).reduce((s, o) => s + o.payment.amount, 0),
    pickups: later.length,
    tripCount: nowTrips.length + later.length,
  })
}

/** One of the rider's own trips. */
export async function getRiderTrip(id, riderId) {
  const data = getData()
  return respond(withPeople(data, findRiderOrder(data, id, riderId)))
}

/** The rider tapped Call: keep a record so the shop can see attempts. */
export async function logRiderCall(id, riderId) {
  mutate((data) => {
    const o = findRiderOrder(data, id, riderId)
    o.calls = [...(o.calls ?? []), { at: new Date().toISOString(), by: riderId }]
  })
  return respond(true)
}

/**
 * Finish a pickup at the door and mark it picked up (status → received).
 * The rider never weighs: staff weigh at the shop and set the price, and the
 * order stays Unpaid until the full amount is recorded.
 *
 * @param {{ riderId, bags?, note? }} input
 */
export async function completePickup(id, { riderId, bags, note = '' }) {
  const before = findRiderOrder(getData(), id, riderId)
  if (before.status !== 'pickup_scheduled') throw new Error('This pickup is already done.')
  if (bags != null && !(Number(bags) >= 1)) throw new Error('Enter the number of bags')

  mutate((data) => {
    const o = findRiderOrder(data, id, riderId)
    if (bags != null) o.bags = Number(bags)
    if (note.trim()) o.notes = [o.notes, `Rider: ${note.trim()}`].filter(Boolean).join('\n')
    o.pickedUpAt = new Date().toISOString()
  })
  return changeStatus(id, 'received', { by: riderId })
}

/** The assigned rider's GPS position while on a pickup or delivery trip. */
export async function shareLocation(id, { riderId, lat, lng, accuracy = null }) {
  if (!isValidCoords(lat, lng)) throw new Error('That location is not valid.')
  mutate((data) => {
    const o = findRiderOrder(data, id, riderId)
    if (!riderId || o.riderId !== riderId) throw new Error('This trip is not assigned to you.')
    if (!TRIP_STATUSES.includes(o.status)) throw new Error('This trip is already done.')
    o.live = { lat, lng, accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null, at: new Date().toISOString() }
  })
  return respond(true)
}

export async function stopSharingLocation(id, { riderId }) {
  mutate((data) => {
    findRiderOrder(data, id, riderId).live = null
  })
  return respond(true)
}

/** Record the FULL payment at the door on delivery (rule 2). */
export async function recordDeliveryPayment(id, { riderId, method, reference = '' }) {
  if (!RIDER_PAYMENT_METHODS.some((m) => m.id === method)) throw new Error('Choose how the customer paid')
  if (method !== 'cash' && !reference.trim()) throw new Error('Enter the reference number')
  const updated = mutate((data) => {
    const o = findRiderOrder(data, id, riderId)
    if (o.status !== 'out_for_delivery') throw new Error('This order is not out for delivery.')
    if (isPaid(o)) throw new Error('This order is already paid.')
    o.payment = { method, reference: reference.trim(), amount: orderTotal(o), paidAt: new Date().toISOString(), recordedBy: riderId }
    return snapshot(o)
  })
  // Receipt text: the customer confirms the rider really took the money.
  await sendOrderText('payment_received', updated)
  return getOrder(id)
}

/** Mark delivered — refused while unpaid (rule 2, enforced in changeStatus too). */
export async function completeDelivery(id, { riderId }) {
  findRiderOrder(getData(), id, riderId)
  return changeStatus(id, 'delivered', { by: riderId })
}

/**
 * The rider couldn't finish a trip. The shop sees it on the order. No text is
 * sent to the customer (rule 5: texts only when the customer must act); the
 * shop contacts them.
 * @param {{ riderId, reason, nextStep?: 'try_later'|'shop_will_call', note? }} input
 */
export async function reportTripProblem(id, { riderId, reason, nextStep = 'shop_will_call', note = '' }) {
  if (!reason?.trim()) throw new Error('Choose what happened')
  const updated = mutate((data) => {
    const o = findRiderOrder(data, id, riderId)
    if (!['pickup_scheduled', 'out_for_delivery'].includes(o.status)) throw new Error('This trip is already done.')
    o.live = null
    o.tripIssues = [
      ...(o.tripIssues ?? []),
      {
        trip: o.status === 'pickup_scheduled' ? 'pickup' : 'delivery',
        reason: reason.trim(),
        nextStep,
        note: note.trim(),
        at: new Date().toISOString(),
        by: riderId,
      },
    ]
    return snapshot(o)
  })
  return respond(updated)
}
