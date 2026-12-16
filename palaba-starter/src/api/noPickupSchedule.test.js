import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { createOrder } from './orders.js'
import { isOverdue } from '../utils/orderRules.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const yesterday = () => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
const muchLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

describe('no pickup schedule: the customer collects any time once it is ready', () => {
  it('a shop-pickup drop-off has no promised time and is never overdue', async () => {
    const o = await createOrder({ type: 'drop_off', customer: { name: 'Any Time', mobile: '09170009999' }, service: 'wash_dry', kg: 4, paymentOption: 'pay_at_pickup', returnMethod: 'shop_pickup', promisedAt: yesterday() })
    expect(o.promisedAt).toBeNull()
    expect(isOverdue(o, muchLater)).toBe(false)
  })

  it('a drop-off delivered home keeps its delivery time and can be overdue', async () => {
    const o = await createOrder({
      type: 'drop_off',
      customer: { name: 'Deliver Me', mobile: '09170008888' },
      service: 'wash_dry',
      kg: 4,
      paymentOption: 'pay_at_pickup',
      returnMethod: 'home_delivery',
      riderId: 'r-01',
      deliveryTo: { address: '1 Test St.' },
      promisedAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    })
    expect(o.promisedAt).toBeTruthy()
    expect(isOverdue(o, muchLater)).toBe(true)
  })
})
