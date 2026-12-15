// Laundry slots: a daily washing capacity counted in sessions (7 kg each).
//
// - An order takes its slots on its wash day: the day washing started, else the
//   planned day (drop-off: the chosen wash day; home pickup: the pickup date).
// - Laundry already at the shop and not washed after its planned day rolls
//   over to today (it still has to be washed).
// - A home pickup whose date passed without being picked up does NOT roll over:
//   the laundry isn't at the shop. It stays on its past day (so it takes no
//   room today or later) until staff reschedule it (see pickupMissed).
// - An order that isn't weighed yet holds 1 session.
// - Each bulky item (comforter, blanket…) takes a session of its own.
// - Capacity 0 (or not set) means no limit.

import { bulkyCount, sessionsFor } from './pricing.js'
import { toDateKey } from './format.js'

/** Sessions an order holds: its clothes by weight plus one per bulky item, at least 1. */
export function sessionsNeeded(order) {
  const pieces = bulkyCount(order.bulky)
  const clothes = order.kg == null ? (pieces ? 0 : 1) : sessionsFor(order.kg)
  return Math.max(1, clothes + pieces)
}

/** The day ("2026-11-08") an order counts against. */
export function washDay(order, today = toDateKey(new Date())) {
  if (order.startedAt) return toDateKey(order.startedAt)
  const planned = order.washDate ?? order.pickup?.date ?? toDateKey(order.createdAt)
  if (planned > today) return planned
  return pickupMissed(order, today) ? planned : today
}

/** A home pickup still waiting to be picked up after its date: staff must reschedule it. */
export function pickupMissed(order, today = toDateKey(new Date())) {
  return order.status === 'pickup_scheduled' && Boolean(order.pickup?.date) && order.pickup.date < today
}

/**
 * @returns {{ date: string, used: number, capacity: number, left: number|null }}  left is null when there is no limit
 */
export function slotsFor(orders, capacity, date, { today, excludeId } = {}) {
  const used = orders
    .filter((o) => o.status !== 'cancelled' && o.id !== excludeId && washDay(o, today) === date)
    .reduce((sum, o) => sum + sessionsNeeded(o), 0)
  const limit = Number(capacity) || 0
  return { date, used, capacity: limit, left: limit ? Math.max(0, limit - used) : null }
}

export function hasRoom(slots, need = 1) {
  return slots.left == null || slots.left >= need
}

/** "5 slots left" / "Full" / "" (no limit) */
export function slotsLabel(slots) {
  if (!slots || slots.left == null) return ''
  if (slots.left === 0) return 'Full'
  return `${slots.left} ${slots.left === 1 ? 'slot' : 'slots'} left`
}

/** Select options for a list of days; days without room for `need` sessions are disabled. */
export function dayOptions(days, slots, need = 1) {
  return days.map((d) => {
    const s = slots?.find((x) => x.date === d.value) // null while loading
    const note = slotsLabel(s)
    return { value: d.value, label: note ? `${d.label} · ${note}` : d.label, disabled: Boolean(s) && !hasRoom(s, need) }
  })
}
