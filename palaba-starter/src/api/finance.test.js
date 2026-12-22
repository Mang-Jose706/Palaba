import { beforeEach, describe, expect, it } from 'vitest'
import { addExpense, deleteExpense, getProfitReport, listExpenses } from './finance.js'
import { addMachine, addSupply, adjustStock, setMachineStatus } from './inventory.js'
import { getData, resetData } from './store.js'
import { toDateKey } from '../utils/format.js'
import sampleData from '../test/sampleData.js'

const NOW = new Date(2026, 11, 20, 12) // 20 Dec 2026
const at = (y, m, d) => new Date(y, m - 1, d, 10).toISOString()
const day = (y, m, d) => toDateKey(new Date(y, m - 1, d))

// A clean shop whose only orders are the ones below.
function shopWith(payments) {
  resetData({
    ...sampleData,
    orders: payments.map(([paidAt, amount, extra = {}], i) => ({
      id: `T-${i}`, status: 'claimed', service: 'wash_dry_fold', history: [], bulky: [],
      payment: { method: 'cash', amount, paidAt, ...extra },
    })),
    expenses: [],
  })
}

beforeEach(() => resetData(sampleData))

describe('profit report', () => {
  it('income is what customers paid in the month; refunded payments do not count', async () => {
    shopWith([[at(2026, 12, 3), 500], [at(2026, 12, 18), 300, { method: 'gcash' }], [at(2026, 12, 5), 999, { refundedAt: at(2026, 12, 6) }], [at(2026, 11, 28), 200]])
    const r = await getProfitReport({ now: NOW })
    expect(r).toMatchObject({ month: '2026-12', income: 800, payments: 2 })
    expect(r.previous).toMatchObject({ label: 'Nov 2026', income: 200 })
    expect(r.incomeByMethod.map((m) => [m.label, m.amount])).toEqual([['Cash', 500], ['GCash', 300]])
    expect(r.incomeByService).toEqual([expect.objectContaining({ label: 'Wash, dry & fold', amount: 800, count: 2 })])
  })

  it('profit = income − expenses, and says whether it went up or down against last month', async () => {
    shopWith([[at(2026, 11, 10), 1000], [at(2026, 12, 10), 2000]])
    await addExpense({ category: 'rent', amount: 500, date: day(2026, 11, 1) })
    await addExpense({ category: 'utilities', amount: 800, date: day(2026, 12, 2) })
    const r = await getProfitReport({ now: NOW })
    expect(r).toMatchObject({ income: 2000, expenses: 800, profit: 1200, margin: 60, trend: 'up', profitDifference: 700, profitChange: 140 })
    expect(r.previous).toMatchObject({ income: 1000, expenses: 500, profit: 500 })
    expect(r.expensesByCategory).toEqual([{ key: 'utilities', label: 'Water & electricity', amount: 800 }])
  })

  it('shows a loss when expenses are higher than income', async () => {
    shopWith([[at(2026, 11, 10), 1000], [at(2026, 12, 10), 300]])
    await addExpense({ category: 'salaries', amount: 900, date: day(2026, 12, 1) })
    const r = await getProfitReport({ now: NOW })
    expect(r).toMatchObject({ profit: -600, trend: 'down', profitDifference: -1600 })
    expect(r.margin).toBe(-200)
  })

  it('has no trend when the month before is empty, and lists 12 months oldest first', async () => {
    shopWith([[at(2026, 12, 10), 400]])
    const r = await getProfitReport({ now: NOW })
    expect(r.trend).toBeNull()
    expect(r.months).toHaveLength(12)
    expect(r.months[0].key).toBe('2026-01')
    expect(r.months.at(-1)).toMatchObject({ key: '2026-12', profit: 400, isCurrent: true })
  })

  it('can look at an earlier month', async () => {
    shopWith([[at(2026, 10, 10), 700], [at(2026, 12, 10), 400]])
    const r = await getProfitReport({ month: '2026-10', now: NOW })
    expect(r).toMatchObject({ month: '2026-10', income: 700, label: 'Oct 2026' })
  })
})

describe('expenses', () => {
  it('are validated, listed by month (newest first) and can be deleted', async () => {
    await expect(addExpense({ category: 'nope', amount: 5 })).rejects.toThrow(/what the money/)
    await expect(addExpense({ category: 'rent', amount: 0 })).rejects.toThrow(/above 0/)
    await expect(addExpense({ category: 'rent', amount: 5, date: '2999-01-01' })).rejects.toThrow(/future/)
    const a = await addExpense({ category: 'rent', amount: 3000, date: day(2026, 12, 1), note: 'December' })
    await addExpense({ category: 'other', amount: 50, date: day(2026, 11, 30) })
    expect((await listExpenses({ month: '2026-12' })).map((e) => e.id)).toEqual([a.id])
    expect(a.categoryLabel).toBe('Rent')
    await deleteExpense(a.id)
    expect(await listExpenses({ month: '2026-12' })).toEqual([])
    await expect(deleteExpense(a.id)).rejects.toThrow(/not found/)
  })
})

describe('costs entered in Inventory become expenses', () => {
  const today = toDateKey(new Date())

  it('a restock with a cost adds a supplies expense; without a cost it adds none', async () => {
    const s = await addSupply({ name: 'Ariel', unit: 'kg', qty: 1 })
    await adjustStock(s.id, { kind: 'restock', qty: 5 })
    expect(getData().expenses ?? []).toHaveLength(0)
    await adjustStock(s.id, { kind: 'restock', qty: 10, cost: '850.50' }, { by: 'u-1' })
    expect(getData().expenses).toEqual([expect.objectContaining({ category: 'supplies', amount: 850.5, date: today, source: 'restock', note: 'Ariel: 10 kg' })])
    await adjustStock(s.id, { kind: 'used', qty: 1, cost: 99 }) // cost only means something for a restock
    expect(getData().expenses).toHaveLength(1)
    await expect(adjustStock(s.id, { kind: 'restock', qty: 1, cost: 'abc' })).rejects.toThrow(/cost/)
  })

  it('a repair cost adds a repairs expense, but reporting a problem does not', async () => {
    const m = await addMachine({ name: 'Washer 1' })
    await setMachineStatus(m.id, { status: 'needs_repair', note: 'Leaks', cost: 500 })
    expect(getData().expenses ?? []).toHaveLength(0)
    await setMachineStatus(m.id, { status: 'working', note: 'New hose', cost: '1200' })
    expect(getData().expenses).toEqual([expect.objectContaining({ category: 'repairs', amount: 1200, source: 'repair', note: 'Washer 1: New hose' })])
  })

  it('shows up in the profit report and warns about restocks left without a cost', async () => {
    const s = await addSupply({ name: 'Ariel', unit: 'kg', qty: 1 })
    await adjustStock(s.id, { kind: 'restock', qty: 5, cost: 400 })
    await adjustStock(s.id, { kind: 'restock', qty: 5 })
    const r = await getProfitReport()
    expect(r.expenses).toBe(400)
    expect(r.restocksWithoutCost).toBe(1)
  })
})
