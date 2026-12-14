import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { createOrder, findTrackingCode } from './orders.js'
import { previewOrderText, setSmsSender, textsCarryLinks, textsToFollow } from './sms.js'
import { semaphoreFromEnv } from '../../server/semaphore.js'
import { smsFromEnv } from '../../server/smsProvider.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => setSmsSender(null))

describe('Track my order (order number + mobile number)', () => {
  const order = () => sampleData.orders.find((o) => o.id === 'LT-1047')
  const mobileOf = (o) => sampleData.customers.find((c) => c.id === o.customerId).mobile

  it('finds the tracking code when both match, however the customer types them', async () => {
    const o = order()
    for (const id of ['LT-1047', 'lt-1047', 'LT 1047', '1047']) {
      expect((await findTrackingCode({ orderId: id, mobile: mobileOf(o) })).code).toBe(o.trackingCode)
    }
    const spaced = mobileOf(o).replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3')
    expect((await findTrackingCode({ orderId: 'LT-1047', mobile: spaced })).code).toBe(o.trackingCode)
  })

  it('gives one answer for a wrong number or a wrong order, and checks the inputs', async () => {
    await expect(findTrackingCode({ orderId: 'LT-1047', mobile: '09999999999' })).rejects.toThrow(/No order matches/)
    await expect(findTrackingCode({ orderId: 'LT-9999', mobile: mobileOf(order()) })).rejects.toThrow(/No order matches/)
    await expect(findTrackingCode({ orderId: '', mobile: '09171234567' })).rejects.toThrow(/order number/)
    await expect(findTrackingCode({ orderId: 'LT-1047', mobile: '123' })).rejects.toThrow(/11-digit/)
  })
})

describe('tracking links in texts', () => {
  const o = () => sampleData.orders.find((x) => x.id === 'LT-1047')

  it('are left out with a regular SIM (Android phone), which networks would drop', () => {
    setSmsSender(Object.assign(async () => ({ id: '1' }), { allowsLinks: false }))
    expect(textsCarryLinks()).toBe(false)
    expect(previewOrderText('ready_for_pickup', o())).not.toMatch(/\/t\//)
    expect(previewOrderText('pickup_scheduled', { ...o(), pickup: { date: '2026-12-15' } })).toMatch(/Track it on our website with order no\. LT-1047/)
  })

  it('come back with Semaphore, a registered business sender', () => {
    setSmsSender(Object.assign(async () => ({ id: '1' }), { allowsLinks: true }))
    expect(textsCarryLinks()).toBe(true)
    expect(previewOrderText('ready_for_pickup', o())).toMatch(/Track: \S*\/t\/\w+$/)
    expect(previewOrderText('pickup_scheduled', { ...o(), pickup: { date: '2026-12-15' } })).toMatch(/Pin your exact location and track: \S*\/t\//)
  })

  it('with Semaphore, "sent" is final (it reports no handset delivery)', async () => {
    const sender = Object.assign(async () => ({ id: 'sem-1' }), { allowsLinks: true, finalOnSent: true })
    setSmsSender(sender)
    const created = await createOrder({ type: 'home_pickup', customer: { name: 'Sem Test', mobile: '09170006666' }, service: 'wash_dry', returnMethod: 'shop_pickup', paymentOption: 'after_weighing', riderId: 'r-01', pickup: { date: '2026-12-15', address: 'Purok 1' } })
    expect(textsToFollow()).toEqual([{ orderId: created.id, gatewayId: 'sem-1' }]) // queued: follow it
    getData().orders.find((x) => x.id === created.id).texts.at(-1).state = 'sent'
    expect(textsToFollow()).toEqual([]) // sent: done
  })
})

describe('Semaphore', () => {
  const env = { SEMAPHORE_API_KEY: 'secret-key', SEMAPHORE_SENDER_NAME: 'PALABA' }
  const reply = (status, body) => new Response(JSON.stringify(body), { status })

  it('is off without a key', () => {
    expect(semaphoreFromEnv({})).toBeNull()
  })

  it('sends with the sender name and returns the message id', async () => {
    const calls = []
    const send = semaphoreFromEnv(env, { fetchImpl: async (url, init) => (calls.push({ url, body: String(init.body) }), reply(200, [{ message_id: 4242, status: 'Pending' }])) })
    expect(await send('0917 000 6666', 'Hi')).toEqual({ id: '4242' })
    expect(calls[0].url).toBe('https://api.semaphore.co/api/v4/messages')
    expect(calls[0].body).toContain('number=09170006666')
    expect(calls[0].body).toContain('sendername=PALABA')
    expect(send.allowsLinks).toBe(true)
  })

  it('maps statuses, and never shows the key in errors', async () => {
    const statusOf = async (s) => semaphoreFromEnv(env, { fetchImpl: async () => reply(200, [{ status: s }]) }).status('1')
    expect(await statusOf('Queued')).toEqual({ state: 'Pending' })
    expect(await statusOf('Sent')).toEqual({ state: 'Sent' })
    expect(await statusOf('Failed')).toEqual({ state: 'Failed', error: 'Semaphore: Failed' })
    const bad = semaphoreFromEnv(env, { fetchImpl: async () => reply(401, { apikey: ['invalid'] }) })
    await expect(bad('09170006666', 'x')).rejects.toThrow(/refused the API key/)
    await expect(bad('09170006666', 'x')).rejects.not.toThrow(/secret-key/)
  })
})

describe('choosing the SMS provider', () => {
  it('Semaphore when chosen, the Android phone when its address is set, otherwise off', () => {
    expect(smsFromEnv({ SMS_PROVIDER: 'semaphore', SEMAPHORE_API_KEY: 'k' }).target).toMatch(/Semaphore/)
    expect(smsFromEnv({ SMS_GATEWAY_URL: 'http://192.168.1.7:8080' }).target).toMatch(/Android phone/)
    expect(smsFromEnv({ SMS_PROVIDER: 'semaphore' })).toBeNull() // chosen but no key
    expect(smsFromEnv({})).toBeNull()
  })
})
