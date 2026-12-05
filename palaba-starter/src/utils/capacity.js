// Laundry slots: a daily washing capacity counted in sessions (7 kg each).
//
// - An order takes its slots on its wash day: the day washing started, else the
//   planned day (drop-off: the chosen wash day; home pickup: the pickup date).
// - Orders still waiting after their planned day roll over to today.
// - An order that isn't weighed yet holds 1 session.
// - Capacity 0 (or not set) means no limit.

import { sessionsFor } from './pricing.js'
import { toDateKey } from './format.js'

/** Sessions an order holds: from its weight, at least 1. */
export function sessionsNeeded(order) {
  return Math.max(1, sessionsFor(order.kg))
}

/** The day ("2026-11-08") an order counts against. */
export function washDay(order, today = toDateKey(new Date())) {
  if (order.startedAt) return toDateKey(order.startedAt)
  const planned = order.washDate ?? order.pickup?.date ?? toDateKey(order.createdAt)
  return planned > today ? planned : today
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
