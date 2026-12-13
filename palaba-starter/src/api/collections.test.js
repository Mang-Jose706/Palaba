import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { getPaymentChecks, receiveRiderCash, reportPaymentNotReceived, resolvePaymentProblem, verifyPayment } from './collections.js'
import { getRiderDay, recordDeliveryPayment } from './rider.js'
import { recordPayment, sendOutForDelivery } from './orders.js'
import { getReport } from './reports.js'
import { paymentCheck } from '../utils/payments.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const order = (id) => getData().orders.find((o) => o.id === id)

/** LT-1044 (ready, unpaid, delivered by rider r-01 Arnel): send it out and let the rider take the money. */
async function riderCollects(method = 'cash', reference = '') {
  await sendOutForDelivery('LT-1044', { by: 'u-02' })
  await recordDeliveryPayment('LT-1044', { riderId: 'r-01', method, reference })
  return order('LT-1044').payment.amount
}

describe('cash collected by a rider', () => {
  it('stays with the rider until staff count it, then is turned over', async () => {
    const amount = await riderCollects('cash')
    expect(paymentCheck(order('LT-1044')).text).toBe('Cash with rider')
    expect((await getRiderDay('r-01')).cashToTurnOver).toBe(amount)
    const { cash } = await getPaymentChecks()
    expect(cash).toHaveLength(1)
    expect(cash[0]).toMatchObject({ rider: { id: 'r-01' }, total: amount })

    const t = await receiveRiderCash('r-01', { received: amount, by: 'u-02' })
    expect(t).toMatchObject({ riderId: 'r-01', expected: amount, received: amount, orderIds: ['LT-1044'], by: 'u-02' })
    expect(order('LT-1044').payment.turnoverId).toBe(t.id)
    expect(paymentCheck(order('LT-1044')).text).toBe('Cash turned over')
    expect((await getRiderDay('r-01')).cashToTurnOver).toBe(0)
    expect((await getPaymentChecks()).cash).toHaveLength(0)
    await expect(receiveRiderCash('r-01', { received: 0 })).rejects.toThrow(/no cash/)
  })

  it('a short count needs a note, and the shortage shows in Reports', async () => {
    const amount = await riderCollects('cash')
    await expect(receiveRiderCash('r-01', { received: amount - 100 })).rejects.toThrow(/Add a note/)
    await receiveRiderCash('r-01', { received: amount - 100, note: 'Rider says change was not returned', by: 'u-02' })
    const arnel = (await getReport()).riders.find((r) => r.riderId === 'r-01')
    expect(arnel).toMatchObject({ cashCollected: amount, turnedOver: amount - 100, short: 100, cashWithRider: 0 })
  })

  it('checks the counted amount', async () => {
    await riderCollects('cash')
    await expect(receiveRiderCash('r-01', { received: '' })).rejects.toThrow(/Enter the cash/)
    await expect(receiveRiderCash('r-01', { received: -5 })).rejects.toThrow(/Enter the cash/)
  })
})

describe('e-wallet payments are verified by staff', () => {
  it('a rider’s GCash payment waits until staff find it', async () => {
    await riderCollects('gcash', '5012345678')
    expect(paymentCheck(order('LT-1044')).text).toBe('To verify')
    expect((await getPaymentChecks()).toVerify.map((i) => i.orderId)).toContain('LT-1044')
    await verifyPayment('LT-1044', { by: 'u-02' })
    expect(order('LT-1044').payment).toMatchObject({ verifiedBy: 'u-02' })
    expect(paymentCheck(order('LT-1044')).text).toBe('Verified')
    expect((await getPaymentChecks()).toVerify.map((i) => i.orderId)).not.toContain('LT-1044')
    await expect(verifyPayment('LT-1044')).rejects.toThrow(/nothing to verify/)
  })

  it('a payment staff can’t find is flagged, needs a note, and the owner can resolve it', async () => {
    await riderCollects('maya', '999')
    await expect(reportPaymentNotReceived('LT-1044', { note: ' ' })).rejects.toThrow(/Say what you found/)
    await reportPaymentNotReceived('LT-1044', { note: 'No Maya payment with this reference', by: 'u-02' })
    expect(paymentCheck(order('LT-1044')).text).toBe('Payment not received')
    const { problems, toVerify } = await getPaymentChecks()
    expect(problems.map((p) => p.orderId)).toContain('LT-1044')
    expect(toVerify.map((i) => i.orderId)).not.toContain('LT-1044')
    await resolvePaymentProblem('LT-1044', { by: 'u-01' })
    expect(order('LT-1044').payment.problem.resolvedBy).toBe('u-01')
  })

  it('cash taken at the counter needs no check', async () => {
    await recordPayment('LT-1051', { method: 'cash', by: 'u-02' })
    expect(paymentCheck(order('LT-1051'))).toBeNull()
  })
})

describe('payment receipt text to the customer', () => {
  it('is sent when a rider takes the money, naming the rider', async () => {
    await riderCollects('cash')
    expect(order('LT-1044').texts.at(-1).kind).toBe('payment_received')
    expect(console.log.mock.calls.at(-1)[0]).toMatch(/Payment received for LT-1044: ₱[\d,]+ by cash to rider Arnel/)
  })

  it('is sent for an e-wallet payment recorded at the shop, but not for cash at the counter', async () => {
    await recordPayment('LT-1051', { method: 'gcash', reference: '123', by: 'u-02' })
    expect(order('LT-1051').texts.at(-1)?.kind).toBe('payment_received')
    await recordPayment('LT-1038', { method: 'cash', by: 'u-02' })
    expect(order('LT-1038').texts.some((t) => t.kind === 'payment_received')).toBe(false)
  })
})
