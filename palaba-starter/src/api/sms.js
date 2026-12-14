// Customer texts (CLAUDE.md rule 5).
// The server sends them through an Android phone (server/smsGateway.js). Without
// a gateway (or when it fails) the text is still recorded on the order, marked
// not sent, so staff know to tell the customer another way.
//
// Texts go out only when the customer must act. The system always sends the four
// kinds in SYSTEM_TEXTS; "order_received" and "washing_started" are never sent.

import { formatPeso, orderTotal, roundKg } from '../utils/pricing.js'
import { formatLongDay, fromDateKey } from '../utils/format.js'
import { getData, mutate } from './store.js'
import { onlinePaymentsEnabled } from './online.js'

export const TEXT_KINDS = {
  ready_for_pickup: 'Ready for pickup',
  pickup_scheduled: 'Pickup scheduled',
  out_for_delivery: 'Out for delivery',
  amount_after_weighing: 'Amount after weighing',
  order_received: 'Order received',
  washing_started: 'Washing started',
  payment_received: 'Payment received',
}

export function trackingLink(order) {
  // In the browser: this site's address. On the server: PUBLIC_URL from server/.env.
  const origin = typeof window !== 'undefined' ? window.location.origin : globalThis.process?.env?.PUBLIC_URL ?? ''
  return `${origin}/t/${order.trackingCode}`
}

/** How the customer can pay after weighing: the shop's e-wallet / bank details, or cash on delivery. */
function payInstruction(order, shopPhone, ebankInfo) {
  const digital = ebankInfo ? `Pay via ${ebankInfo}` : `Pay by GCash or Maya to ${shopPhone}`
  return order.returnMethod === 'home_delivery' ? `${digital}, or pay the rider cash on delivery.` : `${digital}, or pay at the shop.`
}

function messageFor(kind, order, shopName, shopPhone = '', ebankInfo = '', extra = {}) {
  const link = trackingLink(order)
  const due = formatPeso(orderTotal(order))
  switch (kind) {
    case 'ready_for_pickup':
      return order.payment
        ? `${shopName}: Your laundry ${order.id} is ready for pickup. It's paid. Track: ${link}`
        : `${shopName}: Your laundry ${order.id} is ready for pickup. Amount due: ${due}. Track: ${link}`
    case 'pickup_scheduled':
      return `${shopName}: Pickup for ${order.id} is set on ${order.pickup?.date ? formatLongDay(fromDateKey(order.pickup.date)) : 'the scheduled day'}. Pin your exact location and track: ${link}`
    case 'out_for_delivery':
      return order.payment
        ? `${shopName}: Your laundry ${order.id} is on the way. Track: ${link}`
        : `${shopName}: Your laundry ${order.id} is on the way. Please prepare ${due}. Track: ${link}`
    case 'amount_after_weighing':
      if (onlinePaymentsEnabled()) {
        return `${shopName}: Your laundry ${order.id} weighs ${roundKg(order.kg)} kg. Amount due: ${due}. Pay online (GCash, Maya or card): ${link}`
      }
      return `${shopName}: Your laundry ${order.id} weighs ${roundKg(order.kg)} kg. Amount due: ${due}. ${payInstruction(order, shopPhone, ebankInfo)} Track: ${link}`
    case 'order_received':
      return `${shopName}: We received your laundry ${order.id}. Track: ${link}`
    case 'washing_started':
      return `${shopName}: We started washing ${order.id}. Track: ${link}`
    case 'payment_received': {
      // Receipt: the customer is the second check on money the shop didn't see arrive.
      const p = order.payment ?? {}
      const how = { cash: 'cash', gcash: 'GCash', maya: 'Maya', bank: 'bank transfer', card: 'card', online: 'online payment' }[p.method] ?? p.method
      const from = extra.riderName ? ` to rider ${extra.riderName.split(' ')[0]}` : ''
      const ask = shopPhone ? ` Not correct? Call ${shopPhone}.` : ''
      return `${shopName}: Payment received for ${order.id}: ${formatPeso(p.amount)} by ${how}${from}.${ask}`
    }
    default:
      return ''
  }
}

/**
 * Rule 5 in ONE place: which text (if any) an event triggers.
 * Events: 'created', 'weighed_by_staff', or a new status
 * ('received', 'in_progress', 'ready', 'out_for_delivery').
 * Returns the text kind, or null when no text belongs to that event.
 * Whether it is actually sent also depends on the Settings switch.
 */
export function textKindFor(order, event) {
  switch (event) {
    case 'created':
      return order.type === 'home_pickup' ? 'pickup_scheduled' : 'order_received'
    case 'weighed_by_staff':
      return order.paymentOption === 'after_weighing' ? 'amount_after_weighing' : null
    case 'received':
      return 'order_received'
    case 'in_progress':
      return 'washing_started'
    case 'ready':
      // Home deliveries get their text when the rider leaves, not at Ready.
      return order.returnMethod === 'home_delivery' ? null : 'ready_for_pickup'
    case 'out_for_delivery':
      return 'out_for_delivery'
    default:
      return null
  }
}

/** The text kind that WILL go out for this event (switch on), or null. */
export function textToSend(order, event) {
  const kind = textKindFor(order, event)
  return kind && isTextEnabled(kind) ? kind : null
}

/** The exact text a customer would get (for previews in dialogs). */
export function previewOrderText(kind, order, settings = getData().settings) {
  return messageFor(kind, order, settings.shopName || 'Your laundry shop', settings.shopPhone, settings.ebankInfo)
}

/** Texts the system always sends (rule 5: only when the customer must act). Order received and Washing started are never sent. */
export const SYSTEM_TEXTS = ['ready_for_pickup', 'pickup_scheduled', 'out_for_delivery', 'amount_after_weighing', 'payment_received']

export function isTextEnabled(kind) {
  return SYSTEM_TEXTS.includes(kind)
}

/**
 * What really happened to the latest text of this kind on an order (read it
 * from the order the API returns after the action). null = no such text.
 * @returns {{ sent: true } | { sent: false, reason: string } | null}
 */
export function textOutcome(order, kind) {
  const t = [...(order?.texts ?? [])].reverse().find((x) => x.kind === kind)
  if (!t) return null
  return t.notSent ? { sent: false, reason: t.notSent } : { sent: true }
}

/** Notice wording for a text that should have gone out but didn't. */
export function notSentNotice(outcome) {
  return `The text was NOT sent (${outcome.reason.replace(/\.$/, '')}). Tell the customer another way, e.g. call them.`
}

// Set by the server when the phone gateway is configured: async (to, message) => {}
let smsSender = null
export function setSmsSender(sender) {
  smsSender = sender
}

/** Texting is set up (the SMS phone is configured on the server). */
export function canSendSms() {
  return Boolean(smsSender)
}

/** Send one text through the SMS phone. Throws when there is none or it fails. */
export async function sendSms(to, message) {
  if (!smsSender) throw new Error('No SMS phone set up')
  await smsSender(to, message)
}

/**
 * Send a text about an order. The system decides which kinds go out (SYSTEM_TEXTS).
 * @returns {Promise<{ sent: boolean, to?: string, message?: string }>}
 */
export async function sendOrderText(kind, order) {
  const data = getData()
  if (!isTextEnabled(kind)) return { sent: false }
  const customer = data.customers.find((c) => c.id === order.customerId)
  if (!customer?.mobile) return { sent: false }
  const riderName = data.riders.find((r) => r.id === (order.payment?.handedInBy ?? order.payment?.recordedBy))?.name
  const message = messageFor(kind, order, data.settings.shopName || 'Your laundry shop', data.settings.shopPhone, data.settings.ebankInfo, { riderName })
  const entry = { kind, to: customer.mobile, at: new Date().toISOString() }
  if (!smsSender) {
    entry.notSent = 'No SMS phone set up'
  } else {
    try {
      await smsSender(customer.mobile, message)
    } catch (err) {
      // The order still goes through; Order details shows the text as not sent.
      entry.notSent = String(err?.message ?? err).slice(0, 200)
    }
  }
  console.log(`[SMS ${entry.notSent ? 'NOT SENT' : 'sent'}] ${TEXT_KINDS[kind]} → ${customer.mobile}: ${message}${entry.notSent ? ` (${entry.notSent})` : ''}`)
  mutate((d) => {
    const o = d.orders.find((x) => x.id === order.id)
    if (o) o.texts = [...(o.texts ?? []), entry]
  })
  return { sent: true, ...entry, message }
}
