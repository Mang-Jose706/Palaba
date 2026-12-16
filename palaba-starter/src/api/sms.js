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
import { maskMobile, maskText } from '../utils/mask.js'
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

// "PHP 1,250", not "₱1,250": the ₱ sign switches a text to Unicode, which fits
// only 70 characters per SMS instead of 160 (one text would cost 2-3 SMS).
const smsPeso = (amount) => (amount == null ? 'to be confirmed' : formatPeso(amount).replace('₱', 'PHP '))

// LINKS: Philippine networks silently drop person-to-person texts that contain
// a link (anti-scam filtering), even when the delivery report says "Delivered".
// So the tracking link is added only when the sender allows links (Semaphore, a
// registered business sender). Otherwise the text points to the Track page by
// order number (the address is on the claim slip, next to the QR code).
export function textsCarryLinks() {
  return Boolean(smsSender?.allowsLinks)
}

function messageFor(kind, order, shopName, shopPhone = '', ebankInfo = '', extra = {}) {
  const due = smsPeso(orderTotal(order))
  const call = shopPhone ? ` Questions? Call ${shopPhone}.` : ''
  const withLink = extra.withLink ?? textsCarryLinks()
  const link = trackingLink(order)
  const track = withLink ? ` Track: ${link}` : ''
  const day = order.pickup?.date ? formatLongDay(fromDateKey(order.pickup.date)) : 'the scheduled day'
  switch (kind) {
    case 'ready_for_pickup':
      return order.payment
        ? `${shopName}: Your laundry ${order.id} is ready for pickup. It's paid.${track}`
        : `${shopName}: Your laundry ${order.id} is ready for pickup. Amount due: ${due}.${track}`
    case 'pickup_scheduled':
      return withLink
        ? `${shopName}: Pickup for ${order.id} is set on ${day}. Pin your exact location and track: ${link}`
        : `${shopName}: Pickup for ${order.id} is set on ${day}. Track it on our website with order no. ${order.id}.${call}`
    case 'out_for_delivery':
      return order.payment
        ? `${shopName}: Your laundry ${order.id} is on the way.${track}`
        : `${shopName}: Your laundry ${order.id} is on the way. Please prepare ${due}.${track}`
    case 'amount_after_weighing':
      if (withLink && onlinePaymentsEnabled()) return `${shopName}: Your laundry ${order.id} weighs ${roundKg(order.kg)} kg. Amount due: ${due}. Pay online (GCash, Maya or card): ${link}`
      return `${shopName}: Your laundry ${order.id} weighs ${roundKg(order.kg)} kg. Amount due: ${due}. ${payInstruction(order, shopPhone, ebankInfo)}${track}`
    case 'order_received':
      return `${shopName}: We received your laundry ${order.id}.`
    case 'washing_started':
      return `${shopName}: We started washing ${order.id}.`
    case 'payment_received': {
      // Receipt: the customer is the second check on money the shop didn't see arrive.
      const p = order.payment ?? {}
      const how = { cash: 'cash', gcash: 'GCash', maya: 'Maya', bank: 'bank transfer', card: 'card', online: 'online payment' }[p.method] ?? p.method
      const from = extra.riderName ? ` to rider ${extra.riderName.split(' ')[0]}` : ''
      const ask = shopPhone ? ` Not correct? Call ${shopPhone}.` : ''
      return `${shopName}: Payment received for ${order.id}: ${smsPeso(p.amount)} by ${how}${from}.${ask}`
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
export function previewOrderText(kind, order, settings = getData().settings, { withLink } = {}) {
  return messageFor(kind, order, settings.shopName || 'Your laundry shop', settings.shopPhone, settings.ebankInfo, { withLink })
}

/** Texts the system always sends (rule 5: only when the customer must act). Order received and Washing started are never sent. */
export const SYSTEM_TEXTS = ['ready_for_pickup', 'pickup_scheduled', 'out_for_delivery', 'amount_after_weighing', 'payment_received']

export function isTextEnabled(kind) {
  return SYSTEM_TEXTS.includes(kind)
}

// ── delivery status ───────────────────────────────────────────────────
// A text goes: queued (the SMS phone accepted it) → sent (left the phone) →
// delivered (the customer's phone got it), or failed. The server asks the
// phone for updates (refreshTextStates). Older texts have no state: "sent".

/** A text still queued on the phone after this long counts as a problem. */
export const STUCK_AFTER_MS = 2 * 60 * 1000

/**
 * Where a text stands, for labels and the attention bell.
 * @returns {{ state: 'queued'|'sent'|'delivered'|'failed', label: string, tone: 'success'|'info'|'warning'|'danger', problem: boolean, reason?: string }}
 */
export function textStatus(t, now = new Date()) {
  if (t.notSent || t.state === 'failed') {
    return { state: 'failed', label: 'Not sent', tone: 'danger', problem: true, reason: t.notSent ?? 'The SMS phone could not send it' }
  }
  if (t.state === 'queued') {
    const stuck = new Date(now).getTime() - new Date(t.at).getTime() > STUCK_AFTER_MS
    return stuck
      ? { state: 'queued', label: 'Stuck on the SMS phone', tone: 'danger', problem: true, reason: 'Still waiting on the SMS phone after 2 minutes. Check the phone (signal, load, battery saver).' }
      : { state: 'queued', label: 'Waiting on the SMS phone', tone: 'info', problem: false }
  }
  if (t.state === 'delivered') return { state: 'delivered', label: 'Delivered', tone: 'success', problem: false }
  return { state: 'sent', label: 'Sent', tone: 'success', problem: false }
}

/**
 * What happened to the latest text of this kind on an order (read it from the
 * order the API returns after the action). null = no such text.
 * @returns {{ sent: true, queued: boolean } | { sent: false, reason: string } | null}
 */
export function textOutcome(order, kind) {
  const t = [...(order?.texts ?? [])].reverse().find((x) => x.kind === kind)
  if (!t) return null
  if (t.notSent || t.state === 'failed') return { sent: false, reason: t.notSent ?? 'The SMS phone could not send it' }
  return { sent: true, queued: t.state === 'queued' }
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

/** Send one text through the SMS phone. Throws when there is none or it fails. @returns {{ id?: string }} */
export async function sendSms(to, message) {
  if (!smsSender) throw new Error('No SMS phone set up')
  return (await smsSender(to, message)) ?? {}
}

// Set by the server: async (gatewayId) => { state: 'Pending'|'Processed'|'Sent'|'Delivered'|'Failed', error? }
let smsStatusChecker = null
export function setSmsStatusChecker(checker) {
  smsStatusChecker = checker
}

/** Plain words for the phone's error codes. */
export function explainSmsError(error) {
  const e = String(error ?? '')
  if (/NO_SERVICE|RADIO_OFF/i.test(e)) return 'The SMS phone has no signal'
  if (/RIL_MODEM_ERR|MODEM/i.test(e)) return 'The SMS phone’s modem could not send it (check signal and load)'
  if (/Delivery result from SC/i.test(e)) return `The network refused to deliver it (code ${e.match(/(\d+)\s*$/)?.[1] ?? '?'})`
  if (/GENERIC_FAILURE/i.test(e)) return 'The SMS phone could not send it (check load and signal)'
  return e ? `The SMS phone could not send it (${e.slice(0, 120)})` : 'The SMS phone could not send it'
}

/** Texts from the last day the phone hasn't finished with (queued or sent, not yet delivered/failed). */
export function textsToFollow(data = getData(), now = new Date()) {
  const since = new Date(now).getTime() - 24 * 60 * 60 * 1000
  const list = []
  for (const o of data.orders) {
    for (const t of o.texts ?? []) {
      // Semaphore reports no handset delivery: for it, "sent" is final.
      const open = smsSender?.finalOnSent ? ['queued'] : ['queued', 'sent']
      if (t.gatewayId && open.includes(t.state) && new Date(t.at).getTime() > since) list.push({ orderId: o.id, gatewayId: t.gatewayId })
    }
  }
  return list
}

/**
 * Ask the SMS phone what happened to texts still on their way, and save it.
 * Run by the server every few seconds (inside a transaction).
 * @returns {Promise<number>} how many texts changed
 */
export async function refreshTextStates() {
  if (!smsStatusChecker) return 0
  const pending = textsToFollow()
  const updates = new Map()
  for (const { gatewayId } of pending) {
    try {
      const r = await smsStatusChecker(gatewayId)
      const state = { Pending: 'queued', Processed: 'queued', Sent: 'sent', Delivered: 'delivered', Failed: 'failed' }[r?.state]
      if (state) updates.set(gatewayId, { state, error: r.error })
    } catch {
      // Phone unreachable: try again next time.
    }
  }
  let changed = 0
  if (updates.size) {
    mutate((d) => {
      for (const o of d.orders) {
        for (const t of o.texts ?? []) {
          const u = t.gatewayId && updates.get(t.gatewayId)
          if (!u || u.state === t.state) continue
          t.state = u.state
          t.stateAt = new Date().toISOString()
          if (u.state === 'failed') t.notSent = explainSmsError(u.error)
          changed++
        }
      }
    })
  }
  return changed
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
      const { id } = (await smsSender(customer.mobile, message)) ?? {}
      // Accepted by the phone; refreshTextStates follows it to delivered or failed.
      if (id) {
        entry.gatewayId = String(id)
        entry.state = 'queued'
      }
    } catch (err) {
      // The order still goes through; Order details shows the text as not sent.
      entry.notSent = String(err?.message ?? err).slice(0, 200)
    }
  }
  // Masked: the log never holds the customer's full number or tracking link.
  console.log(`[SMS ${entry.notSent ? 'NOT SENT' : entry.state ?? 'sent'}] ${TEXT_KINDS[kind]} → ${maskMobile(customer.mobile)}: ${maskText(message)}${entry.notSent ? ` (${entry.notSent})` : ''}`)
  mutate((d) => {
    const o = d.orders.find((x) => x.id === order.id)
    if (o) o.texts = [...(o.texts ?? []), entry]
  })
  return { sent: true, ...entry, message }
}

/**
 * Staff: send a text again after it failed or got stuck (same kind, written
 * fresh from the order as it is now).
 */
export async function resendOrderText(orderId, kind) {
  const order = getData().orders.find((o) => o.id === orderId)
  if (!order) throw new Error(`Order ${orderId} not found`)
  const last = [...(order.texts ?? [])].reverse().find((t) => t.kind === kind)
  if (!last) throw new Error('This order has no such text to send again.')
  if (!textStatus(last).problem) throw new Error('This text is not stuck or failed, so it was not sent again.')
  if (!canSendSms()) throw new Error('No SMS phone set up')
  await sendOrderText(kind, order)
  return true
}
