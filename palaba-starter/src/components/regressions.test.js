// Bugs that once turned pages into a white screen.
import { describe, expect, it } from 'vitest'
import sample from '../test/sampleData.js'
import ClaimSlip from './ClaimSlip.jsx'
import { isUnclaimed, unclaimedLabel } from '../utils/orderRules.js'

describe('white-screen regressions', () => {
  it('the claim slip can be built for paid and unpaid orders (it is on Order created and Order details)', () => {
    for (const order of sample.orders) {
      expect(() => ClaimSlip({ order, settings: sample.settings, trackingUrl: 'https://x/t/1' })).not.toThrow()
    }
  })

  it('the unclaimed check works while settings are still loading (null)', () => {
    const ready = { status: 'ready', returnMethod: 'shop_pickup', readyAt: '2020-01-01T00:00:00.000Z' }
    expect(() => isUnclaimed(ready, null)).not.toThrow()
    expect(isUnclaimed(ready, null)).toBe(true)
    expect(unclaimedLabel(ready, null)).toMatch(/Unclaimed/)
  })
})
