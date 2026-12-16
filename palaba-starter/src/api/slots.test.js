import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cancelOrder, createOrder, getSlots, updateOrder } from './orders.js'
import { updateSettings } from './settings.js'
import { resetData } from './store.js'
import mockData from '../data/mock.js'
import sampleData from '../test/sampleData.js'
import { dayOptions, washDay } from '../utils/capacity.js'
import { toDateKey, upcomingDays } from '../utils/format.js'

const [today, tomorrow, later, afterLater] = upcomingDays(4).map((d) => d.value)
const customer = { name: 'Test Customer', mobile: '0917 000 1111' }
const dropOff = (extra) => createOrder({ type: 'drop_off', customer, service: 'wash_dry', kg: 7, paymentOption: 'pay_at_pickup', ...extra })
const pickup = (date) => createOrder({ type: 'home_pickup', customer, service: 'wash_dry', returnMethod: 'shop_pickup', paymentOption: 'after_weighing', riderId: 'r-01', pickup: { date, address: 'Purok 1' } })

beforeEach(async () => {
  resetData({ ...mockData, riders: sampleData.riders })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  await updateSettings({ dailySessions: 3 })
})

describe('laundry slots (daily washing capacity)', () => {
  it('counts sessions by weight and 1 for an unweighed pickup', async () => {
    await dropOff({ kg: 10 }) // 2 sessions
    await pickup(tomorrow)
    const [a, b] = await getSlots([today, tomorrow])
    expect([a.used, a.left, b.used, b.left]).toEqual([2, 1, 1, 2])
  })

  it('blocks a full day when the next day cannot hold the rest either, and frees it when cancelled', async () => {
    const big = await dropOff({ kg: 21 })
    await dropOff({ kg: 21, washDate: tomorrow }) // tomorrow full too: no temporary slot today
    await expect(dropOff()).rejects.toThrow(/full/)
    await expect(pickup(today)).rejects.toThrow(/full/)
    await dropOff({ washDate: later })
    await cancelOrder(big.id, { reason: 'Entered by mistake' })
    await dropOff()
  })

  it('refuses an order when the rest does not fit in the next day', async () => {
    await dropOff({ kg: 14 }) // today 2 of 3
    await dropOff({ kg: 14, washDate: tomorrow }) // tomorrow 1 left
    await expect(dropOff({ kg: 21 })).rejects.toThrow(/no room to hold the rest/) // 1 fits, 2 can't be held
  })

  it('checks the new day when a pickup is rescheduled, but not an unchanged one', async () => {
    const p = await pickup(tomorrow)
    await dropOff({ kg: 21, washDate: later })
    await dropOff({ kg: 21, washDate: afterLater })
    await expect(updateOrder(p.id, { pickup: { date: later } })).rejects.toThrow(/full/)
    await updateSettings({ dailySessions: 1 })
    await updateOrder(p.id, { pickup: { date: tomorrow, address: 'Purok 2' } })
  })

  it('does not schedule a delivery before its wash day', async () => {
    const delivered = { returnMethod: 'home_delivery', riderId: 'r-01', deliveryTo: { address: '1 Test St.' } }
    await expect(dropOff({ washDate: later, promisedAt: new Date().toISOString(), ...delivered })).rejects.toThrow(/before the wash day/)
  })

  it('lists days while the counts are still loading', () => {
    expect(dayOptions([{ value: today, label: 'Today' }], null)).toEqual([{ value: today, label: 'Today', disabled: false }])
  })

  it('has no limit at 0, and waiting orders roll over to today', async () => {
    await updateSettings({ dailySessions: 0 })
    await dropOff({ kg: 70 })
    expect((await getSlots([today]))[0].left).toBeNull()
    expect(washDay({ pickup: { date: '2020-01-01' }, createdAt: '2020-01-01T00:00:00Z' }, toDateKey(new Date()))).toBe(today)
  })
})
