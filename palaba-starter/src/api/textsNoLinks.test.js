import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { previewOrderText, SYSTEM_TEXTS } from './sms.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

// Philippine networks silently drop person-to-person texts with links, so no customer text may contain one.
describe('customer texts carry no links', () => {
  it('for every text kind and every sample order', () => {
    const link = /https?:\/\/|www\.|\/t\/|\.[a-z]{2,}\/|trycloudflare/i
    for (const order of sampleData.orders) {
      for (const kind of [...SYSTEM_TEXTS, 'order_received', 'washing_started']) {
        const text = previewOrderText(kind, { ...order, pickup: order.pickup ?? { date: '2026-12-15' } })
        expect(text, `${kind} for ${order.id}`).not.toMatch(link)
      }
    }
  })

  it('still says what the customer needs: order number and amount due', () => {
    const order = sampleData.orders.find((o) => o.kg && !o.payment)
    const text = previewOrderText('amount_after_weighing', order)
    expect(text).toContain(order.id)
    expect(text).toMatch(/Amount due: PHP \d/)
  })

  it('uses only plain SMS characters, so each text fits in as few SMS as possible', () => {
    for (const order of sampleData.orders) {
      for (const kind of SYSTEM_TEXTS) {
        const text = previewOrderText(kind, { ...order, pickup: order.pickup ?? { date: '2026-12-15' } })
        expect(text, `${kind} for ${order.id}`).not.toMatch(/[^ -~]/)
      }
    }
  })
})
