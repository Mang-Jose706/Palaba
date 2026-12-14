import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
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
  })

  it('Reports show each rider’s cash collected, handed in and still held', async () => {
    await riderDeliversForCash()
    let arnel = (await getReport()).riders.find((r) => r.riderId === 'r-01')
    expect(arnel).toMatchObject({ cashCollected: 300, handedIn: 0, cashWithRider: 300 })
    await recordPayment('LT-1044', { method: 'cash', by: 'u-02' })
    arnel = (await getReport()).riders.find((r) => r.riderId === 'r-01')
    expect(arnel).toMatchObject({ cashCollected: 300, handedIn: 300, cashWithRider: 0 })
  })
})

describe('payments at the counter', () => {
  it('cash taken at the counter shows no rider-cash status', async () => {
    await recordPayment('LT-1051', { method: 'cash', by: 'u-02' })
    expect(paymentCheck(order('LT-1051'))).toBeNull()
  })
})

describe('payment receipt text to the customer', () => {
  it('is sent when staff record cash a rider handed in, naming the rider', async () => {
    await riderDeliversForCash()
    await recordPayment('LT-1044', { method: 'cash', by: 'u-02' })
    expect(order('LT-1044').texts.at(-1).kind).toBe('payment_received')
    expect(console.log.mock.calls.at(-1)[0]).toMatch(/Payment received for LT-1044: PHP 300 by cash to rider Arnel/)
  })

  it('is sent for an e-wallet payment, but not for cash at the counter', async () => {
    await recordPayment('LT-1051', { method: 'gcash', reference: '123', by: 'u-02' })
    expect(order('LT-1051').texts.at(-1)?.kind).toBe('payment_received')
    await recordPayment('LT-1038', { method: 'cash', by: 'u-02' })
    expect(order('LT-1038').texts.some((t) => t.kind === 'payment_received')).toBe(false)
  })
})
