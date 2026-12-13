// Payment checks (staff): cash riders must hand in, and e-wallet verification.
// Riders never record payments; staff record the cash when it is handed in.

import { getData, mutate, respond } from './store.js'
import { cashWithRider, needsVerification } from '../utils/payments.js'
import { toDateKey } from '../utils/format.js'
import { recordPayment } from './orders.js'

const METHOD_LABELS = { cash: 'Cash', gcash: 'GCash', maya: 'Maya', bank: 'Bank' }

function nameOf(data, id) {
  return [...data.staff, ...data.riders].find((u) => u.id === id)?.name ?? null
}

const customerName = (data, o) => data.customers.find((c) => c.id === o.customerId)?.name ?? ''

function paymentLine(data, o) {
  return {
    orderId: o.id,
    customerName: customerName(data, o),
    amount: o.payment.amount,
    method: o.payment.method,
    methodLabel: METHOD_LABELS[o.payment.method] ?? o.payment.method,
    reference: o.payment.reference ?? '',
    paidAt: o.payment.paidAt,
    recordedByName: nameOf(data, o.payment.recordedBy),
  }
}

function findOrder(data, id) {
  const o = data.orders.find((x) => x.id === id)
  if (!o) throw new Error(`Order ${id} not found`)
  return o
}

/** Cash each rider collected at the door and still has to hand in (oldest first). */
function cashByRider(data) {
  return data.riders
    .map((r) => {
      const items = data.orders
        .filter((o) => cashWithRider(o) && o.riderCash.by === r.id)
        .map((o) => ({ orderId: o.id, customerName: customerName(data, o), amount: o.riderCash.amount, at: o.riderCash.at }))
        .sort((a, b) => a.at.localeCompare(b.at))
      return { rider: { id: r.id, name: r.name }, items, total: items.reduce((s, i) => s + i.amount, 0) }
    })
    .filter((r) => r.items.length)
}

/**
 * Everything staff must check: cash riders still hold, e-wallet payments to
 * verify, and payments marked not received.
 */
export async function getPaymentChecks() {
  const data = getData()
  const cash = cashByRider(data)
  const toVerify = data.orders.filter(needsVerification).map((o) => paymentLine(data, o)).sort((a, b) => a.paidAt.localeCompare(b.paidAt))
  const problems = data.orders
    .filter((o) => o.payment?.problem && !o.payment.refundedAt)
    .map((o) => ({ ...paymentLine(data, o), problem: { ...o.payment.problem, byName: nameOf(data, o.payment.problem.by) } }))
  return respond({ cash, toVerify, problems, count: cash.reduce((s, r) => s + r.items.length, 0) + toVerify.length })
}

/**
 * The rider handed in all the cash they hold: staff record every one of those
 * orders as paid in cash at once.
 * @returns {Promise<{ count: number, total: number }>}
 */
export async function recordRiderCash(riderId, { by = null } = {}) {
  const data = getData()
  if (!data.riders.some((r) => r.id === riderId)) throw new Error('Rider not found')
  const orders = data.orders.filter((o) => cashWithRider(o) && o.riderCash.by === riderId)
  if (!orders.length) throw new Error('This rider has no cash to hand in.')
  for (const o of orders) await recordPayment(o.id, { method: 'cash', by })
  return respond({ count: orders.length, total: orders.reduce((s, o) => s + o.riderCash.amount, 0) })
}

/** Staff found this e-wallet / bank payment in the shop's account. */
export async function verifyPayment(orderId, { by = null } = {}) {
  mutate((data) => {
    const o = findOrder(data, orderId)
    if (!needsVerification(o)) throw new Error('This payment has nothing to verify.')
    o.payment.verifiedAt = new Date().toISOString()
    o.payment.verifiedBy = by
  })
  return respond(true)
}

/** Staff could NOT find this e-wallet / bank payment: flag it for the owner to follow up. */
export async function reportPaymentNotReceived(orderId, { note = '', by = null } = {}) {
  if (!note.trim()) throw new Error('Say what you found, e.g. “No GCash payment with this reference”.')
  mutate((data) => {
    const o = findOrder(data, orderId)
    if (!needsVerification(o)) throw new Error('This payment has nothing to verify.')
    o.payment.problem = { note: note.trim(), at: new Date().toISOString(), by }
  })
  return respond(true)
}

/** Owner settled a flagged payment (the customer paid after all, or the loss was handled). */
export async function resolvePaymentProblem(orderId, { by = null } = {}) {
  mutate((data) => {
    const o = findOrder(data, orderId)
    if (!o.payment?.problem) throw new Error('This payment has no problem to resolve.')
    o.payment.problem = { ...o.payment.problem, resolvedAt: new Date().toISOString(), resolvedBy: by }
    o.payment.verifiedAt = new Date().toISOString()
    o.payment.verifiedBy = by
  })
  return respond(true)
}

/** Per-rider cash for one day (Reports): collected at the door, handed in, still with the rider. */
export function riderMoney(data, day = toDateKey(new Date())) {
  return data.riders
    .map((r) => {
      const mine = data.orders.filter((o) => o.riderCash?.by === r.id)
      const sum = (list, f) => list.reduce((s, o) => s + f(o), 0)
      const collectedToday = mine.filter((o) => toDateKey(o.riderCash.at) === day)
      const handedInToday = mine.filter((o) => o.riderCash.handedInAt && toDateKey(o.riderCash.handedInAt) === day)
      const withRider = mine.filter(cashWithRider)
      return {
        riderId: r.id,
        name: r.name,
        cashCollected: sum(collectedToday, (o) => o.riderCash.amount),
        handedIn: sum(handedInToday, (o) => o.riderCash.amount),
        cashWithRider: sum(withRider, (o) => o.riderCash.amount),
        deliveries: collectedToday.length,
      }
    })
    .filter((r) => r.cashCollected || r.handedIn || r.cashWithRider)
}

