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
// - Temporary slot: when an order needs more than the day has left, the rest
//   (order.overflow sessions) goes to that day's temporary slot, and the same
//   number of slots is held on the next day, so the load is secured there.
//   If the shop finishes the day's work, it can wash the order that day (the
//   next day's hold is then let go). If not, the order moves to the next day,
//   where its room is already held.
// - The temporary slot has its own daily limit (Settings, 0 = none). When it is
//   full too, a new order is booked on a later day.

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

/** The day the order was booked for (before any rollover). */
function plannedDay(order) {
  return order.washDate ?? order.pickup?.date ?? toDateKey(order.createdAt)
}

/** "2026-11-08" → "2026-11-09" */
export function nextDay(key) {
  const [y, m, d] = key.split('-').map(Number)
  return toDateKey(new Date(y, m - 1, d + 1))
}

/**
 * Sessions of an order in its day's temporary slot. 0 once it moved to the next day
 * (it then counts there in full) or was started on another day.
 */
export function overflowOf(order, today = toDateKey(new Date())) {
  const k = Math.min(Number(order.overflow) || 0, sessionsNeeded(order))
  if (!k || order.status === 'cancelled') return 0
  return washDay(order, today) === plannedDay(order) ? k : 0
}

/** A home pickup still waiting to be picked up after its date: staff must reschedule it. */
export function pickupMissed(order, today = toDateKey(new Date())) {
  return order.status === 'pickup_scheduled' && Boolean(order.pickup?.date) && order.pickup.date < today
}

/**
 * @returns {{ date: string, used: number, capacity: number, left: number|null, temp: number, tempCapacity: number, tempLeft: number }}
 *   left is null when there is no limit; temp: sessions in the day's temporary slot (tempCapacity at most)
 */
export function slotsFor(orders, capacity, date, { today = toDateKey(new Date()), excludeId, tempCapacity = 0 } = {}) {
  let used = 0
  let temp = 0
  for (const o of orders) {
    if (o.status === 'cancelled' || o.id === excludeId) continue
    const day = washDay(o, today)
    const k = overflowOf(o, today)
    if (day === date) {
      used += sessionsNeeded(o) - k
      temp += k
    } else if (k && !o.startedAt && nextDay(day) === date) {
      used += k // held for the temporary slot's load
    }
  }
  const limit = Number(capacity) || 0
  const tempLimit = Number(tempCapacity) || 0
  return { date, used, capacity: limit, left: limit ? Math.max(0, limit - used) : null, temp, tempCapacity: tempLimit, tempLeft: Math.max(0, tempLimit - temp) }
}

export function hasRoom(slots, need = 1) {
  return slots.left == null || slots.left >= need
}

/**
 * Sessions that would go to the day's temporary slot: 0 when the order fits, null when
 * the temporary slot can't take the rest (it is full, or the next day has no room to hold it).
 * `slots.nextLeft` is the next day's slots left (null: no limit).
 */
export function overflowFor(slots, need = 1) {
  if (hasRoom(slots, need)) return 0
  if (slots.nextLeft === undefined) return null
  const rest = need - slots.left
  if (rest > (slots.tempLeft ?? 0)) return null
  return slots.nextLeft == null || slots.nextLeft >= rest ? rest : null
}

/** The order can be booked on this day, in its slots or partly in the temporary slot. */
export function canBook(slots, need = 1) {
  return overflowFor(slots, need) != null
}

/** "5 slots left" / "Full" / "" (no limit) */
export function slotsLabel(slots) {
  if (!slots || slots.left == null) return ''
  if (slots.left === 0) return 'Full'
  return `${slots.left} ${slots.left === 1 ? 'slot' : 'slots'} left`
}

/**
 * Select options for a list of days. A day without room for `need` sessions shows how many
 * go to its temporary slot; it is disabled only when the next day can't hold them either.
 */
export function dayOptions(days, slots, need = 1) {
  return days.map((d) => {
    const s = slots?.find((x) => x.date === d.value) // null while loading
    const extra = s ? overflowFor(s, need) : 0
    const note = !s ? '' : extra ? `${slotsLabel(s)} · ${extra} to temporary slot` : slotsLabel(s)
    return { value: d.value, label: note ? `${d.label} · ${note}` : d.label, disabled: Boolean(s) && extra === null }
  })
}
