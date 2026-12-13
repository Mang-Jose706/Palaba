// Online payment with a simulated PayMongo: no network, no real keys.
import crypto from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import sample from '../src/test/sampleData.js'
import { createApp } from './app.js'
import { createEngine } from './engine.js'
import { createLoginLimiter } from './sessions.js'
import { createPaymongo, paidPaymentFromEvent } from './paymongo.js'

const WEBHOOK_SECRET = 'whsk_test_secret'
const sign = (raw, t = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET) =>
  `t=${t},te=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')},li=`

/** What PayMongo sends when a checkout is paid. */
function paidEvent({ orderId, amount, source = 'gcash', paymentId = 'pay_test_1', eventId = 'evt_1' }) {
  return {
    data: {
      id: eventId,
      type: 'event',
      attributes: {
        type: 'checkout_session.payment.paid',
        livemode: false,
        data: {
          id: 'cs_test_1',
          type: 'checkout_session',
          attributes: {
            reference_number: orderId,
            metadata: { order_id: orderId },
            payments: [{ id: paymentId, type: 'payment', attributes: { amount: Math.round(amount * 100), currency: 'PHP', status: 'paid', source: { type: source } } }],
          },
        },
      },
    },
  }
}

describe('PayMongo client', () => {
  const pm = createPaymongo({ secretKey: 'sk_test_x', webhookSecret: WEBHOOK_SECRET })

  it('accepts only a correctly signed body (test mode uses te)', () => {
    const raw = '{"hello":"world"}'
    expect(pm.verifySignature(Buffer.from(raw), sign(raw))).toBe(true)
    expect(pm.verifySignature(Buffer.from('{"hello":"WORLD"}'), sign(raw))).toBe(false) // body changed
    expect(pm.verifySignature(Buffer.from(raw), sign(raw, undefined, 'whsk_wrong'))).toBe(false) // forged
    expect(pm.verifySignature(Buffer.from(raw), undefined)).toBe(false)
    expect(pm.verifySignature(Buffer.from(raw), 't=1,te=zz,li=')).toBe(false)
  })

  it('live keys check the li part, not te', () => {
    const live = createPaymongo({ secretKey: 'sk_live_x', webhookSecret: WEBHOOK_SECRET })
    const raw = '{}'
    expect(live.verifySignature(Buffer.from(raw), sign(raw))).toBe(false)
  })

  it('sends PayMongo the exact amount in centavos, the order reference and the methods', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { id: 'cs_1', attributes: { checkout_url: 'https://checkout.paymongo.com/cs_1' } } }) }))
    const client = createPaymongo({ secretKey: 'sk_test_abc', webhookSecret: 'w', fetchImpl })
    const out = await client.createCheckout({ orderId: 'LT-1', amount: 250.5, successUrl: 's', cancelUrl: 'c', description: 'd' })
    expect(out).toEqual({ id: 'cs_1', url: 'https://checkout.paymongo.com/cs_1' })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://api.paymongo.com/v1/checkout_sessions')
    expect(init.headers.authorization).toBe(`Basic ${Buffer.from('sk_test_abc:').toString('base64')}`)
    const attrs = JSON.parse(init.body).data.attributes
    expect(attrs.line_items).toEqual([{ name: 'Laundry order LT-1', amount: 25050, currency: 'PHP', quantity: 1 }])
    expect(attrs.payment_method_types).toEqual(['gcash', 'paymaya', 'card'])
    expect(attrs).toMatchObject({ reference_number: 'LT-1', metadata: { order_id: 'LT-1' }, success_url: 's', cancel_url: 'c' })
  })

  it('reads the paid payment out of the webhook event', () => {
    expect(paidPaymentFromEvent(paidEvent({ orderId: 'LT-9', amount: 300, source: 'paymaya' }))).toMatchObject({
      orderId: 'LT-9',
      paymentId: 'pay_test_1',
      amount: 300,
      method: 'maya',
      checkoutId: 'cs_test_1',
    })
    expect(paidPaymentFromEvent({ data: { attributes: { type: 'payment.failed' } } })).toBeNull()
  })
})

describe('online payment through the API', () => {
  let server
  let base
  let fetchImpl
  const order = () => sample.orders.find((o) => o.id === 'LT-1051') // received, weighed, unpaid, shop pickup
  let engine

  beforeAll(async () => {
    process.env.PAYMONGO_SECRET_KEY = 'sk_test_abc'
    process.env.PAYMONGO_WEBHOOK_SECRET = WEBHOOK_SECRET
    vi.spyOn(console, 'log').mockImplementation(() => {})
    fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { id: 'cs_test_1', attributes: { checkout_url: 'https://checkout.paymongo.com/cs_test_1' } } }) }))
    engine = createEngine({ loadAll: async () => structuredClone(sample), saveChanges: async () => {} })
    await engine.init()
    const paymongo = createPaymongo({ secretKey: 'sk_test_abc', webhookSecret: WEBHOOK_SECRET, fetchImpl })
    const app = createApp({ engine, sessions: { find: async () => null }, limiter: createLoginLimiter(), logger: {}, paymongo, publicUrl: 'https://shop.example' })
    await new Promise((resolve) => {
      server = app.listen(0, resolve)
    })
    base = `http://127.0.0.1:${server.address().port}`
  })

  afterAll(() => {
    server?.close()
    delete process.env.PAYMONGO_SECRET_KEY
    delete process.env.PAYMONGO_WEBHOOK_SECRET
  })

  beforeEach(() => fetchImpl.mockClear())

  const live = () => engine.data().orders.find((o) => o.id === 'LT-1051')
  const postWebhook = (body, signature) =>
    fetch(`${base}/api/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'paymongo-signature': signature }, body })

  it('the tracking page offers "Pay online", and the checkout is created once and reused', async () => {
    const t = await (await fetch(`${base}/api/track/${order().trackingCode}`)).json()
    expect(t.payOnline).toBe(true)
    const first = await (await fetch(`${base}/api/track/${order().trackingCode}/pay`, { method: 'POST' })).json()
    expect(first.url).toBe('https://checkout.paymongo.com/cs_test_1')
    const sent = JSON.parse(fetchImpl.mock.calls[0][1].body).data.attributes
    expect(sent.success_url).toBe(`https://shop.example/t/${order().trackingCode}?paid=1`)
    await fetch(`${base}/api/track/${order().trackingCode}/pay`, { method: 'POST' })
    expect(fetchImpl).toHaveBeenCalledTimes(1) // same link reused
  })

  it('a forged webhook is refused and nothing is recorded', async () => {
    const raw = JSON.stringify(paidEvent({ orderId: 'LT-1051', amount: 200 }))
    const res = await postWebhook(raw, sign(raw, undefined, 'whsk_attacker'))
    expect(res.status).toBe(400)
    expect(live().payment).toBeNull()
  })

  it('a wrong amount is not recorded and is flagged for the owner', async () => {
    const raw = JSON.stringify(paidEvent({ orderId: 'LT-1051', amount: 1, paymentId: 'pay_low' }))
    const body = await (await postWebhook(raw, sign(raw))).json()
    expect(body).toMatchObject({ recorded: false, reason: 'amount does not match' })
    expect(live().payment).toBeNull()
    expect(live().onlinePaymentIssue.problem).toMatch(/order total/)
  })

  it('a signed "paid" webhook marks the order paid; a repeat delivery changes nothing', async () => {
    const amount = (await (await fetch(`${base}/api/track/${order().trackingCode}`)).json()).price.total
    const raw = JSON.stringify(paidEvent({ orderId: 'LT-1051', amount, source: 'gcash', paymentId: 'pay_ok' }))
    const first = await (await postWebhook(raw, sign(raw))).json()
    expect(first).toMatchObject({ ok: true, recorded: true })
    expect(live().payment).toMatchObject({ method: 'gcash', reference: 'pay_ok', amount, recordedBy: 'online', checkoutId: 'cs_test_1' })
    expect(live().texts.at(-1).kind).toBe('payment_received')
    const again = await (await postWebhook(raw, sign(raw))).json()
    expect(again).toMatchObject({ recorded: false, reason: 'already recorded' })
    const t = await (await fetch(`${base}/api/track/${order().trackingCode}`)).json()
    expect(t).toMatchObject({ paid: true, collectedBy: 'online', payOnline: false })
  })

  it('other events are acknowledged and ignored', async () => {
    const raw = JSON.stringify({ data: { id: 'evt_x', attributes: { type: 'payment.failed' } } })
    expect((await postWebhook(raw, sign(raw))).status).toBe(200)
  })
})
