import { beforeEach, describe, expect, it, vi } from 'vitest'
import { changeStatus, createOrder, getSlots } from './orders.js'
import { updateSettings } from './settings.js'
import { getData, resetData } from './store.js'
import mockData from '../data/mock.js'
import sampleData from '../test/sampleData.js'
import { dayOptions, overflowFor, overflowOf, slotsFor } from '../utils/capacity.js'
import { upcomingDays } from '../utils/format.js'

const [today, tomorrow, later] = upcomingDays(3).map((d) => d.value)
const customer = { name: 'Temp Slot', mobile: '0917 000 2222' }
const dropOff = (extra) => createOrder({ type: 'drop_off', customer, service: 'wash_dry', kg: 7, paymentOption: 'pay_at_pickup', ...extra })

beforeEach(async () => {
  resetData({ ...mockData, riders: sampleData.riders })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  await updateSettings({ dailySessions: 3, tempSlots: 5 })
})

describe('temporary slot: the load past the day limit waits there, held on the next day', () => {
  it('puts the part that does not fit in the temporary slot and holds it on the next day', async () => {
    await dropOff({ kg: 14 }) // 2 of 3
    const o = await dropOff({ kg: 14 }) // needs 2: 1 fits, 1 goes to the temporary slot
    expect(o.overflow).toBe(1)
    const [t, n] = await getSlots([today, tomorrow])
    expect(t).toMatchObject({ used: 3, left: 0, temp: 1 })
    expect(n).toMatchObject({ used: 1, left: 2, temp: 0 }) // the copy: tomorrow's slot is secured
  })

  it('an order that does not fit at all goes whole into the temporary slot', async () => {
    await dropOff({ kg: 21 }) // full
    const o = await dropOff({ kg: 10 })
    expect(o.overflow).toBe(2)
    const [t, n] = await getSlots([today, tomorrow])
    expect(t).toMatchObject({ used: 3, temp: 2 })
    expect(n).toMatchObject({ used: 2, left: 1 })
  })

  it('done with the day: washing it today lets go of the next day hold', async () => {
    await dropOff({ kg: 21 })
    const o = await dropOff({ kg: 7 })
    await changeStatus(o.id, 'in_progress')
    const [t, n] = await getSlots([today, tomorrow])
    expect(t).toMatchObject({ used: 3, temp: 1 })
    expect(n).toMatchObject({ used: 0, left: 3 })
  })

  it('not done: the next day the order counts there in full, in the room that was held', async () => {
    await dropOff({ kg: 21 })
    const o = await dropOff({ kg: 7 })
    const { orders } = getData()
    expect(overflowOf(orders.find((x) => x.id === o.id), tomorrow)).toBe(0)
    expect(slotsFor(orders, 3, tomorrow, { today: tomorrow })).toMatchObject({ used: 1 + 3, temp: 0 }) // the 21 kg order also rolls over if not washed
  })

  it('wash day choices show what goes to the temporary slot; disabled only when the next day is full too', () => {
    const days = [{ value: today, label: 'Today' }, { value: tomorrow, label: 'Tomorrow' }, { value: later, label: 'Later' }]
    const slots = [
      { date: today, used: 3, capacity: 3, left: 0, temp: 0, tempLeft: 5, nextLeft: 1 },
      { date: tomorrow, used: 2, capacity: 3, left: 1, temp: 0, tempLeft: 5, nextLeft: 0 },
      { date: later, used: 0, capacity: 3, left: 3, temp: 0, tempLeft: 5, nextLeft: 3 },
    ]
    const [a, b, c] = dayOptions(days, slots, 2)
    expect(a).toMatchObject({ disabled: true }) // 0 left, tomorrow can hold only 1 of 2
    expect(b).toMatchObject({ label: 'Tomorrow · 1 slot left', disabled: true })
    expect(c).toMatchObject({ label: 'Later · 3 slots left', disabled: false })
    expect(overflowFor(slots[0], 1)).toBe(1)
    expect(dayOptions(days, slots, 1)[0]).toMatchObject({ label: 'Today · Full · 1 to temporary slot', disabled: false })
  })

  it('the temporary slot has its own limit; when it is full the order goes to another day', async () => {
    await updateSettings({ dailySessions: 3, tempSlots: 2 })
    await dropOff({ kg: 21 }) // today full
    const o = await dropOff({ kg: 10 }) // 2 sessions: temporary slot now 2/2
    expect(o.overflow).toBe(2)
    expect((await getSlots([today]))[0]).toMatchObject({ temp: 2, tempCapacity: 2, tempLeft: 0 })
    await expect(dropOff({ kg: 7 })).rejects.toThrow(/so is its temporary slot/)
    const next = await dropOff({ kg: 7, washDate: tomorrow }) // booked the next day instead
    expect(next.overflow).toBeUndefined()
  })

  it('0 temporary slots: a full day takes nothing more', async () => {
    await updateSettings({ dailySessions: 3, tempSlots: 0 })
    await dropOff({ kg: 21 })
    await expect(dropOff({ kg: 7 })).rejects.toThrow(/full/)
  })
})
