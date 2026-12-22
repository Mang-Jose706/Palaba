// Orders API (mock). Every function is async so it can later be replaced by
// fetch() calls to the Express back end without touching components.
// All business rules are checked here using src/utils — never trust the UI.

import { DISCOUNT_KINDS, bulkyCount, bulkyFromSettings, discountPercentFor, formatPeso, loyaltyReached, orderPrice, orderTotal, ratesFromSettings, roundKg, sessionsFor, SERVICES } from '../utils/pricing.js'
import {
  PAYMENT_METHODS,
  PAYMENT_OPTIONS,
  paymentOptionsFor,
  canCancel,
  canRecordPayment,
  canTransition,
  canWeigh,
  canChangeRider,
  canEditOrder,
  canReschedulePickup,
  canUndoPayment,
  canPayOnline,
  methodLabel,
  isClosed,
  isUnclaimed,
  isOverdue,
  openTripIssue,
  unclaimedLabel,
  isWeighed,
  isPaid,
  undoInfo,
  statusSteps,
} from '../utils/orderRules.js'
import { getData, mutate, newId, respond, snapshot } from './store.js'
import { formatDateTime, formatShortDate, fromDateKey, isValidMobile, normalizeMobile, toDateKey } from '../utils/format.js'
import { sendOrderText, TEXT_KINDS, textKindFor, textStatus, textToSend } from './sms.js'
import { cleanClothes } from '../utils/clothes.js'
import { canCustomerPin, customerPin, pinFields, PIN_SOURCES } from '../utils/location.js'
import { deductForOrder, returnForOrder } from './inventory.js'
import { hasRoom, nextDay, overflowFor, pickupMissed, sessionsNeeded, slotsFor, slotsLabel, washDay } from '../utils/capacity.js'
import { cashWithRider } from '../utils/payments.js'

// ── helpers ───────────────────────────────────────────────────────────

function withCustomer(data, order) {
  const customer = data.customers.find((c) => c.id === order.customerId) ?? null
  const rider = order.riderId ? data.riders.find((r) => r.id === order.riderId) ?? null : null
  const nameOf = (id) => [...data.staff, ...data.riders].find((u) => u.id === id)?.name ?? null
  return {
    ...order,
    customer,
    rider,
    discount: order.discount ?? null,
    price: orderPrice(order),
    weighedByName: nameOf(order.weighedById),
    collectedByName: order.payment?.recordedBy === 'online' ? 'Online payment' : nameOf(order.payment?.recordedBy),
  }
}

/**
 * The discount an order gets, from what staff picked ({ kind, idNumber }).
 * - Student, senior and PWD need the customer's ID number (shown at the counter).
 * - Loyalty only for a customer who has reached it (enough finished orders).
 * - The percent is copied from Settings now; later changes don't touch this order.
 * Keeping the kind an order already has keeps its percent.
 * @returns {{ kind, percent, idNumber? } | null}
 */
function resolveDiscount(data, customerId, pick, current = null) {
  if (!pick?.kind) return null
  const kind = pick.kind
  const info = DISCOUNT_KINDS[kind]
  if (!info) throw new Error('Choose a discount')
  const idNumber = String(pick.idNumber ?? current?.idNumber ?? '').trim()
  if (info.needsId && !idNumber) throw new Error(`Enter the customer’s ${info.label.toLowerCase()} ID number`)
  if (current?.kind === kind) return { kind, percent: current.percent, ...(info.needsId && { idNumber }) }
  const percent = discountPercentFor(kind, data.settings)
  if (!percent) throw new Error(`The ${info.label.toLowerCase()} discount is turned off in Settings.`)
  if (kind === 'loyalty') {
    const done = data.orders.filter((o) => o.customerId === customerId && ['claimed', 'delivered'].includes(o.status)).length
    if (!loyaltyReached(done, data.settings)) throw new Error('This customer has not reached the loyalty discount yet.')
  }
  return { kind, percent, ...(info.needsId && { idNumber }) }
}

function findOrder(data, id) {
  const order = data.orders.find((o) => o.id === id)
  if (!order) throw new Error(`Order ${id} not found`)
  return order
}

function isSameDay(iso, now = new Date()) {
  if (!iso) return false
  const d = new Date(iso)
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}

function nextOrderId(data) {
  const max = data.orders.reduce((m, o) => Math.max(m, Number(o.id.replace(/\D/g, '')) || 0), 1000)
  return `LT-${max + 1}`
}

function newTrackingCode() {
  return Math.random().toString(36).slice(2, 8).padEnd(6, '0')
}


/** Who took the money: 'rider', 'shop', or null while unpaid. */
function collectorRole(order) {
  if (cashWithRider(order)) return 'rider'
  if (!order.payment || order.payment.refundedAt) return null
  if (order.payment.recordedBy === 'online') return 'online'
  return order.payment.handedInBy || String(order.payment.recordedBy ?? '').startsWith('r-') ? 'rider' : 'shop'
}

/**
 * Rule: a full washing day takes no more orders, except into its temporary slot: the part
 * that doesn't fit waits there, and the same number of slots is held on the next day.
 * @returns {number} sessions put in the temporary slot (0 when the order fits)
 */
function checkSlots(data, date, order, excludeId, { allowTemporary = false } = {}) {
  const today = toDateKey(new Date())
  const day = date > today ? date : today
  const tempCapacity = data.settings.tempSlots
  const slots = slotsFor(data.orders, data.settings.dailySessions, day, { today, excludeId, tempCapacity })
  const need = sessionsNeeded(order)
  if (hasRoom(slots, need)) return 0
  const when = formatShortDate(fromDateKey(day))
  if (allowTemporary) {
    const next = slotsFor(data.orders, data.settings.dailySessions, nextDay(day), { today, excludeId })
    const extra = overflowFor({ ...slots, nextLeft: next.left }, need)
    if (extra != null) return extra
    if (need - slots.left > slots.tempLeft) throw new Error(`${when} is full, and so is its temporary slot. Book it for the next day.`)
    throw new Error(`${when} is full, and ${formatShortDate(fromDateKey(nextDay(day)))} has no room to hold the rest. Choose another day.`)
  }
  if (slots.left === 0) throw new Error(`${when} is full. Choose another day.`)
  throw new Error(`${when} has only ${slotsLabel(slots)} and this order needs ${need}. Choose another day.`)
}

import { onlineGateway, onlinePaymentsEnabled } from './online.js'
export { onlinePaymentsEnabled }

// ── reads ─────────────────────────────────────────────────────────────

/**
 * @param {{ status?: string|string[], type?: string, customerId?: string, search?: string }} [filters]
 */
export async function listOrders(filters = {}) {
  const data = getData()
  const statuses = filters.status ? [].concat(filters.status) : null
  const q = filters.search?.trim().toLowerCase()
  const list = data.orders
    .filter((o) => !statuses || statuses.includes(o.status))
    .filter((o) => !filters.type || o.type === filters.type)
    .filter((o) => !filters.customerId || o.customerId === filters.customerId)
    .map((o) => withCustomer(data, o))
    .filter((o) => {
      if (!q) return true
      const digits = q.replace(/\D/g, '')
      return (
        o.id.toLowerCase().includes(q) ||
        o.customer?.name.toLowerCase().includes(q) ||
        (digits.length >= 3 && normalizeMobile(o.customer?.mobile).includes(digits))
      )
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return respond(list)
}

export async function getOrder(id) {
  const data = getData()
  return respond(withCustomer(data, findOrder(data, id)))
}

/**
 * Public tracking page /t/:code (no login). Returns ONLY what the customer may
 * see — first name, status steps WITHOUT times, price, payment state and how to
 * reach the shop. No mobile numbers, no staff names, no timestamps.
 */
export async function getOrderByTrackingCode(code) {
  const data = getData()
  const order = data.orders.find((o) => o.trackingCode === code)
  if (!order) throw new Error('Order not found')
  const customer = data.customers.find((c) => c.id === order.customerId)
  const rider = order.riderId ? data.riders.find((r) => r.id === order.riderId) : null
  return respond({
    id: order.id,
    status: order.status,
    type: order.type,
    returnMethod: order.returnMethod,
    service: order.service,
    kg: order.kg,
    paymentOption: order.paymentOption,
    // The customer paid the rider: paid, from the customer's side.
    paid: (Boolean(order.payment) && !order.payment.refundedAt) || cashWithRider(order),
    paymentMethod: order.payment?.method ?? null,
    paymentMethodLabel: order.payment ? methodLabel(order.payment.method) : null,
    // "Pay online" button: only when the server has PayMongo keys and the order can take it.
    payOnline: onlinePaymentsEnabled() && canPayOnline(order),
    onlineGateway: onlinePaymentsEnabled() ? onlineGateway() : null,
    weighedBy: order.weighedBy ?? null,
    // Customer location pin: whether it's set and who set it. Never the coordinates:
    // the tracking link is shareable, the customer's home is not.
    pin: { canPin: canCustomerPin(order), pinned: Boolean(customerPin(customer)), by: customerPin(customer)?.by ?? null },
    collectedBy: collectorRole(order),
    rush: Boolean(order.rush),
    items: order.items ?? [],
    bulky: order.bulky ?? [],
    rates: order.rates,
    discount: order.discount ? { kind: order.discount.kind, percent: order.discount.percent } : null, // never the ID number
    price: orderPrice(order),
    steps: statusSteps(order).map(({ status, state }) => ({ status, state })),
    pickupDate: order.status === 'pickup_scheduled' ? order.pickup?.date ?? null : null,
    // Rule 5: only promise a text the shop will really send.
    textsOn: { ready: Boolean(textToSend(order, 'ready')), onTheWay: Boolean(textToSend(order, 'out_for_delivery')) },
    customerFirstName: customer?.name.split(' ')[0] ?? '',
    riderFirstName: rider?.name.split(' ')[0] ?? null,
    shop: { name: data.settings.shopName, phone: data.settings.shopPhone, address: data.settings.shopAddress, ebankInfo: data.settings.ebankInfo ?? '' },
  })
}

/**
 * The customer pins their exact spot from the tracking link (public, the
 * tracking code identifies them). Saved on the customer, so every later
 * pickup or delivery uses it. Only while a trip to their door is still ahead.
 */
export async function pinLocationByTrackingCode(code, { lat, lng, accuracy = null } = {}) {
  const fields = pinFields({ lat, lng, accuracy }, PIN_SOURCES.customer)
  mutate((data) => {
    const order = data.orders.find((o) => o.trackingCode === code)
    if (!order) throw new Error('Order not found')
    if (!canCustomerPin(order)) throw new Error('This order has no pickup or delivery at your address to pin.')
    const customer = data.customers.find((c) => c.id === order.customerId)
    if (!customer) throw new Error('Order not found')
    Object.assign(customer, fields)
  })
  return respond({ pinned: true, by: PIN_SOURCES.customer })
}

/**
 * Public "Track my order": the customer types the order number and their
 * mobile number, and gets the tracking code that opens /t/:code. Both must
 * match, so knowing an order number alone shows nothing. One answer for every
 * mismatch, so it doesn't reveal which part was wrong.
 */
export async function findTrackingCode({ orderId, mobile } = {}) {
  const NOT_FOUND = 'No order matches that order number and mobile number. Check your claim slip or text.'
  const digits = String(orderId ?? '').replace(/\D/g, '')
  if (!digits) throw new Error('Enter your order number, e.g. LT-1047.')
  if (!isValidMobile(mobile)) throw new Error('Enter the 11-digit mobile number you gave the shop, starting with 09.')
  const data = getData()
  const order = data.orders.find((o) => o.id.replace(/\D/g, '') === digits.replace(/^0+/, '') || o.id.replace(/\D/g, '') === digits)
  const customer = order && data.customers.find((c) => c.id === order.customerId)
  if (!order || !customer || normalizeMobile(customer.mobile) !== normalizeMobile(mobile)) throw new Error(NOT_FOUND)
  return respond({ code: order.trackingCode })
}

/** Shop name and number for public pages (e.g. a tracking link that doesn't work). */
export async function getShopContact() {
  const { settings } = getData()
  return respond({ name: settings.shopName, phone: settings.shopPhone, address: settings.shopAddress })
}

/** Washing slots used and left for each date key. */
export async function getSlots(dates, { excludeId } = {}) {
  const { orders, settings } = getData()
  // nextLeft: the next day's room, for the temporary slot (it holds the rest there).
  return respond(
    dates.map((d) => ({
      ...slotsFor(orders, settings.dailySessions, d, { excludeId, tempCapacity: settings.tempSlots }),
      nextLeft: slotsFor(orders, settings.dailySessions, nextDay(d), { excludeId }).left,
    })),
  )
}

/** Dashboard tab counts and summary cards. */
export async function getDashboardSummary(now = new Date()) {
  const { orders, settings } = getData()
  const count = (s) => orders.filter((o) => o.status === s).length
  const washedToday = orders.filter((o) => isSameDay(o.startedAt, now) && o.status !== 'cancelled')
  return respond({
    tabs: {
      to_weigh: orders.filter((o) => o.status === 'received' && !isWeighed(o)).length,
      to_start: orders.filter((o) => o.status === 'received' && isWeighed(o)).length,
      processing: count('in_progress'),
      ready: count('ready'),
      on_the_way: count('pickup_scheduled') + count('picked_up') + count('out_for_delivery'),
    },
    todaysOrders: orders.filter((o) => isSameDay(o.createdAt, now)).length,
    unclaimedOrders: orders.filter((o) => isUnclaimed(o, settings, now)).length,
    kilosWashedToday: washedToday.reduce((sum, o) => sum + (roundKg(o.kg) ?? 0), 0),
    sessionsToday: washedToday.reduce((sum, o) => sum + sessionsFor(o.kg), 0),
    collectedToday: orders
      .filter((o) => o.payment && !o.payment.refundedAt && isSameDay(o.payment.paidAt, now))
      .reduce((sum, o) => sum + o.payment.amount, 0),
  })
}

/**
 * Everything staff should act on now, grouped, for the Dashboard's attention
 * button. Only groups with orders are returned.
 * @returns {{ groups: { id, label, tone, items: { id, customerName, detail }[] }[], count: number }}
 */
export async function getAttention(now = new Date()) {
  const data = getData()
  const { orders, settings } = data
  // mark: what makes this issue this issue (its due day, report time…). Staff can dismiss an item;
  // it stays hidden until the same order has a new issue of that kind (a different mark).
  const item = (o, detail, mark) => ({ id: o.id, customerName: data.customers.find((c) => c.id === o.customerId)?.name ?? '', detail, mark: String(mark ?? detail) })
  const riderName = (id) => data.riders.find((r) => r.id === id)?.name?.split(' ')[0] ?? 'the rider'
  const weekAgo = new Date(now).getTime() - 7 * 24 * 60 * 60 * 1000
  const groups = [
    {
      id: 'overdue',
      label: 'Overdue',
      tone: 'danger',
      items: orders.filter((o) => isOverdue(o, now)).map((o) => item(o, `Delivery was due ${formatShortDate(o.promisedAt)}`, o.promisedAt)),
    },
    {
      id: 'trips',
      label: 'Pickup or delivery not done',
      tone: 'danger',
      items: orders
        .filter((o) => openTripIssue(o))
        .map((o) => {
          const t = openTripIssue(o)
          return item(o, `${t.trip === 'pickup' ? 'Pickup' : 'Delivery'}: ${t.reason}`, t.at)
        }),
    },
    {
      id: 'online',
      label: 'Online payment issue',
      tone: 'danger',
      items: orders
        .filter((o) => o.onlinePaymentIssue && new Date(o.onlinePaymentIssue.at).getTime() > weekAgo)
        .map((o) => item(o, o.onlinePaymentIssue.problem, o.onlinePaymentIssue.at)),
    },
    {
      id: 'missed',
      label: 'Pickup date passed',
      tone: 'danger',
      // Not picked up on its day: it takes no washing slot until rescheduled.
      items: orders
        .filter((o) => pickupMissed(o, toDateKey(now)) && !openTripIssue(o))
        .map((o) => item(o, `Set for ${formatShortDate(fromDateKey(o.pickup.date))}: reschedule it`, o.pickup.date)),
    },
    {
      id: 'texts',
      label: 'Text not sent',
      tone: 'danger',
      // The latest text of an open order failed or is stuck on the SMS phone (last 3 days).
      items: orders
        .filter((o) => !['cancelled', 'claimed', 'delivered'].includes(o.status))
        .map((o) => ({ o, t: o.texts?.at(-1) }))
        .filter(({ t }) => t && new Date(t.at).getTime() > new Date(now).getTime() - 3 * 24 * 60 * 60 * 1000 && textStatus(t, now).problem)
        .map(({ o, t }) => item(o, `${TEXT_KINDS[t.kind] ?? t.kind}: ${textStatus(t, now).reason}`, t.at)),
    },
    {
      id: 'unclaimed',
      label: 'Unclaimed',
      tone: 'warning',
      items: orders.filter((o) => isUnclaimed(o, settings, now)).map((o) => item(o, unclaimedLabel(o, settings, now), o.readyAt)),
    },
    {
      id: 'cash',
      label: 'Cash with rider',
      tone: 'warning',
      items: orders.filter(cashWithRider).map((o) => item(o, `${formatPeso(o.riderCash.amount)} with ${riderName(o.riderCash.by)}`, o.riderCash.at)),
    },
  ]
    // Leave out what staff dismissed (unless it is a new issue of the same kind).
    .map((g) => ({ ...g, items: g.items.filter((i) => orders.find((o) => o.id === i.id)?.attentionDismissed?.[g.id] !== i.mark) }))
    .filter((g) => g.items.length)
  return respond({ groups, count: groups.reduce((s, g) => s + g.items.length, 0) })
}

// ── writes ────────────────────────────────────────────────────────────

const ATTENTION_GROUPS = ['overdue', 'trips', 'online', 'missed', 'texts', 'unclaimed', 'cash']

/**
 * Hide one Needs attention item that no longer matters. It comes back only if the order
 * gets a new issue of that kind (for example, another text fails).
 */
export async function dismissAttention(orderId, group, mark, { by = null } = {}) {
  if (!ATTENTION_GROUPS.includes(group)) throw new Error('Unknown Needs attention item')
  if (typeof mark !== 'string' || !mark || mark.length > 300) throw new Error('Unknown Needs attention item')
  mutate((data) => {
    const order = findOrder(data, orderId)
    order.attentionDismissed = { ...(order.attentionDismissed ?? {}), [group]: mark }
    order.attentionDismissedBy = by
  })
  return respond({ ok: true })
}

/**
 * Create a drop-off or home-pickup order.
 * @param {object} input
 * @param {'drop_off'|'home_pickup'} input.type
 * @param {string} [input.customerId]  existing customer, or pass input.customer to create one
 * @param {{ name, mobile, address?, landmark? }} [input.customer]
 * @param {'wash_dry'|'wash_dry_fold'} input.service
 * @param {number} [input.kg]          required for drop-off
 * @param {number} [input.bags]
 * @param {'shop_pickup'|'home_delivery'} [input.returnMethod]
 * @param {string} input.paymentOption
 * @param {{ method, reference? }} [input.payment]  required when paymentOption is "pay_now"
 * @param {string} [input.washDate]   drop-off: the washing day ("2026-11-08", default today)
 * @param {{ date, address, landmark? }} [input.pickup]  required for home pickup
 * @param {string} [input.riderId]
 * @param {{ address, landmark? }} [input.deliveryTo]  required for a drop-off delivered back home
 * @param {string} [input.notes]
 * @param {boolean} [input.rush]      rush laundry: adds the rush fee
 * @param {{ name, qty }[]} [input.items]  list of clothes
 * @param {Record<string, number>} [input.bulky]  bulky items picked, e.g. { comforter: 2 } (per-piece price from Settings)
 * @param {string} [input.promisedAt]  drop-off delivered home: when it will be delivered (ISO)
 */
export async function createOrder(input) {
  const { type, service, paymentOption } = input
  if (!PAYMENT_OPTIONS[type]) throw new Error('Choose drop-off or home pickup')
  if (!SERVICES[service]) throw new Error('Choose a service')
  if (!paymentOptionsFor(type, input.returnMethod ?? 'shop_pickup').some((p) => p.id === paymentOption)) {
    throw new Error('Choose when the customer will pay')
  }
  const bulky = bulkyFromSettings(input.bulky, getData().settings)
  // A drop-off needs clothes to weigh, or at least one bulky item (then 0 kg of clothes).
  if (type === 'drop_off' && !roundKg(input.kg) && !bulky.length) throw new Error('Enter the weight, or add a bulky item')
  const deliveredDropOff = type === 'drop_off' && input.returnMethod === 'home_delivery'
  if (deliveredDropOff && !input.deliveryTo?.address?.trim()) throw new Error('Enter the delivery address')
  if (deliveredDropOff && !input.riderId) throw new Error('Choose a rider for the delivery')
  if (type === 'home_pickup' && (!input.pickup?.date || !input.pickup?.address)) {
    throw new Error('Enter the pickup date and address')
  }
  if (paymentOption === 'pay_now' && !PAYMENT_METHODS.some((m) => m.id === input.payment?.method)) {
    throw new Error('Choose a payment method')
  }

  const today = toDateKey(new Date())
  const washDate = type === 'drop_off' ? (input.washDate > today ? input.washDate : today) : null
  if (washDate && input.returnMethod === 'home_delivery' && input.promisedAt && toDateKey(input.promisedAt) < washDate) {
    throw new Error("The delivery date can't be before the wash day")
  }

  const created = mutate((data) => {
    // Bulky items (comforters…) take a slot each: count them too.
    const overflow = checkSlots(data, washDate ?? input.pickup.date, { kg: type === 'drop_off' ? input.kg : null, bulky }, undefined, { allowTemporary: true })
    let customerId = input.customerId
    if (!customerId) {
      const c = input.customer
      if (!c?.name?.trim() || !c?.mobile?.trim()) throw new Error('Enter the customer name and mobile number')
      if (!isValidMobile(c.mobile)) throw new Error('Enter an 11-digit mobile number starting with 09')
      const mobile = normalizeMobile(c.mobile)
      const existing = data.customers.find((x) => normalizeMobile(x.mobile) === mobile)
      if (existing) {
        customerId = existing.id
      } else {
        customerId = newId('c')
        data.customers.push({
          id: customerId,
          name: c.name.trim(),
          mobile,
          address: c.address ?? input.pickup?.address ?? '',
          landmark: c.landmark ?? input.pickup?.landmark ?? '',
          createdAt: new Date().toISOString(),
        })
      }
    }

    const discount = resolveDiscount(data, customerId, input.discount)
    const now = new Date().toISOString()
    const status = type === 'home_pickup' ? 'pickup_scheduled' : 'received'
    const order = {
      id: nextOrderId(data),
      trackingCode: newTrackingCode(),
      customerId,
      type,
      returnMethod: input.returnMethod ?? 'shop_pickup',
      service,
      rates: ratesFromSettings(service, data.settings),
      kg: type === 'drop_off' ? Number(input.kg) || 0 : null,
      bulky: bulkyFromSettings(input.bulky, data.settings),
      ...(discount && { discount }),
      weighedBy: type === 'drop_off' ? 'staff' : null,
      weighedById: type === 'drop_off' ? input.by ?? null : null,
      weighedAt: type === 'drop_off' ? now : null,
      rush: Boolean(input.rush),
      items: cleanClothes(input.items),
      bags: Number(input.bags ?? 1),
      paymentOption,
      payment: null,
      status,
      washDate,
      overflow: overflow || undefined, // sessions in the wash day's temporary slot
      riderId: type === 'home_pickup' || deliveredDropOff ? input.riderId ?? null : null,
      deliveryTo: deliveredDropOff ? { address: input.deliveryTo.address.trim(), landmark: input.deliveryTo.landmark?.trim() ?? '' } : null,
      pickup: type === 'home_pickup' ? { landmark: '', ...input.pickup } : null,
      notes: input.notes ?? '',
      // Only a delivered drop-off is scheduled; shop pickup is any time once it's ready.
      promisedAt: type === 'drop_off' && input.returnMethod === 'home_delivery' ? input.promisedAt ?? null : null,
      texts: [],
      createdAt: now,
      startedAt: null,
      readyAt: null,
      closedAt: null,
      cancelReason: null,
      history: [{ status, at: now }],
    }
    if (paymentOption === 'pay_now') {
      // Rule 2: full payment only.
      order.payment = {
        method: input.payment.method,
        reference: input.payment.reference ?? '',
        amount: orderTotal(order),
        paidAt: now,
        recordedBy: input.by ?? null,
      }
    }
    data.orders.push(order)
    return order
  })

  const kind = textKindFor(created, 'created') // drop-off: "Order received", OFF by default
  if (kind) await sendOrderText(kind, created)
  return getOrder(created.id)
}

/** Move an order to a new status, enforcing rules 2–4. Sends texts per rule 5. */
export async function changeStatus(id, to, { by = null } = {}) {
  const updated = mutate((data) => {
    const order = findOrder(data, id)
    if (!canTransition(order, to)) {
      if (to === 'cancelled') throw new Error('Washing has started, so this order can no longer be cancelled.')
      if (to === 'claimed' || to === 'delivered') throw new Error('This order must be paid in full first.')
      throw new Error(`Can't change ${order.id} from ${order.status} to ${to}`)
    }
    const now = new Date().toISOString()
    order.status = to
    if (to === 'in_progress') {
      order.startedAt = now
      deductForOrder(data, order, { by }) // supplies used per washing session
    }
    if (to === 'ready') order.readyAt = now
    if (['claimed', 'delivered', 'cancelled'].includes(to)) order.closedAt = now
    order.history = [...(order.history ?? []), { status: to, at: now, by }]
    return snapshot(order)
  })

  const kind = textKindFor(updated, to)
  if (kind) await sendOrderText(kind, updated)
  return getOrder(id)
}

export const startWashing = (id, opts) => changeStatus(id, 'in_progress', opts)
export const markReady = (id, opts) => changeStatus(id, 'ready', opts)
export const sendOutForDelivery = (id, opts) => changeStatus(id, 'out_for_delivery', opts)
export const markClaimed = (id, opts) => changeStatus(id, 'claimed', opts)
export const markDelivered = (id, opts) => changeStatus(id, 'delivered', opts)
/** Rider brought the laundry to the shop (or staff received a home pickup). */
export const markPickedUp = (id, opts) => changeStatus(id, 'received', opts)

/** Rule 4: cancel only while `received`. */
/**
 * Rule 4: cancel only before washing starts (pickup scheduled or received). If the customer already paid, staff
 * must confirm they returned the full amount (`refunded: true`).
 * @param {{ reason: string, note?: string, refunded?: boolean, by?: string }} input
 */
export async function cancelOrder(id, { reason, note = '', refunded = false, by = null } = {}) {
  const order = findOrder(getData(), id)
  if (!canCancel(order)) {
    throw new Error('Washing has started, so this order can no longer be cancelled.')
  }
  if (!reason?.trim()) throw new Error('Choose a reason')
  if (order.payment && !refunded) {
    throw new Error(`Return the ${formatPeso(order.payment.amount)} to the customer before cancelling.`)
  }
  mutate((d) => {
    const o = findOrder(d, id)
    o.cancelReason = reason.trim()
    o.cancelNote = note.trim()
    if (o.payment) o.payment = { ...o.payment, refundedAt: new Date().toISOString(), refundedBy: by }
  })
  return changeStatus(id, 'cancelled', { by })
}

/**
 * Undo the last status change (made by staff by mistake). No text is sent,
 * and texts already sent can't be taken back.
 */
export async function undoLastStatus(id, { by = null } = {}) {
  mutate((data) => {
    const order = findOrder(data, id)
    const undo = undoInfo(order)
    if (!undo) throw new Error('This status change can’t be undone.')
    const now = new Date().toISOString()
    order.status = undo.to
    // Clear what the undone step set.
    if (undo.from === 'in_progress') {
      order.startedAt = null
      returnForOrder(data, order, { by })
    }
    if (undo.from === 'ready') order.readyAt = null
    if (['claimed', 'delivered'].includes(undo.from)) order.closedAt = null
    if (undo.from === 'received') order.pickedUpAt = null
    order.history = [...order.history, { status: undo.to, at: now, by, undo: true, undid: undo.from }]
  })
  return getOrder(id)
}

/** Remove a payment recorded by mistake (see canUndoPayment). */
export async function undoPayment(id, { by = null } = {}) {
  mutate((data) => {
    const order = findOrder(data, id)
    if (!canUndoPayment(order)) throw new Error('This payment can’t be removed.')
    order.removedPayments = [...(order.removedPayments ?? []), { ...order.payment, removedAt: new Date().toISOString(), removedBy: by }]
    order.payment = null
  })
  return getOrder(id)
}

/**
 * Rule 2: record the FULL payment. No partial payments, no balances.
 * @param {{ method: 'cash'|'gcash'|'maya'|'bank', reference?: string, amount?: number, by?: string }} payment
 */
export async function recordPayment(id, { method, reference = '', amount, by = null }) {
  const updated = mutate((data) => {
    const order = findOrder(data, id)
    if (!canRecordPayment(order)) throw new Error('This order cannot take a payment right now.')
    if (!PAYMENT_METHODS.some((m) => m.id === method)) throw new Error('Choose a payment method')
    const fromRider = cashWithRider(order)
    if (fromRider && method !== 'cash') throw new Error('The rider collected cash for this order. Record it as cash.')
    const total = orderTotal(order)
    if (amount != null && Number(amount) !== total) {
      throw new Error('Full payment only — the amount must match the total.')
    }
    const now = new Date().toISOString()
    order.payment = { method, reference, amount: total, paidAt: now, recordedBy: by }
    if (fromRider) {
      // Cash the rider collected at the door, now handed in to staff.
      order.payment.handedInBy = order.riderCash.by
      order.riderCash = { ...order.riderCash, handedInAt: now }
    }
    return snapshot(order)
  })
  // Receipt text when the customer paid away from the counter: e-wallet, bank,
  // or cash the rider took at the door (it also confirms the rider handed it in).
  if (method !== 'cash' || updated.payment.handedInBy) await sendOrderText('payment_received', updated)
  return getOrder(id)
}

/**
 * Set the weight of a home-pickup order. The rider never weighs: staff weigh at the shop.
 * @param {{ by?: 'staff' }} opts
 */
export async function weighOrder(id, kg, { by = 'staff', userId = null, bags } = {}) {
  const updated = mutate((data) => {
    const order = findOrder(data, id)
    if (!canWeigh(order)) throw new Error("This order's weight can no longer be changed.")
    // 0 kg is fine when the order is bulky items only (comforters…).
    if (!roundKg(kg) && !(Number(kg) === 0 && kg !== '' && bulkyCount(order.bulky) > 0)) throw new Error('Enter the weight')
    order.kg = Number(kg)
    order.weighedBy = by
    order.weighedById = userId
    order.weighedAt = new Date().toISOString()
    if (bags != null) order.bags = Number(bags)
    return snapshot(order)
  })
  const kind = by === 'staff' ? textKindFor(updated, 'weighed_by_staff') : null
  if (kind) await sendOrderText(kind, updated)
  return getOrder(id)
}

/**
 * Edit notes, bags, pickup date or rider. Status, price and payment have
 * their own functions. Pickup changes only before the rider picks it up; rider
 * changes only while a trip is still ahead.
 */
export async function updateOrder(id, patch) {
  mutate((data) => {
    const order = findOrder(data, id)
    if ('pickup' in patch) {
      if (!canReschedulePickup(order)) throw new Error('This pickup is already done.')
      const p = { ...order.pickup, ...patch.pickup }
      if (!p.date || !p.address?.trim()) throw new Error('Enter the pickup date and address')
      if (p.date !== order.pickup?.date) {
        const overflow = checkSlots(data, p.date, order, order.id, { allowTemporary: true })
        order.overflow = overflow || undefined
      }
      order.pickup = p
    }
    if ('deliveryTo' in patch) {
      if (!order.deliveryTo || isClosed(order)) throw new Error("This order's delivery address can't be changed now.")
      if (!patch.deliveryTo?.address?.trim()) throw new Error('Enter the delivery address')
      order.deliveryTo = { address: patch.deliveryTo.address.trim(), landmark: patch.deliveryTo.landmark?.trim() ?? '' }
    }
    if ('riderId' in patch) {
      if (!canChangeRider(order)) throw new Error("This order's rider can't be changed now.")
      const rider = data.riders.find((r) => r.id === patch.riderId)
      if (!rider || !rider.active) throw new Error('Choose an active rider')
      order.riderId = rider.id
    }
    if ('bags' in patch) {
      if (!(Number(patch.bags) >= 1)) throw new Error('Enter the number of bags')
      order.bags = Number(patch.bags)
    }
    if ('notes' in patch) order.notes = String(patch.notes ?? '')
  })
  return getOrder(id)
}

/** Save the list of clothes. Allowed until the order is closed; it never changes the price. */
export async function setClothes(id, items) {
  mutate((data) => {
    const order = findOrder(data, id)
    if (isClosed(order)) throw new Error("This order's list of clothes can no longer be changed.")
    order.items = cleanClothes(items)
  })
  return getOrder(id)
}

/**
 * Correct a received, unpaid order: service (re-priced from today's Settings),
 * bags, and the weight when it can still change (rule 8: not a rider's weight).
 */
export async function editOrder(id, { service, kg, bags, rush, bulky, discount, userId = null }) {
  mutate((data) => {
    const order = findOrder(data, id)
    if (!canEditOrder(order)) throw new Error('Only received, unpaid orders can be edited.')
    if (service && service !== order.service) {
      if (!SERVICES[service]) throw new Error('Choose a service')
      order.service = service
      order.rates = ratesFromSettings(service, data.settings)
    }
    if (bulky) {
      // Re-priced from today's Settings, like a service change.
      const next = bulkyFromSettings(bulky, data.settings)
      // More pieces need more slots on the order's washing day.
      if (bulkyCount(next) > bulkyCount(order.bulky) && !order.startedAt) checkSlots(data, washDay(order), { ...order, bulky: next }, order.id)
      order.bulky = next
    }
    if (discount !== undefined) {
      const next = resolveDiscount(data, order.customerId, discount, order.discount)
      if (next) order.discount = next
      else delete order.discount
    }
    if (kg != null && kg !== '' && Number(kg) !== order.kg) {
      if (!canWeigh(order)) throw new Error("This order's weight can no longer be changed.")
      if (!roundKg(kg) && !(Number(kg) === 0 && bulkyCount(order.bulky) > 0)) throw new Error('Enter the weight')
      order.kg = Number(kg)
      order.weighedBy = 'staff'
      order.weighedById = userId
      order.weighedAt = new Date().toISOString()
    }
    if (rush != null && rush !== Boolean(order.rush)) {
      order.rush = rush
      if (rush) order.rates = { ...order.rates, rushFee: Number(data.settings.rushFee ?? 0) }
    }
    if (bags != null && bags !== '') {
      if (!(Number(bags) >= 1)) throw new Error('Enter the number of bags')
      order.bags = Number(bags)
    }
    if (order.kg === 0 && !bulkyCount(order.bulky)) throw new Error('Enter the weight, or keep at least one bulky item')
  })
  return getOrder(id)
}

// ── online payment (PayMongo) ─────────────────────────────────────────
// The server creates a checkout for the order's exact total; PayMongo's signed
// webhook is the only thing that can mark the order paid. The customer's
// browser saying "I paid" is never trusted.

/** The order behind a public tracking code, if it can be paid online now. */
export async function getOnlinePayableOrder(code) {
  const order = getData().orders.find((o) => o.trackingCode === code)
  if (!order) throw new Error('Order not found')
  if (!canPayOnline(order)) throw new Error(isPaid(order) ? 'This order is already paid.' : 'This order can’t be paid online right now.')
  return respond({ id: order.id, total: orderTotal(order), trackingCode: order.trackingCode, checkout: order.onlineCheckout ?? null })
}

/** Remember the checkout so the same link is reused while the amount is unchanged. */
export async function saveOnlineCheckout(orderId, { id, url, amount }) {
  mutate((data) => {
    findOrder(data, orderId).onlineCheckout = { id, url, amount, createdAt: new Date().toISOString() }
  })
  return respond(true)
}

/**
 * Record a payment confirmed by PayMongo's webhook. Safe to call twice for the
 * same payment (webhooks can be delivered more than once).
 * @param {{ method: string, reference: string, amount: number, checkoutId?: string }} input
 * @returns {{ recorded: boolean, reason?: string }}
 */
export async function recordOnlinePayment(orderId, { method, reference, amount, checkoutId = null }) {
  let reason = null
  const updated = mutate((data) => {
    const order = findOrder(data, orderId)
    if (order.payment?.reference === reference) {
      reason = 'already recorded'
      return null
    }
    if (isPaid(order)) {
      // Paid twice (e.g. at the counter, then online): keep the first, tell the owner.
      order.onlinePaymentIssue = { reference, amount, at: new Date().toISOString(), problem: 'Paid online after the order was already paid. Refund the customer in PayMongo.' }
      reason = 'already paid'
      return null
    }
    const total = orderTotal(order)
    if (total == null || Math.round(Number(amount) * 100) !== Math.round(total * 100)) {
      order.onlinePaymentIssue = { reference, amount, at: new Date().toISOString(), problem: `Paid ${formatPeso(amount)} online but the order total is ${formatPeso(total)}. Check it in PayMongo.` }
      reason = 'amount does not match'
      return null
    }
    order.payment = { method, reference, amount: total, paidAt: new Date().toISOString(), recordedBy: 'online', checkoutId }
    return snapshot(order)
  })
  if (!updated) return respond({ recorded: false, reason })
  await sendOrderText('payment_received', updated)
  return respond({ recorded: true })
}
