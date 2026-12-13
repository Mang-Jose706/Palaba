import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { getPaymentChecks, recordRiderCash, reportPaymentNotReceived, resolvePaymentProblem, verifyPayment } from './collections.js'
import { completeDelivery, getRiderDay } from './rider.js'
import { getOrderByTrackingCode, recordPayment, sendOutForDelivery } from './orders.js'
import { getReport } from './reports.js'
import { paymentCheck } from '../utils/payments.js'
import { canRecordPayment } from '../utils/orderRules.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const order = (id) => getData().orders.find((o) => o.id === id)

/** LT-1044 (ready, unpaid ₱300, delivered by rider r-01 Arnel): the rider delivers it and takes cash. */
async function riderDeliversForCash() {
  await sendOutForDelivery('LT-1044', { by: 'u-02' })
  await completeDelivery('LT-1044', { riderId: 'r-01', cashCollected: true })
}

describe('riders never record payments; staff record the cash they hand in', () => {
  it('after delivery the order is unpaid, with the cash marked as with the rider', async () => {
    await riderDeliversForCash()
    const o = order('LT-1044')
    expect(o.status).toBe('delivered')
    expect(o.payment).toBeNull()
    expect(paymentCheck(o).text).toBe('Cash with rider')
    expect(canRecordPayment(o)).toBe(true) // delivered, but the cash can still be recorded
    expect((await getRiderDay('r-01')).cashToHandIn).toBe(300)
    const { cash } = await getPaymentChecks()
    expect(cash).toEqual([expect.objectContaining({ rider: { id: 'r-01', name: expect.any(String) }, total: 300 })])
  })

  it('the customer’s tracking page shows it as paid', async () => {
    await riderDeliversForCash()
    const t = await getOrderByTrackingCode(order('LT-1044').trackingCode)
    expect(t.paid).toBe(true)
    expect(t.collectedBy).toBe('rider')
  })

  it('staff record the handed-in cash: paid, by staff, handed in by the rider', async () => {
    await riderDeliversForCash()
    await expect(recordPayment('LT-1044', { method: 'gcash', reference: '1', by: 'u-02' })).rejects.toThrow(/Record it as cash/)
    await recordPayment('LT-1044', { method: 'cash', by: 'u-02' })
    const o = order('LT-1044')
    expect(o.payment).toMatchObject({ method: 'cash', amount: 300, recordedBy: 'u-02', handedInBy: 'r-01' })
    expect(o.riderCash.handedInAt).toBeTruthy()
    expect(paymentCheck(o).text).toBe('Cash handed in by rider')
    expect((await getRiderDay('r-01')).cashToHandIn).toBe(0)
    expect((await getPaymentChecks()).cash).toEqual([])
  })

  it('“record all” records every order the rider still holds cash for', async () => {
    await riderDeliversForCash()
    expect(await recordRiderCash('r-01', { by: 'u-02' })).toEqual({ count: 1, total: 300 })
    expect(order('LT-1044').payment.handedInBy).toBe('r-01')
    await expect(recordRiderCash('r-01')).rejects.toThrow(/no cash/)
  })

  it('Reports show each rider’s cash collected, handed in and still held', async () => {
    await riderDeliversForCash()
    let arnel = (await getReport()).riders.find((r) => r.riderId === 'r-01')
    expect(arnel).toMatchObject({ cashCollected: 300, handedIn: 0, cashWithRider: 300 })
    await recordRiderCash('r-01', { by: 'u-02' })
    arnel = (await getReport()).riders.find((r) => r.riderId === 'r-01')
    expect(arnel).toMatchObject({ cashCollected: 300, handedIn: 300, cashWithRider: 0 })
  })
})

describe('e-wallet payments are verified by staff', () => {
  it('a GCash payment recorded by staff waits until someone finds it in the shop’s account', async () => {
    await recordPayment('LT-1051', { method: 'gcash', reference: '5012345678', by: 'u-02' })
    expect(paymentCheck(order('LT-1051')).text).toBe('To verify')
    expect((await getPaymentChecks()).toVerify.map((i) => i.orderId)).toContain('LT-1051')
    await verifyPayment('LT-1051', { by: 'u-03' })
    expect(order('LT-1051').payment).toMatchObject({ verifiedBy: 'u-03' })
    expect(paymentCheck(order('LT-1051')).text).toBe('Verified')
    await expect(verifyPayment('LT-1051')).rejects.toThrow(/nothing to verify/)
  })

  it('a payment staff can’t find is flagged with a note, and the owner can resolve it', async () => {
    await recordPayment('LT-1051', { method: 'maya', reference: '999', by: 'u-02' })
    await expect(reportPaymentNotReceived('LT-1051', { note: ' ' })).rejects.toThrow(/Say what you found/)
    await reportPaymentNotReceived('LT-1051', { note: 'No Maya payment with this reference', by: 'u-02' })
    expect(paymentCheck(order('LT-1051')).text).toBe('Payment not received')
    expect((await getPaymentChecks()).problems.map((p) => p.orderId)).toContain('LT-1051')
    await resolvePaymentProblem('LT-1051', { by: 'u-01' })
    expect(order('LT-1051').payment.problem.resolvedBy).toBe('u-01')
  })

  it('cash taken at the counter needs no check', async () => {
    await recordPayment('LT-1051', { method: 'cash', by: 'u-02' })
    expect(paymentCheck(order('LT-1051'))).toBeNull()
  })
})

describe('payment receipt text to the customer', () => {
  it('is sent when staff record cash a rider handed in, naming the rider', async () => {
    await riderDeliversForCash()
    await recordPayment('LT-1044', { method: 'cash', by: 'u-02' })
    expect(order('LT-1044').texts.at(-1).kind).toBe('payment_received')
    expect(console.log.mock.calls.at(-1)[0]).toMatch(/Payment received for LT-1044: ₱300 by cash to rider Arnel/)
  })

  it('is sent for an e-wallet payment, but not for cash at the counter', async () => {
    await recordPayment('LT-1051', { method: 'gcash', reference: '123', by: 'u-02' })
    expect(order('LT-1051').texts.at(-1)?.kind).toBe('payment_received')
    await recordPayment('LT-1038', { method: 'cash', by: 'u-02' })
    expect(order('LT-1038').texts.some((t) => t.kind === 'payment_received')).toBe(false)
  })
})
