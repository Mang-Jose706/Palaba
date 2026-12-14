import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { getAttention, getDashboardSummary, recordPayment, sendOutForDelivery } from './orders.js'
import { completeDelivery, reportTripProblem } from './rider.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const group = (a, id) => a.groups.find((g) => g.id === id)

describe('Dashboard: needs attention', () => {
  it('lists unclaimed orders, failed trips and cash with riders, each linking to its order', async () => {
    await reportTripProblem('LT-1052', { riderId: 'r-01', reason: 'Customer not home', nextStep: 'try_later' })
    await sendOutForDelivery('LT-1044', { by: 'u-02' })
    await completeDelivery('LT-1044', { riderId: 'r-01', cashCollected: true })
    const a = await getAttention()
    expect(group(a, 'unclaimed').items.map((i) => i.id)).toContain('LT-1031')
    expect(group(a, 'trips').items).toEqual([expect.objectContaining({ id: 'LT-1052', detail: 'Pickup: Customer not home' })])
    expect(group(a, 'cash').items).toEqual([expect.objectContaining({ id: 'LT-1044', detail: expect.stringMatching(/₱300 with Arnel/) })])
    expect(a.count).toBe(a.groups.reduce((s, g) => s + g.items.length, 0))
  })

  it('shows overdue orders once their promised time has passed, and leaves out empty groups', async () => {
    expect(group(await getAttention(), 'overdue')).toBeUndefined()
    const later = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
    expect(group(await getAttention(later), 'overdue').items.length).toBeGreaterThan(0)
  })
})

describe('Dashboard: collected today by kind', () => {
  it('splits cash, e-wallet or bank, and online', async () => {
    const before = (await getDashboardSummary()).collectedByKind
    await recordPayment('LT-1051', { method: 'gcash', reference: '1', by: 'u-02' })
    await recordPayment('LT-1038', { method: 'cash', by: 'u-02' })
    const after = (await getDashboardSummary()).collectedByKind
    expect(after.ewallet).toBeGreaterThan(before.ewallet)
    expect(after.cash).toBeGreaterThan(before.cash)
    expect(after.online).toBe(before.online)
  })
})
