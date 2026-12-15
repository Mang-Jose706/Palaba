// Rider API (mock): today's trips, pickups at the door, deliveries, problems.
// Business rules come from src/utils; the API enforces them.

import { formatPeso, orderPrice, orderTotal } from '../utils/pricing.js'
import { isPaid } from '../utils/orderRules.js'
import { toDateKey } from '../utils/format.js'
import { PIN_SOURCES, TRIP_STATUSES, canRiderPin, pinFields } from '../utils/location.js'
import { getData, mutate, respond, snapshot } from './store.js'
import { getOrder, changeStatus } from './orders.js'
import { cashWithRider } from '../utils/payments.js'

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
  // Picked up and still in the vehicle: to drop off at the shop.
  const inVehicle = mine.filter((o) => o.status === 'picked_up').sort((a, b) => String(a.pickedUpAt).localeCompare(String(b.pickedUpAt)))
  const deliveredToday = mine.filter((o) => o.status === 'delivered' && o.closedAt && toDateKey(o.closedAt) === today)
  const pickedUpToday = mine.filter((o) => o.pickedUpAt && toDateKey(o.pickedUpAt) === today)
  const done = [...new Set([...deliveredToday, ...pickedUpToday])]

  return respond({
    now: nowTrips,
    later,
    done,
    toCollectOnDelivery: nowTrips.filter((o) => !isPaid(o)).reduce((s, o) => s + (orderTotal(o) ?? 0), 0),
    // Cash this rider collected at the door and still has to hand in at the shop.
    cashToHandIn: data.orders.filter((o) => cashWithRider(o) && o.riderCash.by === riderId).reduce((s, o) => s + o.riderCash.amount, 0),
    pickups: later.length,
    tripCount: nowTrips.length + later.length,
    inVehicle,
    // Report: what the rider finished today.
    report: { pickups: pickedUpToday.length, deliveries: deliveredToday.length },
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
 * Finish a pickup at the door (status → picked_up: the laundry is in the
 * rider's vehicle). It becomes received when the rider drops it off at the shop.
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
  return changeStatus(id, 'picked_up', { by: riderId })
}

/**
 * The rider dropped laundry off at the shop: one or many picked-up orders at
 * once (status → received). Only the rider's own, picked-up orders.
 * @returns {Promise<{ dropped: string[] }>}
 */
export async function dropOffAtShop(ids, { riderId }) {
  const list = [...new Set((ids ?? []).filter(Boolean))]
  if (!list.length) throw new Error('Choose the orders you dropped off.')
  for (const id of list) {
    const o = findRiderOrder(getData(), id, riderId)
    if (!riderId || o.riderId !== riderId) throw new Error('This trip is not assigned to you.')
    if (o.status !== 'picked_up') throw new Error(`${id} is not in your vehicle.`)
  }
  const at = new Date().toISOString()
  for (const id of list) {
    mutate((data) => {
      findRiderOrder(data, id, riderId).droppedOffAt = at
    })
    await changeStatus(id, 'received', { by: riderId })
  }
  return respond({ dropped: list })
}

/**
 * At the door, the rider pins the customer's spot when the customer hasn't, so
 * the next trip goes straight there. Only during the rider's own trip, and
 * never over a pin the customer (or shop) already set.
 */
export async function pinCustomerLocation(id, { riderId, lat, lng, accuracy = null }) {
  const fields = pinFields({ lat, lng, accuracy }, PIN_SOURCES.rider)
  mutate((data) => {
    const o = findRiderOrder(data, id, riderId)
    if (!riderId || o.riderId !== riderId) throw new Error('This trip is not assigned to you.')
    if (!TRIP_STATUSES.includes(o.status)) throw new Error('This trip is already done.')
    const customer = data.customers.find((c) => c.id === o.customerId)
    if (!customer) throw new Error('Customer not found')
    if (!canRiderPin(o, customer)) throw new Error('This customer already has a pinned location.')
    Object.assign(customer, fields)
  })
  return getRiderTrip(id, riderId)
}

/**
 * Mark delivered. Riders never record payments: when the order is unpaid, the
 * rider confirms they collected the full amount in CASH (`cashCollected`), and
 * the order stays unpaid, "cash with rider", until staff record it when the
 * cash is handed in at the shop (rule 2).
 * @param {{ riderId, cashCollected?: boolean }} input
 */
export async function completeDelivery(id, { riderId, cashCollected = false }) {
  const o = findRiderOrder(getData(), id, riderId)
  if (o.status !== 'out_for_delivery') throw new Error('This order is not out for delivery.')
  if (!isPaid(o)) {
    if (!cashCollected) throw new Error(`Collect the full ${formatPeso(orderTotal(o))} in cash first.`)
    mutate((data) => {
      const x = findRiderOrder(data, id, riderId)
      x.riderCash = { amount: orderTotal(x), at: new Date().toISOString(), by: riderId }
    })
  }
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
