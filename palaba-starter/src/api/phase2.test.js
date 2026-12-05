import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createOrder, editOrder, getOrderByTrackingCode, recordPayment, setClothes, startWashing, markReady, markClaimed } from './orders.js'
import { getCustomer } from './customers.js'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { paymentTimingNote, weighingNote } from '../utils/orderRules.js'
import { cleanClothes } from '../utils/clothes.js'
import { rebookLink } from '../utils/rebook.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const base = { type: 'drop_off', customer: { name: 'Test Customer', mobile: '0917 000 1111' }, service: 'wash_dry_fold', kg: 6, paymentOption: 'pay_at_pickup' }

describe('rush laundry', () => {
  it('adds the flat rush fee from Settings to the total and the payment', async () => {
    const o = await createOrder({ ...base, rush: true, paymentOption: 'pay_now', payment: { method: 'cash' } })
    expect(o.price.rushFee).toBe(50)
    expect(o.price.total).toBe(225)
    expect(o.payment.amount).toBe(225)
  })

  it('can be added to or removed from a received, unpaid order', async () => {
    const o = await createOrder(base)
    expect(o.price.total).toBe(175)
    expect((await editOrder(o.id, { rush: true })).price.total).toBe(225)
    expect((await editOrder(o.id, { rush: false })).price.total).toBe(175)
  })
})

describe('list of clothes', () => {
  it('is cleaned, saved, shown on tracking, and never changes the price', async () => {
    const o = await createOrder({ ...base, items: [{ name: 'Shirts', qty: '3' }, { name: ' ', qty: 2 }, { name: 'Pants', qty: '' }] })
    expect(o.items).toEqual([{ name: 'Shirts', qty: 3 }])
    const changed = await setClothes(o.id, [{ name: 'Curtain', qty: 1 }, { name: 'curtain', qty: 2 }])
    expect(changed.items).toEqual([{ name: 'Curtain', qty: 3 }])
    expect(changed.price.total).toBe(175)
    expect((await getOrderByTrackingCode(o.trackingCode)).items).toEqual(changed.items)
    expect(() => cleanClothes([{ name: 'Socks', qty: 1.5 }])).toThrow(/whole number/)
  })

  it('is locked once the order is claimed', async () => {
    const o = await createOrder({ ...base, paymentOption: 'pay_now', payment: { method: 'cash' } })
    await startWashing(o.id)
    await markReady(o.id)
    await markClaimed(o.id)
    await expect(setClothes(o.id, [])).rejects.toThrow()
  })
})

describe('who weighs and when payment is collected', () => {
  it('records the staff member, and tracking says who without names', async () => {
    const staff = sampleData.staff[0]
    const o = await createOrder({ ...base, by: staff.id })
    expect(o.weighedByName).toBe(staff.name)
    const paid = await recordPayment(o.id, { method: 'cash', by: staff.id })
    expect(paid.collectedByName).toBe(staff.name)
    const t = await getOrderByTrackingCode(o.trackingCode)
    expect(t.collectedBy).toBe('shop')
    expect(JSON.stringify(t)).not.toContain(staff.name)
    expect(weighingNote(t)).toMatch(/staff at the shop/)
    expect(paymentTimingNote(t, t.collectedBy)).toBe('Collected by the shop.')
  })

  it('explains an unweighed home pickup', () => {
    const o = { type: 'home_pickup', returnMethod: 'home_delivery', kg: null, paymentOption: 'after_weighing' }
    expect(weighingNote(o)).toMatch(/rider never weighs/)
    expect(paymentTimingNote(o)).toMatch(/rider on delivery/)
  })
})

describe('rebook', () => {
  it('points a customer at their latest order', async () => {
    const o = await createOrder(base)
    const c = await getCustomer(o.customerId)
    expect(c.lastOrder).toEqual({ id: o.id, type: 'drop_off' })
    expect(rebookLink(c.lastOrder)).toBe(`/orders/new?from=${o.id}`)
  })
})
