import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { changeStatus, createOrder } from './orders.js'
import { notSentNotice, setSmsSender, textOutcome } from './sms.js'
import { androidGatewayFromEnv, toInternational } from '../../server/smsGateway.js'
import { orderToRows, rowsToOrder } from '../../server/db/mapping.js'

const env = { SMS_GATEWAY_URL: 'http://192.168.1.23:8080/', SMS_GATEWAY_USER: 'sms', SMS_GATEWAY_PASSWORD: 'secret-pass' }
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const dropOff = () => createOrder({ type: 'drop_off', customer: { name: 'Gate Test', mobile: '09170005555' }, service: 'wash_dry', kg: 3, paymentOption: 'pay_at_pickup' })
const textsOf = (id) => getData().orders.find((o) => o.id === id).texts ?? []

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => setSmsSender(null))

describe('Android phone SMS gateway', () => {
  it('is off without an address', () => {
    expect(androidGatewayFromEnv({})).toBeNull()
  })

  it('posts the text to the phone with its username and password, in +63 format', async () => {
    const calls = []
    const send = androidGatewayFromEnv(env, { fetchImpl: async (url, init) => (calls.push({ url, init }), json(202, { id: 'abc' })) })
    expect(await send('0917 000 5555', 'Hello')).toEqual({ id: 'abc' })
    expect(calls[0].url).toBe('http://192.168.1.23:8080/message')
    expect(JSON.parse(calls[0].init.body)).toEqual({ textMessage: { text: 'Hello' }, phoneNumbers: ['+639170005555'] })
    expect(calls[0].init.headers.authorization).toBe('Basic ' + Buffer.from('sms:secret-pass').toString('base64'))
  })

  it('falls back to the older message format', async () => {
    const bodies = []
    const send = androidGatewayFromEnv(env, { fetchImpl: async (url, init) => (bodies.push(JSON.parse(init.body)), bodies.length === 1 ? json(400, {}) : json(202, { id: 'x' })) })
    await send('09170005555', 'Hi')
    expect(bodies[1]).toEqual({ message: 'Hi', phoneNumbers: ['+639170005555'] })
  })

  it('explains failures in plain words, never with the password', async () => {
    const refused = androidGatewayFromEnv(env, { fetchImpl: async () => json(401, {}) })
    await expect(refused('09170005555', 'x')).rejects.toThrow(/username or password/)
    const offline = androidGatewayFromEnv(env, { fetchImpl: async () => { throw new TypeError('fetch failed') } })
    await expect(offline('09170005555', 'x')).rejects.toThrow(/Is the app running/)
    await expect(offline('09170005555', 'x')).rejects.not.toThrow(/secret-pass/)
  })

  it('formats Philippine numbers', () => {
    expect(toInternational('09171234567')).toBe('+639171234567')
    expect(toInternational('639171234567')).toBe('+639171234567')
  })
})

describe('sending order texts', () => {
  it('goes through the phone when it is set up', async () => {
    const sent = []
    setSmsSender(async (to, message) => sent.push({ to, message }))
    const o = await dropOff()
    await changeStatus(o.id, 'in_progress')
    await changeStatus(o.id, 'ready')
    expect(sent).toHaveLength(1)
    expect(sent[0].message).toMatch(/is ready for pickup/)
    expect(textsOf(o.id)[0].notSent).toBeUndefined()
  })

  it('a failed or missing phone never blocks the order; the text is marked not sent and kept in the database', async () => {
    setSmsSender(async () => {
      throw new Error('Can’t reach the phone gateway. Is the app running?')
    })
    const o = await dropOff()
    await changeStatus(o.id, 'in_progress')
    const ready = await changeStatus(o.id, 'ready')
    expect(ready.status).toBe('ready')
    expect(textsOf(o.id)[0].notSent).toMatch(/Is the app running/)

    setSmsSender(null)
    const order = getData().orders.find((x) => x.id === o.id)
    const rows = JSON.parse(JSON.stringify(orderToRows(order)))
    const back = rowsToOrder(rows.order, rows.children)
    expect(back.texts[0].notSent).toMatch(/Is the app running/)
  })
})

describe('telling staff what really happened to a text', () => {
  it('reads the result from the order the action returns', async () => {
    setSmsSender(async () => {
      throw new Error('The phone gateway did not answer. Is the phone on and on the same Wi-Fi?')
    })
    const o = await dropOff()
    await changeStatus(o.id, 'in_progress')
    const failed = await changeStatus(o.id, 'ready')
    const outcome = textOutcome(failed, 'ready_for_pickup')
    expect(outcome).toEqual({ sent: false, reason: expect.stringMatching(/did not answer/) })
    expect(notSentNotice(outcome)).toMatch(/^The text was NOT sent \(The phone gateway did not answer.*Wi-Fi\?\)\. Tell the customer another way/)

    setSmsSender(async () => {})
    const o2 = await dropOff()
    await changeStatus(o2.id, 'in_progress')
    expect(textOutcome(await changeStatus(o2.id, 'ready'), 'ready_for_pickup')).toEqual({ sent: true, queued: false })
    expect(textOutcome(o2, 'payment_received')).toBeNull()
  })
})
