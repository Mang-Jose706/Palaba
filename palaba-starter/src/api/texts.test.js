import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { changeStatus, createOrder } from './orders.js'
import { listTexts, setSmsSender, smsMode } from './sms.js'
import { semaphoreFromEnv } from '../../server/semaphore.js'
import { upcomingDays } from '../utils/format.js'

const newPickup = () =>
  createOrder({
    type: 'home_pickup',
    customer: { name: 'Text Test', mobile: '09170003333' },
    service: 'wash_dry',
    returnMethod: 'shop_pickup',
    paymentOption: 'after_weighing',
    riderId: 'r-01',
    pickup: { date: upcomingDays(1)[0].value, address: 'Purok 1' },
  })

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => setSmsSender(null))

describe('texts outbox', () => {
  it('keeps the full message of every text, newest first, without sending it', async () => {
    expect(smsMode()).toBe('outbox')
    const o = await newPickup()
    const { mode, texts } = await listTexts()
    expect(mode).toBe('outbox')
    expect(texts[0]).toMatchObject({ orderId: o.id, kind: 'pickup_scheduled', kindLabel: 'Pickup scheduled', to: '09170003333', status: 'outbox', customerName: 'Text Test' })
    expect(texts[0].message).toMatch(/Pin your exact location and track: /)
  })

  it('texts only when the customer must act', async () => {
    const o = await createOrder({ type: 'drop_off', customer: { name: 'Walk In', mobile: '09170004444' }, service: 'wash_dry', kg: 3, paymentOption: 'pay_at_pickup' })
    await changeStatus(o.id, 'in_progress')
    expect((await listTexts()).texts.filter((t) => t.orderId === o.id)).toEqual([]) // received + washing: no text
    await changeStatus(o.id, 'ready')
    expect((await listTexts()).texts.filter((t) => t.orderId === o.id).map((t) => t.kind)).toEqual(['ready_for_pickup'])
  })

  it('with a gateway, texts are really sent; a failure is shown and the order still goes through', async () => {
    const sent = []
    setSmsSender(async (to, message) => sent.push({ to, message }))
    await newPickup()
    expect(sent).toHaveLength(1)
    expect((await listTexts()).texts[0].status).toBe('sent')

    setSmsSender(async () => {
      throw new Error('no credits')
    })
    const o = await newPickup()
    expect(o.id).toBeTruthy()
    expect((await listTexts()).texts[0]).toMatchObject({ status: 'failed', error: 'no credits' })
  })
})

describe('Semaphore gateway', () => {
  it('is off without an API key', () => {
    expect(semaphoreFromEnv({})).toBeNull()
  })

  it('posts the number and message, and never reports the key on failure', async () => {
    const calls = []
    const ok = semaphoreFromEnv({ SEMAPHORE_API_KEY: 'secret-key' }, { fetchImpl: async (url, init) => (calls.push({ url, body: String(init.body) }), new Response(JSON.stringify([{ message_id: 7 }]), { status: 200 })) })
    expect(await ok('0917 000 3333', 'Hello')).toEqual({ id: 7 })
    expect(calls[0].url).toBe('https://api.semaphore.co/api/v4/messages')
    expect(calls[0].body).toContain('number=09170003333')
    const bad = semaphoreFromEnv({ SEMAPHORE_API_KEY: 'secret-key' }, { fetchImpl: async () => new Response('{"apikey":["invalid"]}', { status: 401 }) })
    await expect(bad('09170003333', 'x')).rejects.toThrow(/HTTP 401/)
    await expect(bad('09170003333', 'x')).rejects.not.toThrow(/secret-key/)
  })
})
