import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { dismissAttention, getAttention } from './orders.js'

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

const group = (a, id) => a.groups.find((g) => g.id === id)
const later = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)

describe('Needs attention: dismiss an item that no longer matters', () => {
  it('hides the dismissed item, and the count goes down', async () => {
    const before = await getAttention(later)
    const g = group(before, 'overdue')
    const first = g.items[0]
    await dismissAttention(first.id, 'overdue', first.mark)
    const after = await getAttention(later)
    expect(group(after, 'overdue')?.items.some((i) => i.id === first.id) ?? false).toBe(false)
    expect(after.count).toBe(before.count - 1)
  })

  it('comes back when the same order has a new issue of that kind', async () => {
    const g = group(await getAttention(later), 'overdue')
    const first = g.items[0]
    await dismissAttention(first.id, 'overdue', first.mark)
    // A new delivery day is set and that one is missed too: a new issue.
    const order = getData().orders.find((o) => o.id === first.id)
    order.promisedAt = new Date(new Date(order.promisedAt).getTime() + 24 * 60 * 60 * 1000).toISOString()
    expect(group(await getAttention(later), 'overdue').items.some((i) => i.id === first.id)).toBe(true)
  })

  it('refuses an unknown kind or a missing mark', async () => {
    const id = getData().orders[0].id
    await expect(dismissAttention(id, 'nonsense', 'x')).rejects.toThrow(/Unknown/)
    await expect(dismissAttention(id, 'overdue', '')).rejects.toThrow(/Unknown/)
    await expect(dismissAttention('LT-0000', 'overdue', 'x')).rejects.toThrow()
  })
})
