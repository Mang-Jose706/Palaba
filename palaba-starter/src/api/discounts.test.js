import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computePrice, discountChoices, discountPercentFor, loyaltyReached, orderPrice } from '../utils/pricing.js'
import { createOrder, editOrder, getOrder, getOrderByTrackingCode, recordPayment } from './orders.js'
import { getSettings, updateSettings } from './settings.js'
import { findCustomerByMobile } from './customers.js'
import { getProfitReport } from './finance.js'
import { mutate, resetData } from './store.js'
import sampleData from '../test/sampleData.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const base = { type: 'drop_off', customer: { name: 'Test Customer', mobile: '0917 000 1111' }, service: 'wash_dry_fold', kg: 6, paymentOption: 'pay_at_pickup' } // ₱175

describe('discount in the price', () => {
  const input = { kg: 10, sessionPrice: 175, pickup: true, pickupFee: 50, rush: true, rushFee: 50 } // laundry 250

  it('takes the percent off the laundry and bulky items, never off the fees', () => {
    const p = computePrice({ ...input, bulky: [{ id: 'c', label: 'Comforter', qty: 1, price: 150 }], discount: { kind: 'student', percent: 10 } })
    expect(p.discountAmount).toBe(40) // 10% of 250 + 150
    expect(p.total).toBe(250 + 150 + 50 + 50 - 40)
    expect(p.discount).toEqual({ kind: 'student', percent: 10 })
  })

  it('no discount, 0% or an unweighed order changes nothing', () => {
    expect(computePrice(input).total).toBe(350)
    expect(computePrice({ ...input, discount: { kind: 'senior', percent: 0 } }).discountAmount).toBe(0)
    const unweighed = computePrice({ kg: null, sessionPrice: 175, discount: { kind: 'senior', percent: 20 } })
    expect(unweighed.total).toBeNull()
    expect(unweighed.discountAmount).toBe(0)
  })

  it('orders keep the percent they were made with', () => {
    expect(orderPrice({ kg: 7, rates: { sessionPrice: 175 }, discount: { kind: 'senior', percent: 20 } }).total).toBe(140)
  })
})

describe('what the owner can set', () => {
  it('starts with student 10%, senior 20%, PWD 20% and loyalty off', async () => {
    const s = await getSettings()
    expect(discountPercentFor('student', s)).toBe(10)
    expect(discountPercentFor('senior', s)).toBe(20)
    expect(discountPercentFor('pwd', s)).toBe(20)
    expect(discountPercentFor('loyalty', s)).toBe(0)
    expect(discountChoices(s).map((c) => c.kind)).toEqual(['student', 'senior', 'pwd']) // loyalty off
  })

  it('saves new percents, refuses wrong ones, and 0 turns a discount off', async () => {
    await updateSettings({ discounts: { student: 15, pwd: 0, loyaltyPercent: 5, loyaltyAfterOrders: 3 } })
    const s = await getSettings()
    expect(s.discounts).toEqual({ student: 15, senior: 20, pwd: 0, loyaltyPercent: 5, loyaltyAfterOrders: 3 })
    expect(discountChoices(s, { loyalty: true }).map((c) => c.kind)).toEqual(['student', 'senior', 'loyalty'])
    expect(discountChoices(s, { loyalty: false }).map((c) => c.kind)).toEqual(['student', 'senior'])
    await expect(updateSettings({ discounts: { student: 101 } })).rejects.toThrow(/0% and 100%/)
    await expect(updateSettings({ discounts: { senior: -1 } })).rejects.toThrow(/0% and 100%/)
    await expect(updateSettings({ discounts: { loyaltyAfterOrders: 0 } })).rejects.toThrow(/1 or more/)
  })
})

describe('discount on an order', () => {
  it('student: needs the ID number, lowers the total and the payment, and is shown on the order', async () => {
    await expect(createOrder({ ...base, discount: { kind: 'student' } })).rejects.toThrow(/ID number/)
    const o = await createOrder({ ...base, discount: { kind: 'student', idNumber: ' 2024-0188 ' } })
    expect(o.discount).toEqual({ kind: 'student', percent: 10, idNumber: '2024-0188' })
    expect(o.price).toMatchObject({ laundry: 175, discountAmount: 18, total: 157 })
    const paid = await recordPayment(o.id, { method: 'cash' })
    expect(paid.payment.amount).toBe(157)
  })

  it('pay now charges the discounted amount', async () => {
    const o = await createOrder({ ...base, paymentOption: 'pay_now', payment: { method: 'cash' }, discount: { kind: 'senior', idNumber: 'SC-1' } })
    expect(o.payment.amount).toBe(140)
  })

  it('refuses an unknown discount or one the owner turned off', async () => {
    await expect(createOrder({ ...base, discount: { kind: 'vip', idNumber: '1' } })).rejects.toThrow(/Choose a discount/)
    await updateSettings({ discounts: { pwd: 0 } })
    await expect(createOrder({ ...base, discount: { kind: 'pwd', idNumber: '1' } })).rejects.toThrow(/turned off/)
  })

  it('later changes in Settings do not change an order already made', async () => {
    const o = await createOrder({ ...base, discount: { kind: 'senior', idNumber: 'SC-1' } })
    await updateSettings({ discounts: { senior: 5 } })
    expect((await getOrder(o.id)).price.total).toBe(140)
    expect((await editOrder(o.id, { bags: 2 })).price.total).toBe(140)
  })

  it('can be added, changed and removed while the order is unpaid; not after payment', async () => {
    const o = await createOrder(base)
    expect((await editOrder(o.id, { discount: { kind: 'pwd', idNumber: 'PWD-7' } })).price.total).toBe(140)
    expect((await editOrder(o.id, { discount: { kind: 'student', idNumber: 'S-1' } })).discount.percent).toBe(10)
    const removed = await editOrder(o.id, { discount: null })
    expect(removed.discount).toBeNull()
    expect(removed.price.total).toBe(175)
    await recordPayment(o.id, { method: 'cash' })
    await expect(editOrder(o.id, { discount: { kind: 'senior', idNumber: '1' } })).rejects.toThrow(/received, unpaid/)
  })

  it('the tracking page shows the discount but never the ID number', async () => {
    const o = await createOrder({ ...base, discount: { kind: 'pwd', idNumber: 'PWD-99' } })
    const t = await getOrderByTrackingCode(o.trackingCode)
    expect(t.discount).toEqual({ kind: 'pwd', percent: 20 })
    expect(t.price).toMatchObject({ discountAmount: 35, total: 140 })
    expect(JSON.stringify(t)).not.toContain('PWD-99')
  })
})

describe('loyalty discount', () => {
  async function loyalCustomer(finished) {
    const first = await createOrder(base)
    mutate((d) => {
      for (let i = 0; i < finished; i++) d.orders.push({ ...structuredClone(d.orders.find((x) => x.id === first.id)), id: `OLD-${i}`, status: 'claimed' })
    })
    return first.customerId
  }

  it('is earned after the owner’s number of finished orders (claimed or delivered), and is off by default', async () => {
    await loyalCustomer(3)
    expect((await findCustomerByMobile('0917 000 1111')).loyalty).toBeNull() // loyalty is off
    await updateSettings({ discounts: { loyaltyPercent: 5, loyaltyAfterOrders: 3 } })
    expect(await findCustomerByMobile('0917 000 1111')).toMatchObject({ completedOrders: 3, loyalty: { percent: 5 } })
    await updateSettings({ discounts: { loyaltyAfterOrders: 4 } })
    expect((await findCustomerByMobile('0917 000 1111')).loyalty).toBeNull()
    expect(loyaltyReached(4, await getSettings())).toBe(true)
  })

  it('only counts finished orders: open and cancelled ones do not', async () => {
    await updateSettings({ discounts: { loyaltyPercent: 5, loyaltyAfterOrders: 2 } })
    await createOrder(base) // received
    await createOrder(base)
    const c = await findCustomerByMobile('0917 000 1111')
    expect(c.orderCount).toBe(2)
    expect(c.completedOrders).toBe(0)
    expect(c.loyalty).toBeNull()
  })

  it('applies to an order of a loyal customer, and is refused for one who has not earned it', async () => {
    await updateSettings({ discounts: { loyaltyPercent: 10, loyaltyAfterOrders: 2 } })
    await expect(createOrder({ ...base, discount: { kind: 'loyalty' } })).rejects.toThrow(/not reached/)
    const customerId = await loyalCustomer(2)
    const o = await createOrder({ type: 'drop_off', customerId, service: 'wash_dry_fold', kg: 6, paymentOption: 'pay_at_pickup', discount: { kind: 'loyalty' } })
    expect(o.discount).toEqual({ kind: 'loyalty', percent: 10 })
    expect(o.price.total).toBe(157)
  })
})

describe('discounts in the profit report', () => {
  it('lists what was given, by kind, for orders paid in the period', async () => {
    const before = await getProfitReport({ frame: 'day' })
    const a = await createOrder({ ...base, discount: { kind: 'student', idNumber: '1' } })
    const b = await createOrder({ ...base, customer: { name: 'Other', mobile: '0917 000 2222' }, discount: { kind: 'senior', idNumber: '2' } })
    await recordPayment(a.id, { method: 'cash' })
    await recordPayment(b.id, { method: 'gcash' })
    const r = await getProfitReport({ frame: 'day' })
    expect(r.income - before.income).toBe(157 + 140)
    expect(r.discountsTotal - before.discountsTotal).toBe(18 + 35)
    expect(r.discounts.find((d) => d.key === 'senior').amount).toBe(35)
    expect(r.discounts.find((d) => d.key === 'student').amount).toBe(18)
  })
})
