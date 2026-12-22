// Income, expenses and profit by day, week or month (owner only).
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
import { DISCOUNT_KINDS, SERVICES, orderPrice } from '../utils/pricing.js'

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

// ── time frames ──────────────────────────────────────────────────────
// A period is named by a key: a day "2026-12-20", a week by its Monday "2026-12-14", a month "2026-12", a year "2026".

export const FRAMES = {
  day: { count: 30, chart: 7, previous: 'yesterday', unit: 'day' },
  week: { count: 12, chart: 6, previous: 'last week', unit: 'week' },
  month: { count: 12, chart: 6, previous: 'last month', unit: 'month' },
  year: { count: 5, chart: 5, previous: 'last year', unit: 'year' },
}

const parseDay = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** The period a day ("2026-12-20") falls in. */
function periodOf(frame, dayKey) {
  if (frame === 'year') return dayKey.slice(0, 4)
  if (frame === 'month') return dayKey.slice(0, 7)
  if (frame === 'week') {
    const d = parseDay(dayKey)
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // back to Monday
    return toDateKey(d)
  }
  return dayKey
}

/** The period `by` steps (days, weeks or months) before or after `key`. */
function shiftPeriod(frame, key, by) {
  if (frame === 'year') return String(Number(key) + by)
  if (frame === 'month') {
    const [y, m] = key.split('-').map(Number)
    const d = new Date(y, m - 1 + by, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  const d = parseDay(key)
  d.setDate(d.getDate() + by * (frame === 'week' ? 7 : 1))
  return toDateKey(d)
}

const short = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

function periodLabel(frame, key, todayKey) {
  if (frame === 'year') return key
  if (frame === 'month') {
    const [y, m] = key.split('-').map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
  }
  if (frame === 'day') return key === todayKey ? `Today, ${short(parseDay(key))}` : `${parseDay(key).toLocaleDateString('en-US', { weekday: 'short' })}, ${short(parseDay(key))}`
  const start = parseDay(key)
  const end = parseDay(shiftPeriod('day', key, 6))
  return `${short(start)} – ${start.getMonth() === end.getMonth() ? end.getDate() : short(end)}`
}

/** Short label under a chart bar. */
function chartLabel(frame, key) {
  if (frame === 'year') return key
  if (frame === 'month') return parseDay(`${key}-01`).toLocaleDateString('en-US', { month: 'short' })
  if (frame === 'day') return parseDay(key).toLocaleDateString('en-US', { weekday: 'short' })
  return short(parseDay(key))
}

/** Discounts on these paid orders, by kind: [{ key, label, count, amount }]. */
function discountsGiven(orders) {
  const map = new Map()
  for (const o of orders) {
    const { discount, discountAmount } = orderPrice(o)
    if (!discount || !discountAmount) continue
    const r = map.get(discount.kind) ?? { key: discount.kind, label: DISCOUNT_KINDS[discount.kind]?.label ?? discount.kind, count: 0, amount: 0 }
    r.count += 1
    r.amount = Math.round((r.amount + discountAmount) * 100) / 100
    map.set(discount.kind, r)
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount)
}

/** Percent change from `before` to `now`; null when there is nothing to compare with. */
function percentChange(now, before) {
  if (!before) return null
  return Math.round(((now - before) / Math.abs(before)) * 1000) / 10
}

const inPeriod = (frame, key, dayKey) => periodOf(frame, dayKey) === key

/** Expenses of one period, newest first. */
export async function listExpenses({ frame = 'month', period, now = new Date() } = {}) {
  const data = ensure(getData())
  const f = FRAMES[frame] ? frame : 'month'
  const key = period || periodOf(f, toDateKey(now))
  const rows = data.expenses
    .filter((e) => inPeriod(f, key, e.date))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map((e) => withLabel(e, data))
  return respond(rows)
}

/**
 * Income, expenses and profit for each recent day (30), week (12), month (12) or year (5), and the detail of one of them.
 * @param {{ frame?: 'day'|'week'|'month'|'year', period?: string }} [opts]  period: the day, the week's Monday, "2026-12" or "2026"; the current one when omitted
 */
export async function getProfitReport({ frame = 'month', period, now = new Date() } = {}) {
  const data = ensure(getData())
  const f = FRAMES[frame] ? frame : 'month'
  const { count, previous: previousWord } = FRAMES[f]
  const todayKey = toDateKey(now)
  const current = periodOf(f, todayKey)
  const valid = (k) => typeof k === 'string' && (f === 'year' ? /^\d{4}$/.test(k) : f === 'month' ? /^\d{4}-\d{2}$/.test(k) : /^\d{4}-\d{2}-\d{2}$/.test(k))
  const selected = valid(period) ? periodOf(f, f === 'year' ? `${period}-01-01` : f === 'month' ? `${period}-01` : period) : current

  // Add everything up once, by period.
  const paid = data.orders.filter((o) => o.payment && !o.payment.refundedAt)
  const income = new Map()
  for (const o of paid) {
    const k = periodOf(f, toDateKey(o.payment.paidAt))
    income.set(k, (income.get(k) ?? 0) + o.payment.amount)
  }
  const spending = new Map()
  for (const e of data.expenses) {
    const k = periodOf(f, e.date)
    spending.set(k, (spending.get(k) ?? 0) + e.amount)
  }
  const incomeIn = (k) => money(income.get(k) ?? 0)
  const spentIn = (k) => money(spending.get(k) ?? 0)
  const row = (k) => {
    const i = incomeIn(k)
    const x = spentIn(k)
    return { key: k, label: periodLabel(f, k, todayKey), chartLabel: chartLabel(f, k), income: i, expenses: x, profit: money(i - x), isCurrent: k === current }
  }

  // The recent periods, up to the later of "now" and the one asked for.
  const last = selected > current ? selected : current
  const periods = Array.from({ length: count }, (_, i) => row(shiftPeriod(f, last, i - (count - 1))))
  periods.forEach((p, i) => {
    p.profitChange = i > 0 ? percentChange(p.profit, periods[i - 1].profit) : null
  })

  const cur = periods.find((p) => p.key === selected) ?? row(selected)
  const prev = row(shiftPeriod(f, selected, -1))

  const periodPayments = paid.filter((o) => inPeriod(f, selected, toDateKey(o.payment.paidAt)))
  const group = (keyOf, labelOf) => {
    const map = new Map()
    for (const o of periodPayments) {
      const k = keyOf(o)
      const r = map.get(k) ?? { key: k, label: labelOf(k), amount: 0, count: 0 }
      r.amount = money(r.amount + o.payment.amount)
      r.count += 1
      map.set(k, r)
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount)
  }

  const spent = new Map()
  for (const e of data.expenses.filter((x) => inPeriod(f, selected, x.date))) spent.set(e.category, money((spent.get(e.category) ?? 0) + e.amount))
  const expensesByCategory = EXPENSE_CATEGORIES.filter((c) => spent.has(c.value)).map((c) => ({ key: c.value, label: c.label, amount: spent.get(c.value) }))

  const hasHistory = prev.income > 0 || prev.expenses > 0
  return respond({
    frame: f,
    period: selected,
    label: cur.label,
    previousWord,
    periods,
    chart: periods.slice(Math.max(0, periods.findIndex((p) => p.key === selected) - (FRAMES[f].chart - 1))).slice(0, FRAMES[f].chart),
    income: cur.income,
    expenses: cur.expenses,
    profit: cur.profit,
    margin: cur.income > 0 ? Math.round((cur.profit / cur.income) * 1000) / 10 : null, // % of income kept as profit
    payments: periodPayments.length,
    previous: prev,
    // "up" / "down" / "same" against the period before; null when that one has nothing recorded.
    trend: hasHistory ? (cur.profit > prev.profit ? 'up' : cur.profit < prev.profit ? 'down' : 'same') : null,
    profitDifference: hasHistory ? money(cur.profit - prev.profit) : null,
    profitChange: hasHistory ? percentChange(cur.profit, prev.profit) : null,
    incomeChange: percentChange(cur.income, prev.income),
    expensesChange: percentChange(cur.expenses, prev.expenses),
    // Discounts given on the orders paid in this period (already left out of the income above).
    discounts: discountsGiven(periodPayments),
    discountsTotal: money(periodPayments.reduce((n, o) => n + orderPrice(o).discountAmount, 0)),
    incomeByMethod: group((o) => o.payment.method, methodLabel),
    incomeByService: group((o) => o.service, (k) => SERVICES[k]?.label ?? k),
    expensesByCategory,
    // Supplies restocked without a cost: the profit looks higher than it is.
    restocksWithoutCost: (data.supplyLog ?? []).filter((l) => l.kind === 'restock' && l.at && inPeriod(f, selected, toDateKey(l.at)) && !data.expenses.some((e) => e.refId === l.id)).length,
  })
}
