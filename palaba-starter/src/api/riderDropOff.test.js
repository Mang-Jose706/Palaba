import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { completePickup, dropOffAtShop, getRiderDay } from './rider.js'
import { getOrder, getOrderByTrackingCode } from './orders.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('rider: pick up, then drop off at the shop', () => {
  it('a picked-up order waits in the rider’s vehicle, and the customer sees "On the way"', async () => {
    await completePickup('LT-1052', { riderId: 'r-01', bags: 1 })
    const day = await getRiderDay('r-01')
    expect(day.inVehicle.map((o) => o.id)).toEqual(expect.arrayContaining(['LT-1041', 'LT-1052']))
    expect(day.later.map((o) => o.id)).not.toContain('LT-1052')
    const t = await getOrderByTrackingCode((await getOrder('LT-1052')).trackingCode)
    expect(t.status).toBe('picked_up')
    expect(t.steps.map((s) => s.status).slice(0, 3)).toEqual(['pickup_scheduled', 'picked_up', 'received'])
    expect(t.steps.find((s) => s.state === 'current').status).toBe('picked_up')
  })

  it('drops off several orders at once: they become received at the shop', async () => {
    await completePickup('LT-1052', { riderId: 'r-01' })
    const res = await dropOffAtShop(['LT-1041', 'LT-1052'], { riderId: 'r-01' })
    expect(res.dropped).toEqual(['LT-1041', 'LT-1052'])
    for (const id of res.dropped) {
      const o = await getOrder(id)
      expect(o.status).toBe('received')
      expect(o.droppedOffAt).toBeTruthy()
      expect(o.history.at(-1)).toMatchObject({ status: 'received', by: 'r-01' })
    }
    expect((await getRiderDay('r-01')).inVehicle).toEqual([])
  })

  it('only the rider’s own picked-up orders, and nothing changes if one is wrong', async () => {
    await expect(dropOffAtShop(['LT-1041'], { riderId: 'r-02' })).rejects.toThrow(/not assigned/)
    await expect(dropOffAtShop(['LT-1041', 'LT-1053'], { riderId: 'r-01' })).rejects.toThrow(/LT-1053 is not in your vehicle/)
    expect((await getOrder('LT-1041')).status).toBe('picked_up')
    await expect(dropOffAtShop([], { riderId: 'r-01' })).rejects.toThrow(/Choose/)
  })

  it('the report counts today’s pickups and deliveries', async () => {
    const before = (await getRiderDay('r-01')).report
    await completePickup('LT-1052', { riderId: 'r-01' })
    expect((await getRiderDay('r-01')).report.pickups).toBe(before.pickups + 1)
  })
})
