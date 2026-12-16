import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { changeStatus, createOrder, getAttention } from './orders.js'
import { explainSmsError, refreshTextStates, resendOrderText, setSmsSender, setSmsStatusChecker, textOutcome, textStatus, textsToFollow } from './sms.js'
import { androidGatewayFromEnv } from '../../server/smsGateway.js'

let phone // gateway id → state the fake SMS phone reports
let n
beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  phone = new Map()
  n = 0
  setSmsSender(async () => {
    const id = `msg-${++n}`
    phone.set(id, { state: 'Pending' })
    return { id }
  })
  setSmsStatusChecker(async (id) => phone.get(id))
})
afterEach(() => {
  setSmsSender(null)
  setSmsStatusChecker(null)
  vi.useRealTimers()
})

const readyOrder = async () => {
  const o = await createOrder({ type: 'drop_off', customer: { name: 'Jose Test', mobile: '09703649413' }, service: 'wash_dry', kg: 3, paymentOption: 'pay_at_pickup' })
  await changeStatus(o.id, 'in_progress')
  return changeStatus(o.id, 'ready')
}
const lastText = (id) => getData().orders.find((o) => o.id === id).texts.at(-1)

describe('following a text until it is delivered', () => {
  it('starts as queued on the phone, then becomes delivered', async () => {
    const o = await readyOrder()
    expect(lastText(o.id)).toMatchObject({ gatewayId: 'msg-1', state: 'queued' })
    expect(textOutcome(o, 'ready_for_pickup')).toEqual({ sent: true, queued: true })
    expect(textsToFollow()).toEqual([{ orderId: o.id, gatewayId: 'msg-1' }])

    phone.set('msg-1', { state: 'Delivered' })
    expect(await refreshTextStates()).toBe(1)
    expect(textStatus(lastText(o.id))).toMatchObject({ state: 'delivered', label: 'Delivered', problem: false })
    expect(textsToFollow()).toEqual([]) // done: no more checks
    expect(await refreshTextStates()).toBe(0)
  })

  it('a text the network refuses after "Delivered" ends as not sent, in plain words', async () => {
    const o = await readyOrder()
    phone.set('msg-1', { state: 'Failed', error: 'Delivery result from SC +639170000295: 69' })
    await refreshTextStates()
    expect(textStatus(lastText(o.id))).toMatchObject({ state: 'failed', problem: true, reason: 'The network refused to deliver it (code 69)' })
  })

  it('explains the phone’s error codes', () => {
    expect(explainSmsError('Send result: RESULT_RIL_MODEM_ERR (The vendor RIL…)')).toMatch(/modem could not send it/)
    expect(explainSmsError('RESULT_ERROR_NO_SERVICE')).toMatch(/no signal/)
  })

  it('a text still queued after 2 minutes counts as stuck', async () => {
    const o = await readyOrder()
    const t = lastText(o.id)
    expect(textStatus(t).problem).toBe(false)
    expect(textStatus(t, new Date(Date.now() + 3 * 60 * 1000))).toMatchObject({ label: 'Stuck on the SMS phone', problem: true })
  })

  it('an unreachable phone leaves the text as it was, to check again later', async () => {
    const o = await readyOrder()
    setSmsStatusChecker(async () => {
      throw new Error('timeout')
    })
    expect(await refreshTextStates()).toBe(0)
    expect(lastText(o.id).state).toBe('queued')
  })
})

describe('failed texts need attention and can be sent again', () => {
  it('shows in the bell, and Send again hands it to the phone once more', async () => {
    const o = await readyOrder()
    phone.set('msg-1', { state: 'Failed', error: 'RESULT_RIL_MODEM_ERR' })
    await refreshTextStates()
    const group = (await getAttention()).groups.find((g) => g.id === 'texts')
    expect(group.items).toEqual([{ id: o.id, customerName: 'Jose Test', detail: expect.stringMatching(/^Ready for pickup: The SMS phone’s modem/), mark: expect.any(String) }])

    await resendOrderText(o.id, 'ready_for_pickup')
    expect(lastText(o.id)).toMatchObject({ gatewayId: 'msg-2', state: 'queued' })
    expect((await getAttention()).groups.find((g) => g.id === 'texts')).toBeUndefined()
    await expect(resendOrderText(o.id, 'ready_for_pickup')).rejects.toThrow(/not stuck or failed/)
  })
})

describe('Android gateway status lookup', () => {
  it('reads the final message state and the recipient error', async () => {
    const env = { SMS_GATEWAY_URL: 'http://192.168.1.7:8080', SMS_GATEWAY_USER: 'sms', SMS_GATEWAY_PASSWORD: 'x' }
    const urls = []
    const gw = androidGatewayFromEnv(env, {
      fetchImpl: async (url) => (
        urls.push(url),
        new Response(JSON.stringify({ state: 'Failed', recipients: [{ state: 'Delivered', error: 'Delivery result from SC +639170000295: 69' }] }), { status: 200 })
      ),
    })
    expect(await gw.status('p2LO6')).toEqual({ state: 'Failed', error: 'Delivery result from SC +639170000295: 69' })
    expect(urls[0]).toBe('http://192.168.1.7:8080/message/p2LO6')
  })
})
