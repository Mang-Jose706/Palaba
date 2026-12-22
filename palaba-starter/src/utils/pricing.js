// Palaba pricing — the ONE place prices are calculated (CLAUDE.md rule 1).
//
// - Price is per washing session. One session holds up to 7 kg.
// - Weight is rounded UP to the whole kg.
// - Each kg over 7 adds 1/7 of the session price.
//   Example: 10 kg wash, dry & fold = 175 + 3 × 25 = ₱250.
// - Pickup fee, delivery fee and rush fee are flat amounts from Settings.
// - Bulky items (comforters, blankets…) are priced per piece and each takes a
//   whole washing session; an order can be bulky items only (0 kg of clothes).
// - A discount (student, senior citizen, PWD, or loyalty) is a percent the owner
//   sets in Settings. It is taken off the laundry and bulky items only, not off
//   the pickup, delivery or rush fees. One discount per order (no stacking).

export const SESSION_KG = 7

export const SERVICES = {
  wash_dry: { id: 'wash_dry', label: 'Wash & dry' },
  wash_dry_fold: { id: 'wash_dry_fold', label: 'Wash, dry & fold' },
}

/** Pieces of bulky items on an order: [{ id, label, qty, price }]. */
export function bulkyCount(bulky = []) {
  return (bulky ?? []).reduce((n, b) => n + (Number(b.qty) || 0), 0)
}

/** Price of the bulky items: each piece at its own price. */
export function bulkyTotal(bulky = []) {
  return (bulky ?? []).reduce((sum, b) => sum + (Number(b.qty) || 0) * (Number(b.price) || 0), 0)
}

/**
 * Bulky items for a new order from what staff picked ({ comforter: 2 }), with
 * the label and price copied from Settings (later price changes don't affect it).
 */
export function bulkyFromSettings(picked = {}, settings = {}) {
  return (settings.bulkyItems ?? [])
    .map((item) => ({ id: item.id, label: item.label, qty: Math.max(0, Math.floor(Number(picked[item.id]) || 0)), price: Number(item.price) || 0 }))
    .filter((b) => b.qty > 0)
}

// ── discounts ────────────────────────────────────────────────────────

export const DISCOUNT_KINDS = {
  student: { label: 'Student', needsId: true, idLabel: 'Student ID number' },
  senior: { label: 'Senior citizen', needsId: true, idLabel: 'Senior citizen ID number' },
  pwd: { label: 'PWD', needsId: true, idLabel: 'PWD ID number' },
  loyalty: { label: 'Loyalty', needsId: false },
}

/** What the owner has not changed yet. Loyalty starts off (0%) so no price changes by itself. */
export const DEFAULT_DISCOUNTS = { student: 10, senior: 20, pwd: 20, loyaltyPercent: 0, loyaltyAfterOrders: 10 }

/** The discount settings, with anything missing filled in. */
export function discountSettings(settings = {}) {
  return { ...DEFAULT_DISCOUNTS, ...(settings.discounts ?? {}) }
}

/** Percent the owner set for a kind of discount (0 = off). */
export function discountPercentFor(kind, settings) {
  const d = discountSettings(settings)
  const pct = kind === 'loyalty' ? d.loyaltyPercent : d[kind]
  return Number(pct) > 0 ? Number(pct) : 0
}

/** A customer has loyalty once they have this many finished orders (claimed or delivered). */
export function loyaltyReached(completedOrders, settings) {
  return discountPercentFor('loyalty', settings) > 0 && completedOrders >= discountSettings(settings).loyaltyAfterOrders
}

/** Discounts staff can pick for an order: the ones that are on; loyalty only when the customer has earned it. */
export function discountChoices(settings, { loyalty = false } = {}) {
  return Object.entries(DISCOUNT_KINDS)
    .filter(([kind]) => discountPercentFor(kind, settings) > 0 && (kind !== 'loyalty' || loyalty))
    .map(([kind, k]) => ({ kind, label: k.label, percent: discountPercentFor(kind, settings), needsId: k.needsId, idLabel: k.idLabel }))
}

export function serviceLabel(service) {
  return SERVICES[service]?.label ?? service
}

/** Rounds a weight up to the whole kg. 6.2 → 7, 7 → 7. null/0 stays null (not weighed yet). */
export function roundKg(kg) {
  if (kg == null || Number.isNaN(Number(kg)) || Number(kg) <= 0) return null
  // Trim floating-point noise (e.g. 7.000000001) before rounding up.
  return Math.ceil(Math.round(Number(kg) * 1000) / 1000)
}

/** Number of washing sessions (7 kg each) a weight needs. */
export function sessionsFor(kg) {
  const billableKg = roundKg(kg)
  return billableKg == null ? 0 : Math.ceil(billableKg / SESSION_KG)
}

/** Price of each kg over 7: 1/7 of the session price (₱175 → ₱25). */
export function extraKgPrice(sessionPrice) {
  return Number(sessionPrice) / SESSION_KG
}

/** Laundry cost only (no fees). Returns null when the order is not weighed yet. */
export function laundryPrice(kg, sessionPrice) {
  const billableKg = roundKg(kg)
  if (billableKg == null) return null
  const extraKg = Math.max(0, billableKg - SESSION_KG)
  return Math.round(sessionPrice + extraKg * extraKgPrice(sessionPrice))
}

/**
 * Flat pickup and delivery fees for an order.
 * @param {{ pickup?: boolean, delivery?: boolean }} options
 * @param {{ pickupFee: number, deliveryFee: number }} settings
 */
export function fees({ pickup = false, delivery = false } = {}, settings = {}) {
  const pickupFee = pickup ? Number(settings.pickupFee ?? 0) : 0
  const deliveryFee = delivery ? Number(settings.deliveryFee ?? 0) : 0
  return { pickupFee, deliveryFee, total: pickupFee + deliveryFee }
}

/**
 * Full price breakdown.
 * @param {object} input
 * @param {number|null} input.kg          measured weight (null = not weighed yet)
 * @param {number} input.sessionPrice     price of one 7 kg session for the chosen service
 * @param {boolean} [input.pickup]        home pickup → adds pickup fee
 * @param {boolean} [input.delivery]      home delivery → adds delivery fee
 * @param {number} [input.pickupFee]
 * @param {number} [input.deliveryFee]
 * @returns {{ billableKg, sessions, extraKg, perExtraKg, laundry, pickupFee, deliveryFee, fees, total }}
 *          laundry and total are null until the order is weighed.
 */
export function computePrice({
  kg,
  sessionPrice,
  pickup = false,
  delivery = false,
  pickupFee = 0,
  deliveryFee = 0,
  rush = false,
  rushFee = 0,
  bulky = [],
  discount = null,
}) {
  const billableKg = roundKg(kg)
  const pieces = bulkyCount(bulky)
  // 0 kg is allowed only for a bulky-items-only order (no clothes to price).
  const noClothes = kg !== null && kg !== undefined && kg !== '' && Number(kg) === 0 && pieces > 0
  const laundry = billableKg == null ? (noClothes ? 0 : null) : laundryPrice(kg, sessionPrice)
  const bulkyAmount = bulkyTotal(bulky)
  const f = fees({ pickup, delivery }, { pickupFee, deliveryFee })
  const rushCharge = rush ? Number(rushFee ?? 0) : 0
  // Percent off the laundry and bulky items (not the fees).
  const percent = Math.min(100, Math.max(0, Number(discount?.percent) || 0))
  const discountAmount = laundry == null ? 0 : Math.round(((laundry + bulkyAmount) * percent) / 100)
  return {
    billableKg,
    sessions: sessionsFor(kg),
    extraKg: billableKg == null ? 0 : Math.max(0, billableKg - SESSION_KG),
    perExtraKg: extraKgPrice(sessionPrice),
    laundry,
    pickupFee: f.pickupFee,
    deliveryFee: f.deliveryFee,
    rushFee: rushCharge,
    bulky: bulky ?? [],
    bulkyTotal: bulkyAmount,
    fees: f.total + rushCharge,
    discount: percent > 0 ? { kind: discount.kind, percent } : null,
    discountAmount,
    total: laundry == null ? null : laundry + bulkyAmount + f.total + rushCharge - discountAmount,
  }
}

/**
 * Price of a stored order. Orders keep a snapshot of the prices that applied
 * when they were created (order.rates), so changing Settings later does not
 * change old orders.
 */
export function orderPrice(order) {
  const rates = order.rates ?? {}
  return computePrice({
    kg: order.kg,
    sessionPrice: rates.sessionPrice ?? 0,
    pickup: order.type === 'home_pickup',
    delivery: order.returnMethod === 'home_delivery',
    pickupFee: rates.pickupFee ?? 0,
    deliveryFee: rates.deliveryFee ?? 0,
    rush: Boolean(order.rush),
    rushFee: rates.rushFee ?? 0,
    bulky: order.bulky ?? [],
    discount: order.discount ?? null,
  })
}

/** Amount the customer must pay in full, or null if not weighed yet. */
export function orderTotal(order) {
  return orderPrice(order).total
}

/** Rates snapshot for a new order, taken from Settings. */
export function ratesFromSettings(service, settings) {
  return {
    sessionPrice: Number(settings.prices?.[service] ?? 0),
    pickupFee: Number(settings.pickupFee ?? 0),
    deliveryFee: Number(settings.deliveryFee ?? 0),
    rushFee: Number(settings.rushFee ?? 0),
  }
}

/** ₱1,250 */
export function formatPeso(amount) {
  if (amount == null) return '—'
  return `₱${Math.round(amount).toLocaleString('en-PH')}`
}
