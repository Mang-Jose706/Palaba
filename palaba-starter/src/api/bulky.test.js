import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { createOrder, editOrder, getSlots, weighOrder } from './orders.js'
import { updateSettings } from './settings.js'
import { bulkyFromSettings, computePrice, orderTotal, SERVICES } from '../utils/pricing.js'
import { sessionsNeeded } from '../utils/capacity.js'
import { isWeighed } from '../utils/orderRules.js'
import { serviceSummary } from '../components/OrderRow.jsx'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const customer = { name: 'Bulky Test', mobile: '09175550111' }
const dropOff = (extra) => createOrder({ type: 'drop_off', customer, service: 'wash_dry_fold', paymentOption: 'pay_at_pickup', ...extra })

describe('Fold only service', () => {
  it('is a third service priced per session like the others', async () => {
    expect(SERVICES.fold.label).toBe('Fold only')
    const o = await createOrder({ type: 'drop_off', customer, service: 'fold', kg: 6, paymentOption: 'pay_at_pickup' })
    expect(o.rates.sessionPrice).toBe(50)
    expect(orderTotal(o)).toBe(50)
  })
})

describe('bulky items (comforters…) priced per piece', () => {
  it('adds each piece at its price on top of the clothes', () => {
    const bulky = bulkyFromSettings({ comforter: 2, blanket: 1 }, sampleData.settings)
    const p = computePrice({ kg: 5, sessionPrice: 175, bulky })
    expect(p.bulkyTotal).toBe(2 * 150 + 100)
    expect(p.total).toBe(175 + 400)
  })

  it('a drop-off can be bulky items only (0 kg of clothes)', async () => {
    await expect(dropOff({ kg: 0 })).rejects.toThrow(/add a bulky item/)
    const o = await dropOff({ kg: 0, bulky: { comforter: 2 } })
    expect(o.kg).toBe(0)
    expect(isWeighed(o)).toBe(true)
    expect(orderTotal(o)).toBe(300)
    expect(o.bulky).toEqual([{ id: 'comforter', label: 'Comforter', qty: 2, price: 150 }])
    expect(serviceSummary(o)).toBe('Wash, dry & fold · 2 comforter')
  })

  it('each piece takes its own washing slot', async () => {
    expect(sessionsNeeded({ kg: 5, bulky: [{ qty: 2 }] })).toBe(3)
    expect(sessionsNeeded({ kg: 0, bulky: [{ qty: 1 }] })).toBe(1)
    const today = new Date().toISOString().slice(0, 10)
    const before = (await getSlots([today]))[0].used
    await dropOff({ kg: 5, bulky: { comforter: 2 } })
    expect((await getSlots([today]))[0].used).toBe(before + 3)
  })

  it('keeps the price it was created with when Settings change', async () => {
    const o = await dropOff({ kg: 0, bulky: { comforter: 1 } })
    await updateSettings({ bulkyItems: [{ id: 'comforter', label: 'Comforter', price: 999 }] })
    expect(orderTotal(getData().orders.find((x) => x.id === o.id))).toBe(150)
  })

  it('a home pickup of comforters only can be weighed at 0 kg', async () => {
    const o = await createOrder({
      type: 'home_pickup',
      customer: { ...customer, address: 'X' },
      service: 'wash_dry',
      paymentOption: 'after_weighing',
      pickup: { date: new Date().toISOString().slice(0, 10), address: '1 Test St.' },
      riderId: 'r-01',
      bulky: { comforter: 1 },
    })
    expect(orderTotal(o)).toBeNull() // not weighed yet
    await expect(weighOrder(o.id, '')).rejects.toThrow(/weight/)
    const weighed = await weighOrder(o.id, 0)
    expect(weighed.kg).toBe(0)
    expect(orderTotal(weighed)).toBe(150 + o.rates.pickupFee) // shop pickup: no delivery fee
  })

  it('staff can correct the bulky items on an unpaid order', async () => {
    const o = await dropOff({ kg: 4, bulky: { comforter: 1 } })
    const edited = await editOrder(o.id, { bulky: { comforter: 0, blanket: 2 } })
    expect(edited.bulky).toEqual([{ id: 'blanket', label: 'Blanket', qty: 2, price: 100 }])
    await expect(editOrder(o.id, { kg: 0, bulky: {} })).rejects.toThrow(/weight|bulky/)
  })

  it('Settings check bulky item names and prices', async () => {
    await expect(updateSettings({ bulkyItems: [{ label: '', price: 100 }] })).rejects.toThrow(/name/)
    await expect(updateSettings({ bulkyItems: [{ label: 'Rug', price: 0 }] })).rejects.toThrow(/price for Rug/)
    const s = await updateSettings({ bulkyItems: [{ label: 'Comforter (king)', price: 200 }] })
    expect(s.bulkyItems).toEqual([{ id: 'comforter_king', label: 'Comforter (king)', price: 200 }])
  })
})
