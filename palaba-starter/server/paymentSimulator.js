// Payment simulator: stands in for PayMongo when the shop has no PayMongo
// account yet (PAYMONGO_SIMULATOR=1 in server/.env). NO REAL MONEY.
//
// It behaves like PayMongo from Palaba's point of view:
//   1. createCheckout() returns a checkout address (here: /pay-simulator/<id>)
//   2. that page shows the amount with Authorize / Fail, like PayMongo's test page
//   3. Authorize sends a "checkout_session.payment.paid" webhook in PayMongo's
//      format, signed the same way (HMAC-SHA256), to Palaba's real webhook
//      route over HTTP. So the same signature check and the same payment
//      recording run as with the real PayMongo.

import crypto from 'node:crypto'
import express from 'express'
import { createPaymongo } from './paymongo.js'

const METHODS = [
  ['gcash', 'GCash'],
  ['paymaya', 'Maya'],
  ['card', 'Card'],
]

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const peso = (n) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

/**
 * @param {{ webhookUrl: () => string, logger?: object, fetchImpl?: Function }} opts
 *   `webhookUrl` is read when a payment is authorized (the port is known by then).
 */
export function createPaymentSimulator({ webhookUrl, logger = console, fetchImpl = (...a) => fetch(...a) }) {
  // A fresh secret each run, shared only between the simulator and the webhook check.
  const webhookSecret = `whsk_sim_${crypto.randomBytes(16).toString('hex')}`
  const verifier = createPaymongo({ secretKey: 'sk_test_simulator', webhookSecret })
  const sessions = new Map() // id → { orderId, amount, successUrl, cancelUrl, status }

  async function createCheckout({ orderId, amount, successUrl, cancelUrl }) {
    const id = `cs_sim_${crypto.randomBytes(8).toString('hex')}`
    sessions.set(id, { orderId, amount, successUrl, cancelUrl, status: 'active' })
    return { id, url: `${new URL(successUrl).origin}/pay-simulator/${id}` }
  }

  /** PayMongo's event body for a paid checkout session. */
  function paidEvent(id, s, source) {
    return {
      data: {
        id: `evt_sim_${crypto.randomBytes(8).toString('hex')}`,
        type: 'event',
        attributes: {
          type: 'checkout_session.payment.paid',
          livemode: false,
          created_at: Math.floor(Date.now() / 1000),
          data: {
            id,
            type: 'checkout_session',
            attributes: {
              reference_number: s.orderId,
              metadata: { order_id: s.orderId },
              payments: [
                {
                  id: `pay_sim_${crypto.randomBytes(8).toString('hex')}`,
                  type: 'payment',
                  attributes: { amount: Math.round(s.amount * 100), currency: 'PHP', status: 'paid', source: { type: source } },
                },
              ],
            },
          },
        },
      },
    }
  }

  function page(id, s, error = '') {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Payment simulator · ${esc(s.orderId)}</title>
<style>
  body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f3f5f9;color:#232f5c}
  .wrap{max-width:420px;margin:0 auto;padding:24px 16px}
  .warn{background:#fcf1dc;color:#83520a;border-radius:10px;padding:10px 14px;font-size:14px;font-weight:600;text-align:center}
  .card{background:#fff;border:1px solid #dfe4ee;border-radius:14px;padding:20px;margin-top:16px}
  .muted{color:#5b6785;font-size:14px}.amt{font-size:34px;font-weight:700;margin:4px 0 2px}
  label{display:flex;align-items:center;gap:10px;border:1px solid #dfe4ee;border-radius:10px;padding:12px;margin-top:10px;font-weight:600;cursor:pointer}
  button{width:100%;min-height:48px;border:0;border-radius:10px;font-size:16px;font-weight:700;margin-top:14px;cursor:pointer}
  .ok{background:#3d7bea;color:#fff}.no{background:#fbe4e0;color:#a32b1a}.err{color:#a32b1a;font-size:14px;margin-top:10px}
</style></head><body><div class="wrap">
  <div class="warn">Payment simulator · test only · no real money</div>
  <div class="card">
    <div class="muted">Pay to the laundry shop for order ${esc(s.orderId)}</div>
    <div class="amt">${esc(peso(s.amount))}</div>
    <div class="muted">Stands in for PayMongo's checkout until the shop has a PayMongo account.</div>
    <form method="post" action="/pay-simulator/${esc(id)}/authorize">
      ${METHODS.map(([v, l], i) => `<label><input type="radio" name="method" value="${v}"${i === 0 ? ' checked' : ''}> ${l}</label>`).join('')}
      <button class="ok" type="submit">Authorize payment</button>
    </form>
    <form method="post" action="/pay-simulator/${esc(id)}/fail"><button class="no" type="submit">Fail payment</button></form>
    ${error ? `<p class="err">${esc(error)}</p>` : ''}
  </div></div></body></html>`
  }

  const router = express.Router()
  router.use('/pay-simulator', express.urlencoded({ extended: false }))

  router.get('/pay-simulator/:id', (req, res) => {
    const s = sessions.get(req.params.id)
    if (!s) return res.status(404).send('This test checkout has expired. Go back to the tracking page and tap Pay online again.')
    if (s.status === 'paid') return res.redirect(s.successUrl)
    res.type('html').send(page(req.params.id, s))
  })

  router.post('/pay-simulator/:id/authorize', async (req, res) => {
    const id = req.params.id
    const s = sessions.get(id)
    if (!s) return res.status(404).send('This test checkout has expired.')
    const source = METHODS.some(([v]) => v === req.body?.method) ? req.body.method : 'gcash'
    const raw = JSON.stringify(paidEvent(id, s, source))
    const t = Math.floor(Date.now() / 1000)
    const te = crypto.createHmac('sha256', webhookSecret).update(`${t}.${raw}`).digest('hex')
    try {
      // Through Palaba's real webhook route, like PayMongo would call it.
      const r = await fetchImpl(webhookUrl(), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'paymongo-signature': `t=${t},te=${te},li=` },
        body: raw,
      })
      if (!r.ok) throw new Error(`webhook answered ${r.status}`)
      s.status = 'paid'
      logger.info?.(`[simulator] ${s.orderId} authorized (${source}, ${peso(s.amount)})`)
      res.redirect(303, s.successUrl)
    } catch (err) {
      logger.error?.('[simulator] webhook failed:', err.message)
      res.status(502).type('html').send(page(id, s, 'The shop’s server did not accept the payment. Try again.'))
    }
  })

  router.post('/pay-simulator/:id/fail', (req, res) => {
    const s = sessions.get(req.params.id)
    if (!s) return res.status(404).send('This test checkout has expired.')
    logger.info?.(`[simulator] ${s.orderId} payment failed on purpose`)
    res.redirect(303, s.cancelUrl)
  })

  return { enabled: true, live: false, simulated: true, createCheckout, verifySignature: verifier.verifySignature, router }
}
