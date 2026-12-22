import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import Badge from '../components/Badge.jsx'
import Button from '../components/Button.jsx'
import Card, { StatCard } from '../components/Card.jsx'
import Notice from '../components/Notice.jsx'
import PageHeader from '../components/PageHeader.jsx'
import ProfitChart from '../components/ProfitChart.jsx'
import SegmentedControl from '../components/SegmentedControl.jsx'
import Select from '../components/Select.jsx'
import Table, { Td, Th } from '../components/Table.jsx'
import TextButton from '../components/TextButton.jsx'
import { cx, pageShell } from '../components/cx.js'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import useApiData from '../components/useApiData.js'
import ExpenseDialog from '../dialogs/ExpenseDialog.jsx'
import { deleteExpense, getProfitReport, listExpenses } from '../api/index.js'
import { formatPeso } from '../utils/pricing.js'
import { formatShortDate } from '../utils/format.js'

// Owner only (route guarded in App.jsx). Is the shop making money? Income, expenses and
// profit by day, week or month. No SMS costs anywhere (rule 5).

const FRAME_OPTIONS = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'year', label: 'Yearly' },
]
const FRAME_TEXT = {
  day: { select: 'Day', list: 'Day by day', listHead: 'Day', last: 'last 30 days', chart: 'last 7 days', noun: 'day' },
  week: { select: 'Week', list: 'Week by week', listHead: 'Week', last: 'last 12 weeks', chart: 'last 6 weeks', noun: 'week' },
  month: { select: 'Month', list: 'Month by month', listHead: 'Month', last: 'last 12 months', chart: 'last 6 months', noun: 'month' },
  year: { select: 'Year', list: 'Year by year', listHead: 'Year', last: 'last 5 years', chart: 'last 5 years', noun: 'year' },
}

const change = (pct, word) => (pct == null ? '' : `${pct > 0 ? '+' : ''}${pct}% vs ${word}`)

export default function Reports() {
  const [frame, setFrame] = useState('month')
  const [period, setPeriod] = useState('') // '' = the current day, week or month
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState('')
  const confirm = useConfirm()
  const report = useApiData(() => getProfitReport({ frame, period }), [frame, period])
  const r = report.data && report.data.frame === frame ? report.data : null
  const expenses = useApiData(() => listExpenses({ frame, period: r?.period ?? period }), [frame, period, r?.period])
  const t = FRAME_TEXT[frame]

  function changeFrame(next) {
    setFrame(next)
    setPeriod('')
    setNotice('')
  }

  async function remove(e) {
    const ok = await confirm({
      title: 'Delete this expense?',
      message: `${e.categoryLabel} · ${formatPeso(e.amount)}${e.note ? ` · ${e.note}` : ''}. It will no longer count against your profit.`,
      confirmLabel: 'Delete expense',
      tone: 'danger',
    })
    if (!ok) return
    await deleteExpense(e.id)
    setNotice('Expense deleted.')
  }

  return (
    <main className={pageShell}>
      <PageHeader title="Reports" subtitle="Income, expenses and profit: is the shop earning more or less?">
        <Button icon={Plus} onClick={() => setAdding(true)}>
          Add expense
        </Button>
      </PageHeader>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <SegmentedControl label="Time frame" options={FRAME_OPTIONS} value={frame} onChange={changeFrame} className="w-full sm:w-96" />
        {r && (
          <Select
            label={t.select}
            value={r.period}
            onChange={(e) => setPeriod(e.target.value)}
            options={[...r.periods].reverse().map((p) => ({ value: p.key, label: p.label }))}
            className="w-full sm:w-64"
          />
        )}
      </div>

      {!r && report.error ? (
        <Notice tone="danger" role="alert" className="mt-6">
          Couldn’t load the report: {report.error.message}
          {/no such api route/i.test(report.error.message) && ' The Palaba server is running an older version. Restart it, then reload this page.'}
          <button type="button" onClick={report.reload} className="ml-2 font-semibold underline">
            Try again
          </button>
        </Notice>
      ) : !r ? (
        <p className="mt-8 text-sm text-muted">Loading…</p>
      ) : (
        <Body r={r} frame={frame} t={t} expenses={expenses.data ?? []} notice={notice} onRemove={remove} />
      )}

      {adding && (
        <ExpenseDialog
          onClose={() => setAdding(false)}
          onDone={(m) => {
            setAdding(false)
            setNotice(m)
          }}
        />
      )}
    </main>
  )
}

function Body({ r, t, expenses, notice, onRemove }) {
  const loss = r.profit < 0
  const abs = (n) => formatPeso(Math.abs(n))
  const word = r.previousWord

  let verdict
  if (r.income === 0 && r.expenses === 0) {
    verdict = { tone: 'neutral', text: `Nothing recorded for ${r.label} yet. Income appears when customers pay; add what the shop spends with “Add expense”.` }
  } else if (r.trend === null) {
    verdict = { tone: loss ? 'danger' : 'info', text: `${r.label}: ${loss ? `a loss of ${abs(r.profit)}` : `a profit of ${abs(r.profit)}`}. Nothing was recorded ${word} to compare with.` }
  } else if (r.trend === 'same') {
    verdict = { tone: 'neutral', text: `${r.label}: profit is the same as ${word}.` }
  } else {
    const up = r.trend === 'up'
    verdict = {
      tone: up ? 'success' : 'danger',
      text: `${r.label}: profit went ${up ? 'up' : 'down'} by ${abs(r.profitDifference)}${r.profitChange != null ? ` (${r.profitChange > 0 ? '+' : ''}${r.profitChange}%)` : ''} compared with ${word}. ${
        loss ? `The shop lost ${abs(r.profit)}.` : `The shop kept ${abs(r.profit)}.`
      }`,
    }
  }

  return (
    <>
      <Notice tone={verdict.tone} role="status" className="mt-4">
        {verdict.text}
      </Notice>
      {notice && (
        <Notice tone="success" role="status" className="mt-3">
          {notice}
        </Notice>
      )}

      <section aria-label="Income, expenses and profit" className="mt-4 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <StatCard
          label="Income"
          value={formatPeso(r.income)}
          caption={[`${r.payments} ${r.payments === 1 ? 'payment' : 'payments'}`, change(r.incomeChange, word), r.discountsTotal > 0 && `${formatPeso(r.discountsTotal)} given as discounts`].filter(Boolean).join(' · ')}
        />
        <StatCard label="Expenses" value={formatPeso(r.expenses)} caption={change(r.expensesChange, word) || 'Recorded spending'} />
        <StatCard
          label={loss ? 'Loss' : 'Profit'}
          value={<span className={loss ? 'text-danger-fg' : r.profit > 0 ? 'text-success-fg' : undefined}>{abs(r.profit)}</span>}
          caption={`Income − expenses${r.trend === 'up' ? ' · ▲ up' : r.trend === 'down' ? ' · ▼ down' : ''}`}
        />
        <StatCard label="Profit margin" value={r.margin == null ? '—' : `${r.margin}%`} caption="Share of income you keep" />
      </section>

      <Card as="section" className="mt-4 flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-navy">Income and expenses, {t.chart}</h2>
        <ProfitChart periods={r.chart} selected={r.period} />
      </Card>

      <h2 className="mt-8 text-lg font-semibold text-navy">{t.list}</h2>
      <p className="text-sm text-muted">The {t.last}.</p>
      <Table caption={`Income, expenses and profit, ${t.list.toLowerCase()}`} className="mt-3">
        <thead>
          <tr>
            <Th>{t.listHead}</Th>
            <Th align="right">Income</Th>
            <Th align="right">Expenses</Th>
            <Th align="right">Profit or loss</Th>
            <Th align="right">Change from the {t.noun} before</Th>
          </tr>
        </thead>
        <tbody>
          {[...r.periods].reverse().map((p) => (
            <tr key={p.key} className={p.key === r.period ? 'bg-active-fill/40' : undefined}>
              <Td className="font-medium whitespace-nowrap text-navy">{p.label}</Td>
              <Td align="right">{formatPeso(p.income)}</Td>
              <Td align="right">{formatPeso(p.expenses)}</Td>
              <Td align="right" className={cx('font-semibold whitespace-nowrap', p.profit < 0 ? 'text-danger-fg' : p.profit > 0 ? 'text-success-fg' : 'text-muted')}>
                {p.profit < 0 ? '−' : ''}
                {abs(p.profit)} {p.profit < 0 ? 'loss' : ''}
              </Td>
              <Td align="right" className="text-muted">
                {p.profitChange == null ? '—' : `${p.profitChange > 0 ? '▲ +' : p.profitChange < 0 ? '▼ ' : ''}${p.profitChange}%`}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold text-navy">Where the income came from</h2>
          <p className="text-sm text-muted">{r.label}</p>
          <Table caption="Income by payment method" className="mt-3">
            <thead>
              <tr>
                <Th>Paid with</Th>
                <Th align="right">Payments</Th>
                <Th align="right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {r.incomeByMethod.length === 0 && (
                <tr>
                  <Td colSpan={3} className="py-6 text-center text-muted">No payments in this {t.noun}.</Td>
                </tr>
              )}
              {r.incomeByMethod.map((x) => (
                <tr key={x.key}>
                  <Td>{x.label}</Td>
                  <Td align="right">{x.count}</Td>
                  <Td align="right" className="font-medium">{formatPeso(x.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {r.discounts.length > 0 && (
            <Table caption="Discounts given" className="mt-3">
              <thead>
                <tr>
                  <Th>Discount given</Th>
                  <Th align="right">Orders</Th>
                  <Th align="right">Amount</Th>
                </tr>
              </thead>
              <tbody>
                {r.discounts.map((x) => (
                  <tr key={x.key}>
                    <Td>{x.label}</Td>
                    <Td align="right">{x.count}</Td>
                    <Td align="right" className="font-medium">{formatPeso(x.amount)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <Table caption="Income by service" className="mt-3">
            <thead>
              <tr>
                <Th>Service</Th>
                <Th align="right">Payments</Th>
                <Th align="right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {r.incomeByService.length === 0 && (
                <tr>
                  <Td colSpan={3} className="py-6 text-center text-muted">No payments in this {t.noun}.</Td>
                </tr>
              )}
              {r.incomeByService.map((x) => (
                <tr key={x.key}>
                  <Td>{x.label}</Td>
                  <Td align="right">{x.count}</Td>
                  <Td align="right" className="font-medium">{formatPeso(x.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-navy">What the money went to</h2>
          <p className="text-sm text-muted">{r.label}</p>
          <Table caption="Expenses by category" className="mt-3">
            <thead>
              <tr>
                <Th>Category</Th>
                <Th align="right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {r.expensesByCategory.length === 0 && (
                <tr>
                  <Td colSpan={2} className="py-6 text-center text-muted">No expenses recorded in this {t.noun}.</Td>
                </tr>
              )}
              {r.expensesByCategory.map((x) => (
                <tr key={x.key}>
                  <Td>{x.label}</Td>
                  <Td align="right" className="font-medium">{formatPeso(x.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {r.restocksWithoutCost > 0 && (
            <Notice tone="warning" className="mt-3">
              {r.restocksWithoutCost} supply {r.restocksWithoutCost === 1 ? 'restock was' : 'restocks were'} added without a cost, so the profit looks higher than it is. Add the cost as an expense.
            </Notice>
          )}
        </section>
      </div>

      <h2 className="mt-8 text-lg font-semibold text-navy">Expenses</h2>
      <p className="text-sm text-muted">{r.label}</p>
      <Table caption={`Expenses, ${r.label}`} className="mt-3">
        <thead>
          <tr>
            <Th>Date</Th>
            <Th>For</Th>
            <Th>Note</Th>
            <Th align="right">Amount</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {expenses.length === 0 && (
            <tr>
              <Td colSpan={5} className="py-8 text-center text-muted">
                Nothing recorded. Rent, electricity, salaries and other costs go here; supplies and repairs with a cost come from Inventory.
              </Td>
            </tr>
          )}
          {expenses.map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap text-muted">{formatShortDate(`${e.date}T12:00`)}</Td>
              <Td className="text-navy">
                {e.categoryLabel}
                {e.source && <Badge tone="info" className="ml-2">From Inventory</Badge>}
              </Td>
              <Td className="text-muted">{e.note || '—'}</Td>
              <Td align="right" className="font-medium">{formatPeso(e.amount)}</Td>
              <Td>
                <TextButton onClick={() => onRemove(e)} aria-label={`Delete expense: ${e.categoryLabel} ${formatPeso(e.amount)}`}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </TextButton>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}
