// Payment checks. Only staff record payments:
//   - At the door the rider takes CASH only and marks the order delivered with
//     "cash collected" (order.riderCash). The order stays unpaid, "cash with
//     rider", until the rider hands the cash in and staff record the payment.
//   - E-wallet and bank payments stay "to verify" until staff find them in the
//     shop's GCash / Maya / bank app.
// Pure functions, used by the API and the screens.

export const EWALLET_METHODS = ['gcash', 'maya', 'bank']

/** The rider collected cash at the door and hasn't handed it in yet. */
export function cashWithRider(order) {
  return Boolean(order.riderCash && !order.riderCash.handedInAt && !order.payment)
}

/** An e-wallet or bank payment nobody has checked in the shop's account yet. */
export function needsVerification(order) {
  const p = order.payment && !order.payment.refundedAt ? order.payment : null
  return Boolean(p && EWALLET_METHODS.includes(p.method) && !p.verifiedAt && !p.problem)
}

/**
 * Where the payment stands, for badges and the Payment card, or null when
 * there is nothing to show (cash taken at the counter).
 * @returns {{ tone: 'warning'|'success'|'danger', text: string } | null}
 */
export function paymentCheck(order) {
  if (cashWithRider(order)) return { tone: 'warning', text: 'Cash with rider' }
  const p = order.payment && !order.payment.refundedAt ? order.payment : null
  if (!p) return null
  if (p.problem && !p.problem.resolvedAt) return { tone: 'danger', text: 'Payment not received' }
  if (p.handedInBy) return { tone: 'success', text: 'Cash handed in by rider' }
  if (needsVerification(order)) return { tone: 'warning', text: 'To verify' }
  if (p.verifiedAt) return { tone: 'success', text: 'Verified' }
  return null
}
