// PayMongo (online payment gateway for GCash, Maya and cards).
// Docs: https://docs.paymongo.com — Checkout Sessions and webhooks.
//
// Settings (server/.env, never in code):
//   PAYMONGO_SECRET_KEY      sk_test_… (test mode) or sk_live_…
//   PAYMONGO_WEBHOOK_SECRET  whsk_…  (from the webhook you register in PayMongo's dashboard)
//   PAYMONGO_CHECKOUT_URL    optional; default https://api.paymongo.com/v1/checkout_sessions
//   PAYMONGO_METHODS         optional; default gcash,paymaya,card

import crypto from 'node:crypto'

/** PayMongo source types → Palaba payment methods. */
const METHOD_FROM_SOURCE = { gcash: 'gcash', paymaya: 'maya', card: 'card' }

export function createPaymongo({
  secretKey,
  webhookSecret,
  checkoutUrl = 'https://api.paymongo.com/v1/checkout_sessions',
  methods = ['gcash', 'paymaya', 'card'],
  fetchImpl = (...args) => fetch(...args),
} = {}) {
  const enabled = Boolean(secretKey && webhookSecret)
  const live = String(secretKey ?? '').startsWith('sk_live_')

  /**
   * Create a hosted checkout for one order, for exactly `amount` pesos.
   * @returns {Promise<{ id: string, url: string }>}
   */
  async function createCheckout({ orderId, amount, successUrl, cancelUrl, description }) {
    if (!enabled) throw Object.assign(new Error('Online payment is not set up on this server.'), { status: 503 })
    const res = await fetchImpl(checkoutUrl, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        data: {
          attributes: {
            line_items: [{ name: `Laundry order ${orderId}`, amount: Math.round(amount * 100), currency: 'PHP', quantity: 1 }],
            payment_method_types: methods,
            success_url: successUrl,
            cancel_url: cancelUrl,
            reference_number: orderId,
            description,
            metadata: { order_id: orderId },
            send_email_receipt: false,
            show_line_items: true,
            show_description: true,
          },
        },
      }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok || !body?.data?.attributes?.checkout_url) {
      const why = body?.errors?.[0]?.detail ?? `HTTP ${res.status}`
      throw Object.assign(new Error(`PayMongo refused the checkout: ${why}`), { status: 502 })
    }
    return { id: body.data.id, url: body.data.attributes.checkout_url }
  }

  /**
   * Check the Paymongo-Signature header: "t=<unix time>,te=<test hex>,li=<live hex>",
   * HMAC-SHA256 of "<t>.<raw body>" with the webhook secret. Test keys use te, live keys li.
   */
  function verifySignature(rawBody, header) {
    if (!webhookSecret || !header) return false
    const parts = Object.fromEntries(
      String(header)
        .split(',')
        .map((p) => {
          const i = p.indexOf('=')
          return [p.slice(0, i).trim(), p.slice(i + 1).trim()]
        }),
    )
    const given = live ? parts.li : parts.te
    if (!parts.t || !given) return false
    const expected = crypto.createHmac('sha256', webhookSecret).update(`${parts.t}.`).update(rawBody).digest('hex')
    const a = Buffer.from(expected, 'hex')
    const b = Buffer.from(given, 'hex')
    return a.length === b.length && crypto.timingSafeEqual(a, b)
  }

  return { enabled, live, createCheckout, verifySignature }
}

/**
 * The paid payment in a "checkout_session.payment.paid" event, or null for any
 * other event.
 * @returns {{ eventId, orderId, checkoutId, paymentId, amount, method } | null}
 */
export function paidPaymentFromEvent(event) {
  const attrs = event?.data?.attributes
  if (attrs?.type !== 'checkout_session.payment.paid') return null
  const session = attrs.data ?? {}
  const payment = (session.attributes?.payments ?? []).find((p) => p.attributes?.status === 'paid')
  if (!payment) return null
  const source = payment.attributes.source?.type
  return {
    eventId: event.data.id,
    orderId: session.attributes?.metadata?.order_id ?? session.attributes?.reference_number,
    checkoutId: session.id,
    paymentId: payment.id,
    amount: payment.attributes.amount / 100,
    method: METHOD_FROM_SOURCE[source] ?? 'online',
  }
}

export function paymongoFromEnv(env = process.env) {
  return createPaymongo({
    secretKey: env.PAYMONGO_SECRET_KEY,
    webhookSecret: env.PAYMONGO_WEBHOOK_SECRET,
    checkoutUrl: env.PAYMONGO_CHECKOUT_URL || undefined,
    methods: env.PAYMONGO_METHODS ? env.PAYMONGO_METHODS.split(',').map((m) => m.trim()).filter(Boolean) : undefined,
  })
}
