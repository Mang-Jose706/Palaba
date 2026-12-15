import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  completeDelivery,
  completePickup,
  getRiderDay,
  getRiderTrip,
  reportTripProblem,
} from './rider.js'
import { changeStatus, getOrder } from './orders.js'
import { resetData } from './store.js'
import { getData } from './store.js'
import sampleData from '../test/sampleData.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('rider pickup', () => {
  it('the rider only picks up: no weight, no payment, order stays Unpaid', async () => {
    const o = await completePickup('LT-1052', { riderId: 'r-01', bags: 2 })
    expect(o.status).toBe('picked_up') // in the rider's vehicle until dropped off at the shop
    expect(o.bags).toBe(2)
    expect(o.kg).toBeNull()
    expect(o.weighedBy).toBeNull()
    expect(o.payment).toBeNull()
    expect(o.price.total).toBeNull()
  })

  it('riders only see their own trips', async () => {
    await expect(getRiderTrip('LT-1052', 'r-02')).rejects.toThrow(/not assigned/)
  })
})

describe('rider delivery', () => {
  it('a paid order is simply delivered', async () => {
    await changeStatus('LT-1044', 'out_for_delivery')
    getData().orders.find((o) => o.id === 'LT-1044').payment = { method: 'gcash', reference: '1', amount: 300, paidAt: new Date().toISOString(), recordedBy: 'u-02' }
    const done = await completeDelivery('LT-1044', { riderId: 'r-01' })
    expect(done.status).toBe('delivered')
    expect(done.riderCash).toBeUndefined()
  })

  it('an unpaid order needs the rider to confirm the cash; it stays unpaid until staff record it (rule 2)', async () => {
    await changeStatus('LT-1044', 'out_for_delivery')
    await expect(completeDelivery('LT-1044', { riderId: 'r-01' })).rejects.toThrow(/Collect the full ₱300 in cash/)
    const done = await completeDelivery('LT-1044', { riderId: 'r-01', cashCollected: true })
    expect(done.status).toBe('delivered')
    expect(done.payment).toBeNull()
    expect(done.riderCash).toMatchObject({ amount: 300, by: 'r-01' })
  })
})

describe('trip problems', () => {
  it('records the report and sends no text (rule 5)', async () => {
    await reportTripProblem('LT-1052', { riderId: 'r-01', reason: 'Customer not home', nextStep: 'try_later' })
    const o = await getOrder('LT-1052')
    expect(o.tripIssues).toHaveLength(1)
    expect(o.status).toBe('pickup_scheduled')
    expect(o.texts.filter((t) => t.at > o.tripIssues[0].at)).toEqual([])
  })
})

describe("today's trips", () => {
  it('sorts pickups by date, then booking order, and totals what to collect', async () => {
    const day = await getRiderDay('r-01')
    expect(day.later.map((o) => o.id)).toEqual(['LT-1052', 'LT-1053']) // booked earlier first
    expect(day.now.map((o) => o.id)).toEqual(['LT-1043'])
    expect(day.toCollectOnDelivery).toBe(0) // LT-1043 was paid at the door
  })

})
