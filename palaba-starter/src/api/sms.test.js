import { beforeEach, describe, expect, it } from 'vitest'
import { previewOrderText, textKindFor, textToSend } from './sms.js'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'

beforeEach(() => resetData(sampleData))

const shop = { type: 'drop_off', returnMethod: 'shop_pickup', paymentOption: 'pay_at_pickup' }
const homeWeighed = { id: 'LT-9', returnMethod: 'home_delivery', kg: 9, service: 'wash_dry', rates: { sessionPrice: 140 }, trackingCode: 'abc' }
const home = { type: 'home_pickup', returnMethod: 'home_delivery', paymentOption: 'after_weighing' }

describe('rule 5: texts only when the customer must act', () => {
  it('sends Ready for pickup, Pickup scheduled, Out for delivery and Amount after weighing', () => {
    expect(textToSend(shop, 'ready')).toBe('ready_for_pickup')
    expect(textToSend(home, 'created')).toBe('pickup_scheduled')
    expect(textToSend(home, 'out_for_delivery')).toBe('out_for_delivery')
    expect(textToSend(home, 'weighed_by_staff')).toBe('amount_after_weighing')
  })

  it('"Order received" and "Washing started" exist but are OFF by default', () => {
    expect(textKindFor(shop, 'created')).toBe('order_received')
    expect(textKindFor(shop, 'in_progress')).toBe('washing_started')
    expect(textToSend(shop, 'created')).toBeNull()
    expect(textToSend(shop, 'in_progress')).toBeNull()
  })

  it('no text for cancel, claimed, delivered, or Ready on a home delivery', () => {
    for (const ev of ['cancelled', 'claimed', 'delivered']) expect(textKindFor(shop, ev)).toBeNull()
    expect(textKindFor(home, 'ready')).toBeNull()
  })

  it('the system always sends the four texts and never the two optional ones', () => {
    expect(textToSend(shop, 'ready')).toBe('ready_for_pickup')
    expect(textToSend(shop, 'created')).toBeNull()
    expect(textToSend(shop, 'in_progress')).toBeNull()
  })
})

describe('amount text carries the shop e-wallet details', () => {
  it('lists GCash/Maya details and cash on delivery for home delivery', () => {
    const text = previewOrderText('amount_after_weighing', homeWeighed)
    expect(text).toContain('Pay via GCash 0917 555 0123, Maya 0917 555 0123')
    expect(text).toContain('pay the rider cash on delivery')
  })
})
