// Rider cash for Reports: collected at the door, handed in, still with the rider.
// Riders never record payments; staff record the cash on the order when it is handed in.

import { cashWithRider } from '../utils/payments.js'
import { toDateKey } from '../utils/format.js'

/** Per-rider cash for one day (Reports). */
export function riderMoney(data, day = toDateKey(new Date())) {
  return data.riders
    .map((r) => {
      const mine = data.orders.filter((o) => o.riderCash?.by === r.id)
      const sum = (list) => list.reduce((s, o) => s + o.riderCash.amount, 0)
      return {
        riderId: r.id,
        name: r.name,
        cashCollected: sum(mine.filter((o) => toDateKey(o.riderCash.at) === day)),
        handedIn: sum(mine.filter((o) => o.riderCash.handedInAt && toDateKey(o.riderCash.handedInAt) === day)),
        cashWithRider: sum(mine.filter(cashWithRider)),
      }
    })
    .filter((r) => r.cashCollected || r.handedIn || r.cashWithRider)
}
