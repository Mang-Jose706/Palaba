// Payment checks (staff): cash turnover from riders, and e-wallet verification.

import { getData, mutate, newId, respond } from './store.js'
import { formatPeso } from '../utils/pricing.js'
import { cashWithRider, EWALLET_METHODS, needsVerification } from '../utils/payments.js'
import { toDateKey } from '../utils/format.js'

const METHOD_LABELS = { cash: 'Cash', gcash: 'GCash', maya: 'Maya', bank: 'Bank' }

function nameOf(data, id) {
  return [...data.staff, ...data.riders].find((u) => u.id === id)?.name ?? null
}

function line(data, o) {
  return {
    orderId: o.id,
    customerName: data.customers.find((c) => c.id === o.customerId)?.name ?? '',
    amount: o.payment.amount,
    method: o.payment.method,
    methodLabel: METHOD_LABELS[o.payment.method] ?? o.payment.method,
    reference: o.payment.reference ?? '',
    paidAt: o.payment.paidAt,
    recordedBy: o.payment.recordedBy ?? null,
    recordedByName: nameOf(data, o.payment.recordedBy),
  }
}

function findOrder(data, id) {
  const o = data.orders.find((x) => x.id === id)
  if (!o) throw new Error(`Order ${id} not found`)
  return o
}

/** Cash each rider still has to turn over (oldest first). */
function pendingCashByRider(data) {
  return data.riders
    .map((r) => {
      const items = data.orders
        .filter((o) => cashWithRider(o) && o.payment.recordedBy === r.id)
        .map((o) => line(data, o))
        .sort((a, b) => a.paidAt.localeCompare(b.paidAt))
      return { rider: { id: r.id, name: r.name }, items, total: items.reduce((s, i) => s + i.amount, 0) }
    })
    .filter((r) => r.items.length)
}

/**
 * Everything staff must check: riders' cash to receive, e-wallet payments to
 * verify, and payments marked not received.
 */
export async function getPaymentChecks() {
  const data = getData()
  const toVerify = data.orders.filter(needsVerification).map((o) => line(data, o)).sort((a, b) => a.paidAt.localeCompare(b.paidAt))
  const problems = data.orders
    .filter((o) => o.payment?.problem && !o.payment.refundedAt)
    .map((o) => ({ ...line(data, o), problem: { ...o.payment.problem, byName: nameOf(data, o.payment.problem.by) } }))
  const turnovers = [...(data.turnovers ?? [])]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 10)
    .map((t) => ({ ...t, riderName: nameOf(data, t.riderId), byName: nameOf(data, t.by) }))
  const cash = pendingCashByRider(data)
  return respond({ cash, toVerify, problems, turnovers, count: cash.length + toVerify.length })
}

/**
 * Staff counted the cash a rider handed over. Every cash payment the rider
 * still held is marked turned over. When the count differs from what the
 * rider recorded, a note is required and the difference is kept.
 * @param {{ received: number, note?: string, by?: string }} input
 */
export async function receiveRiderCash(riderId, { received, note = '', by = null } = {}) {
  const amount = Number(received)
  if (received === '' || received == null || !Number.isFinite(amount) || amount < 0) throw new Error('Enter the cash you counted.')
  const turnover = mutate((data) => {
    if (!data.riders.some((r) => r.id === riderId)) throw new Error('Rider not found')
    const orders = data.orders.filter((o) => cashWithRider(o) && o.payment.recordedBy === riderId)
    if (!orders.length) throw new Error('This rider has no cash to turn over.')
    const expected = orders.reduce((s, o) => s + o.payment.amount, 0)
    if (amount !== expected && !note.trim()) {
      throw new Error(`The rider recorded ${formatPeso(expected)}. Add a note explaining the difference.`)
    }
    const t = {
      id: newId('t'),
      riderId,
      at: new Date().toISOString(),
      by,
      expected,
      received: amount,
      note: note.trim(),
      orderIds: orders.map((o) => o.id),
    }
    data.turnovers = [...(data.turnovers ?? []), t]
    for (const o of orders) o.payment.turnoverId = t.id
    return t
  })
  return respond(turnover)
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

/** Per-rider money for one day (Reports). */
export function riderMoney(data, day = toDateKey(new Date())) {
  return data.riders
    .map((r) => {
      const mine = data.orders.filter((o) => o.payment && !o.payment.refundedAt && o.payment.recordedBy === r.id)
      const today = mine.filter((o) => toDateKey(o.payment.paidAt) === day)
      const sum = (list) => list.reduce((s, o) => s + o.payment.amount, 0)
      const turnovers = (data.turnovers ?? []).filter((t) => t.riderId === r.id && toDateKey(t.at) === day)
      return {
        riderId: r.id,
        name: r.name,
        cashCollected: sum(today.filter((o) => o.payment.method === 'cash')),
        ewalletCollected: sum(today.filter((o) => EWALLET_METHODS.includes(o.payment.method))),
        turnedOver: turnovers.reduce((s, t) => s + t.received, 0),
        short: turnovers.reduce((s, t) => s + Math.max(0, t.expected - t.received), 0),
        cashWithRider: sum(mine.filter((o) => cashWithRider(o))),
        payments: today.length,
      }
    })
    .filter((r) => r.payments || r.cashWithRider || r.turnedOver)
}

