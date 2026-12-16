import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { createOrder, getAttention, getSlots } from './orders.js'
import { pickupMissed, washDay } from '../utils/capacity.js'
import { toDateKey } from '../utils/format.js'

const day = (offset) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return toDateKey(d)
}
const today = day(0)

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => vi.useRealTimers())

describe('slots: what counts on today', () => {
  it('a pickup not collected on its day takes no slot today, and needs attention', async () => {
    const missed = { id: 'X', status: 'pickup_scheduled', pickup: { date: day(-1) }, createdAt: new Date().toISOString() }
    expect(pickupMissed(missed, today)).toBe(true)
    expect(washDay(missed, today)).toBe(day(-1)) // stays on its past day

    // A real one: book a pickup for today, then pretend the day passed.
    const o = await createOrder({ type: 'home_pickup', customer: { name: 'Late Pickup', mobile: '09170007777' }, service: 'wash_dry', returnMethod: 'shop_pickup', paymentOption: 'after_weighing', riderId: 'r-01', pickup: { date: today, address: 'Purok 1' } })
    const before = (await getSlots([today]))[0].used
    getData().orders.find((x) => x.id === o.id).pickup.date = day(-1)
    expect((await getSlots([today]))[0].used).toBe(before - 1)
    const group = (await getAttention()).groups.find((g) => g.id === 'missed')
    expect(group.items.map((i) => i.id)).toContain(o.id)
    expect(group.items.find((i) => i.id === o.id).detail).toMatch(/reschedule/)
  })

  it('laundry already at the shop but not washed on its day still rolls over to today', () => {
    const atShop = { id: 'Y', status: 'received', kg: 5, washDate: day(-2), createdAt: new Date().toISOString() }
    expect(washDay(atShop, today)).toBe(today)
  })

  it('booking counts bulky items, so a day cannot be overbooked with comforters', async () => {
    getData().settings.dailySessions = 2
    const base = { type: 'home_pickup', customer: { name: 'Bulky Booker', mobile: '09170008888' }, service: 'wash_dry', returnMethod: 'shop_pickup', paymentOption: 'after_weighing', riderId: 'r-01', pickup: { date: day(3), address: 'Purok 1' } }
    await createOrder({ ...base, bulky: { comforter: 2 }, pickup: { date: day(4), address: 'Purok 1' } }) // next day full: no temporary slot
    await expect(createOrder({ ...base, bulky: { comforter: 3 } })).rejects.toThrow(/full|only/)
    const ok = await createOrder({ ...base, bulky: { comforter: 2 } })
    expect(ok.id).toBeTruthy()
    expect((await getSlots([day(3)]))[0]).toMatchObject({ used: 2, left: 0 })
  })
})
