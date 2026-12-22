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
    expect(r).toMatchObject({ frame: 'month', period: '2026-12', income: 800, payments: 2 })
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
    expect(r.periods).toHaveLength(12)
    expect(r.periods[0].key).toBe('2026-01')
    expect(r.periods.at(-1)).toMatchObject({ key: '2026-12', profit: 400, isCurrent: true })
  })

  it('can look at an earlier month', async () => {
    shopWith([[at(2026, 10, 10), 700], [at(2026, 12, 10), 400]])
    const r = await getProfitReport({ period: '2026-10', now: NOW })
    expect(r).toMatchObject({ period: '2026-10', income: 700, label: 'Oct 2026' })
  })
})

describe('daily and weekly time frames', () => {
  it('daily: income and expenses of one day, compared with the day before, over the last 30 days', async () => {
    shopWith([[at(2026, 12, 19), 400], [at(2026, 12, 20), 900], [at(2026, 12, 20), 100, { method: 'maya' }]])
    await addExpense({ category: 'fuel', amount: 250, date: day(2026, 12, 20) })
    const r = await getProfitReport({ frame: 'day', now: NOW })
    expect(r).toMatchObject({ frame: 'day', period: '2026-12-20', income: 1000, expenses: 250, profit: 750, previousWord: 'yesterday', trend: 'up', profitDifference: 350 })
    expect(r.label).toMatch(/^Today, Dec 20$/)
    expect(r.periods).toHaveLength(30)
    expect(r.chart.map((p) => p.key)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])
    expect(r.chart.at(-1).chartLabel).toBe('Sun')
  })

  it('weekly: a week runs Monday to Sunday; a Sunday payment belongs to the week before the next Monday', async () => {
    shopWith([[at(2026, 12, 13), 300], [at(2026, 12, 14), 500], [at(2026, 12, 20), 200], [at(2026, 12, 21), 999]])
    await addExpense({ category: 'rent', amount: 100, date: day(2026, 12, 16) })
    const r = await getProfitReport({ frame: 'week', now: NOW })
    expect(r).toMatchObject({ frame: 'week', period: '2026-12-14', income: 700, expenses: 100, profit: 600, previousWord: 'last week' })
    expect(r.label).toBe('Dec 14 – 20')
    expect(r.previous).toMatchObject({ key: '2026-12-07', income: 300 })
    expect(r.periods).toHaveLength(12)
    expect(r.chart).toHaveLength(6)
    const earlier = await getProfitReport({ frame: 'week', period: '2026-12-07', now: NOW }) // any Monday works
    expect(earlier).toMatchObject({ period: '2026-12-07', income: 300 })
    expect(earlier.chart.at(-1).key).toBe('2026-12-07')
    expect((await listExpenses({ frame: 'week', now: NOW })).map((e) => e.amount)).toEqual([100])
  })

  it('a date in the middle of a week selects that week, and a bad period falls back to the current one', async () => {
    shopWith([])
    expect((await getProfitReport({ frame: 'week', period: '2026-12-17', now: NOW })).period).toBe('2026-12-14')
    expect((await getProfitReport({ frame: 'day', period: 'nonsense', now: NOW })).period).toBe('2026-12-20')
    expect((await getProfitReport({ frame: 'bogus', now: NOW })).frame).toBe('month')
  })
})

describe('yearly time frame', () => {
  it('adds up a whole year, compares it with the year before, and lists 5 years', async () => {
    shopWith([[at(2025, 3, 1), 1000], [at(2026, 1, 5), 800], [at(2026, 12, 19), 700]])
    await addExpense({ category: 'rent', amount: 600, date: day(2026, 6, 1) })
    await addExpense({ category: 'rent', amount: 900, date: day(2025, 6, 1) })
    const r = await getProfitReport({ frame: 'year', now: NOW })
    expect(r).toMatchObject({ frame: 'year', period: '2026', label: '2026', income: 1500, expenses: 600, profit: 900, previousWord: 'last year', trend: 'up', profitDifference: 800 })
    expect(r.previous).toMatchObject({ key: '2025', income: 1000, expenses: 900, profit: 100 })
    expect(r.periods.map((p) => p.key)).toEqual(['2022', '2023', '2024', '2025', '2026'])
    expect((await getProfitReport({ frame: 'year', period: '2025', now: NOW })).income).toBe(1000)
    expect((await listExpenses({ frame: 'year', period: '2025', now: NOW })).map((e) => e.amount)).toEqual([900])
  })
})

describe('expenses', () => {
  it('are validated, listed by month (newest first) and can be deleted', async () => {
    await expect(addExpense({ category: 'nope', amount: 5 })).rejects.toThrow(/what the money/)
    await expect(addExpense({ category: 'rent', amount: 0 })).rejects.toThrow(/above 0/)
    await expect(addExpense({ category: 'rent', amount: 5, date: '2999-01-01' })).rejects.toThrow(/future/)
    const a = await addExpense({ category: 'rent', amount: 3000, date: day(2026, 12, 1), note: 'December' })
    await addExpense({ category: 'other', amount: 50, date: day(2026, 11, 30) })
    expect((await listExpenses({ period: '2026-12', now: NOW })).map((e) => e.id)).toEqual([a.id])
    expect(a.categoryLabel).toBe('Rent')
    await deleteExpense(a.id)
    expect(await listExpenses({ period: '2026-12', now: NOW })).toEqual([])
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
