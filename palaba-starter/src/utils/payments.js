// Payment checks: a second person confirms money the shop didn't see arrive.
//   - Cash a rider collected stays "with the rider" until staff count it at
//     the end of the day (cash turnover).
//   - E-wallet and bank payments stay "to verify" until staff find them in the
//     shop's GCash / Maya / bank app.
// Pure functions, used by the API and the screens.

export const EWALLET_METHODS = ['gcash', 'maya', 'bank']

/** Recorded by a rider (rider ids start with "r-"). */
export function collectedByRider(payment) {
  return typeof payment?.recordedBy === 'string' && payment.recordedBy.startsWith('r-')
}

const live = (order) => (order.payment && !order.payment.refundedAt ? order.payment : null)

/** Cash a rider collected that hasn't been turned over to the shop yet. */
export function cashWithRider(order) {
  const p = live(order)
  return Boolean(p && p.method === 'cash' && collectedByRider(p) && !p.turnoverId)
}

/** An e-wallet or bank payment nobody has checked in the shop's account yet. */
export function needsVerification(order) {
  const p = live(order)
  return Boolean(p && EWALLET_METHODS.includes(p.method) && !p.verifiedAt && !p.problem)
}

/**
 * Where the payment stands, for badges and the Payment card, or null when
 * there is nothing to check (cash taken at the counter).
 * @returns {{ tone: 'warning'|'success'|'danger', text: string } | null}
 */
export function paymentCheck(order) {
  const p = live(order)
  if (!p) return null
  if (p.problem) return { tone: 'danger', text: 'Payment not received' }
  if (cashWithRider(order)) return { tone: 'warning', text: 'Cash with rider' }
  if (p.turnoverId) return { tone: 'success', text: 'Cash turned over' }
  if (needsVerification(order)) return { tone: 'warning', text: 'To verify' }
  if (p.verifiedAt) return { tone: 'success', text: 'Verified' }
  return null
}
