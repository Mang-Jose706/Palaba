// Rider cash. Only staff record payments: at the door the rider takes CASH
// only and marks the order delivered with "cash collected" (order.riderCash).
// The order stays unpaid, "cash with rider", until the rider hands the cash in
// and staff record the payment on the order.
// Pure functions, used by the API and the screens.

/** The rider collected cash at the door and hasn't handed it in yet. */
export function cashWithRider(order) {
  return Boolean(order.riderCash && !order.riderCash.handedInAt && !order.payment)
}

/**
 * Where rider cash stands, for the Payment card, or null when there's nothing to show.
 * @returns {{ tone: 'warning'|'success', text: string } | null}
 */
export function paymentCheck(order) {
  if (cashWithRider(order)) return { tone: 'warning', text: 'Cash with rider' }
  if (order.payment && !order.payment.refundedAt && order.payment.handedInBy) return { tone: 'success', text: 'Cash handed in by rider' }
  return null
}
