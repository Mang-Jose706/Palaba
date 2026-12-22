// Income, expenses and profit (owner only).
//
//   income   = money collected from customers in the period (payments not refunded), by the day it was paid
//   expenses = what the shop spent: supplies bought, machine repairs, rent, water & electricity, salaries…
//   profit   = income − expenses (negative = a loss)
//
// Expenses are recorded by the owner (Reports → Expenses), or come by themselves from Inventory:
// a restock with a cost, and a repair with a cost.
//
//   data.expenses – { id, date: 'YYYY-MM-DD', category, amount, note, by, source, refId, createdAt }

import { getData, mutate, newId, respond } from './store.js'
import { toDateKey } from '../utils/format.js'
import { methodLabel } from '../utils/orderRules.js'
import { SERVICES } from '../utils/pricing.js'

export const EXPENSE_CATEGORIES = [
  { value: 'supplies', label: 'Supplies (detergent, softener…)' },
  { value: 'repairs', label: 'Machine repairs' },
  { value: 'rent', label: 'Rent' },
  { value: 'utilities', label: 'Water & electricity' },
  { value: 'salaries', label: 'Salaries' },
  { value: 'fuel', label: 'Rider fuel & delivery' },
  { value: 'other', label: 'Other' },
]

const categoryLabel = (v) => EXPENSE_CATEGORIES.find((c) => c.value === v)?.label ?? v
const money = (n) => Math.round(n * 100) / 100

function ensure(data) {
  data.expenses ??= []
  return data
}

/** Used inside another change (restock, repair): adds the expense in the same save. */
export function recordExpense(data, { category, amount, note = '', date = toDateKey(new Date()), by = null, source = null, refId = null }) {
  ensure(data)
  const e = {
    id: newId('ex'),
    date,
    category,
    amount: money(Number(amount)),
    note: String(note ?? '').trim().slice(0, 200),
    by,
    source,
    refId,
    createdAt: new Date().toISOString(),
  }
  data.expenses.push(e)
  return e
}

/** A cost typed in a dialog: empty = none; otherwise a number above 0. */
export function cleanCost(value) {
  if (value === '' || value == null) return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) throw new Error('Enter the cost as a number, 0 or more.')
  return n === 0 ? null : money(n)
}

/** @param {{ date?: string, category: string, amount: number|string, note?: string }} input */
export async function addExpense({ date, category, amount, note = '' }, { by = null } = {}) {
  const expense = mutate((data) => {
    if (!EXPENSE_CATEGORIES.some((c) => c.value === category)) throw new Error('Choose what the money was spent on.')
    const n = Number(amount)
    if (amount === '' || !Number.isFinite(n) || n <= 0) throw new Error('Enter an amount above 0.')
    const day = date || toDateKey(new Date())
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(new Date(`${day}T00:00`).getTime())) throw new Error('Choose the date it was spent.')
    if (day > toDateKey(new Date())) throw new Error('The date can’t be in the future.')
    return recordExpense(data, { category, amount: n, note, date: day, by })
  })
  return respond(withLabel(expense, getData()))
}

export async function deleteExpense(id) {
  mutate((data) => {
    ensure(data)
    if (!data.expenses.some((e) => e.id === id)) throw new Error('Expense not found')
    data.expenses = data.expenses.filter((e) => e.id !== id)
  })
  return respond(null)
}

function withLabel(e, data) {
  const by = [...(data.staff ?? []), ...(data.riders ?? [])].find((u) => u.id === e.by)
  return { ...e, categoryLabel: categoryLabel(e.category), byName: by?.name ?? null }
}

/** One month's expenses, newest first. `month` = "2026-12". */
export async function listExpenses({ month = toDateKey(new Date()).slice(0, 7) } = {}) {
  const data = ensure(getData())
  const rows = data.expenses
    .filter((e) => e.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map((e) => withLabel(e, data))
  return respond(rows)
}

// ── the profit report ────────────────────────────────────────────────

const monthKey = (date) => toDateKey(date).slice(0, 7)

function shiftMonth(key, by) {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function monthLabel(key) {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

/** Percent change from `before` to `now`; null when there is nothing to compare with. */
function percentChange(now, before) {
  if (!before) return null
  return Math.round(((now - before) / Math.abs(before)) * 1000) / 10
}

/**
 * Income, expenses and profit for each of the last 12 months, and the detail of one month.
 * @param {{ month?: string }} [opts]  "2026-12"; the current month when omitted
 */
export async function getProfitReport({ month, now = new Date() } = {}) {
  const data = ensure(getData())
  const thisMonth = monthKey(now)
  const selected = month && /^\d{4}-\d{2}$/.test(month) ? month : thisMonth
  const paid = data.orders.filter((o) => o.payment && !o.payment.refundedAt)

  const incomeIn = (key) => money(paid.filter((o) => monthKey(o.payment.paidAt) === key).reduce((s, o) => s + o.payment.amount, 0))
  const spentIn = (key) => money(data.expenses.filter((e) => e.date.startsWith(key)).reduce((s, e) => s + e.amount, 0))

  // The 12 months up to the later of "this month" and the one asked for.
  const last = selected > thisMonth ? selected : thisMonth
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = shiftMonth(last, i - 11)
    const income = incomeIn(key)
    const expenses = spentIn(key)
    return { key, label: monthLabel(key), income, expenses, profit: money(income - expenses), isCurrent: key === thisMonth }
  })
  months.forEach((m, i) => {
    const before = months[i - 1]
    m.profitChange = before ? percentChange(m.profit, before.profit) : null
  })

  const cur = months.find((m) => m.key === selected) ?? {
    key: selected, label: monthLabel(selected), income: incomeIn(selected), expenses: spentIn(selected), profit: money(incomeIn(selected) - spentIn(selected)),
  }
  const prevKey = shiftMonth(selected, -1)
  const prev = { key: prevKey, label: monthLabel(prevKey), income: incomeIn(prevKey), expenses: spentIn(prevKey) }
  prev.profit = money(prev.income - prev.expenses)

  const monthPayments = paid.filter((o) => monthKey(o.payment.paidAt) === selected)
  const group = (keyOf, labelOf) => {
    const map = new Map()
    for (const o of monthPayments) {
      const k = keyOf(o)
      const row = map.get(k) ?? { key: k, label: labelOf(k), amount: 0, count: 0 }
      row.amount = money(row.amount + o.payment.amount)
      row.count += 1
      map.set(k, row)
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount)
  }

  const spent = new Map()
  for (const e of data.expenses.filter((x) => x.date.startsWith(selected))) spent.set(e.category, money((spent.get(e.category) ?? 0) + e.amount))
  const expensesByCategory = EXPENSE_CATEGORIES.filter((c) => spent.has(c.value)).map((c) => ({ key: c.value, label: c.label, amount: spent.get(c.value) }))

  const hasHistory = prev.income > 0 || prev.expenses > 0
  return respond({
    month: selected,
    label: monthLabel(selected),
    months,
    income: cur.income,
    expenses: cur.expenses,
    profit: cur.profit,
    margin: cur.income > 0 ? Math.round((cur.profit / cur.income) * 1000) / 10 : null, // % of income kept as profit
    payments: monthPayments.length,
    previous: prev,
    // "up" / "down" / "same" against the month before; null when the month before has nothing recorded.
    trend: hasHistory ? (cur.profit > prev.profit ? 'up' : cur.profit < prev.profit ? 'down' : 'same') : null,
    profitDifference: hasHistory ? money(cur.profit - prev.profit) : null,
    profitChange: hasHistory ? percentChange(cur.profit, prev.profit) : null,
    incomeChange: percentChange(cur.income, prev.income),
    expensesChange: percentChange(cur.expenses, prev.expenses),
    incomeByMethod: group((o) => o.payment.method, methodLabel),
    incomeByService: group((o) => o.service, (k) => SERVICES[k]?.label ?? k),
    expensesByCategory,
    // Money spent on supplies that Inventory could not price: restocks recorded without a cost.
    restocksWithoutCost: (data.supplyLog ?? []).filter((l) => l.kind === 'restock' && l.at && monthKey(l.at) === selected && !data.expenses.some((e) => e.refId === l.id)).length,
  })
}
