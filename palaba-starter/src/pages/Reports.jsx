import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import Badge from '../components/Badge.jsx'
import Button from '../components/Button.jsx'
import Notice from '../components/Notice.jsx'
import Select from '../components/Select.jsx'
import Tabs from '../components/Tabs.jsx'
import TextButton from '../components/TextButton.jsx'
import ProfitChart from '../components/ProfitChart.jsx'
import ExpenseDialog from '../dialogs/ExpenseDialog.jsx'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import Card, { StatCard } from '../components/Card.jsx'
import CollectionsChart from '../components/CollectionsChart.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Table, { Td, Th } from '../components/Table.jsx'
import { cx, pageShell } from '../components/cx.js'
import useApiData from '../components/useApiData.js'
import { deleteExpense, getProfitReport, getReport, listExpenses } from '../api/index.js'
import { formatPeso } from '../utils/pricing.js'
import { formatShortDate } from '../utils/format.js'

// Owner only (route guarded in App.jsx). No SMS costs anywhere (rule 5).
export default function Reports() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'daily' ? 'daily' : 'profit'
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  return (
    <main className={pageShell}>
      <PageHeader title="Reports" subtitle={`${today}`} />
      <Tabs
        label="Reports"
        variant="segment"
        className="mt-6 md:max-w-md"
        value={tab}
        onChange={(id) => setParams(id === 'daily' ? { tab: 'daily' } : {}, { replace: true })}
        tabs={[
          { id: 'profit', label: 'Income & profit' },
          { id: 'daily', label: 'Daily & cash' },
        ]}
      />
      {tab === 'profit' ? <ProfitReport /> : <DailyReport />}
    </main>
  )
}

const change = (pct) => (pct == null ? '' : `${pct > 0 ? '+' : ''}${pct}% vs last month`)

/** Is the shop making money? Income, expenses and profit by month, so the owner can see profit rise or fall. */
function ProfitReport() {
  const [month, setMonth] = useState('') // '' = this month
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState('')
  const confirm = useConfirm()
  const report = useApiData(() => getProfitReport({ month }), [month])
  const expenses = useApiData(() => listExpenses({ month: report.data?.month ?? month }), [report.data?.month, month])
  const r = report.data
  if (!r) return <p className="mt-8 text-sm text-muted">Loading…</p>

  const loss = r.profit < 0
  const sel = r.months.findIndex((m) => m.key === r.month)
  const chartMonths = r.months.slice(Math.max(0, sel - 5), sel + 1)
  const abs = (n) => formatPeso(Math.abs(n))

  let verdict
  if (r.income === 0 && r.expenses === 0) {
    verdict = { tone: 'neutral', text: `Nothing recorded for ${r.label} yet. Income appears when customers pay; add what the shop spends under Expenses.` }
  } else if (r.trend === null) {
    verdict = { tone: loss ? 'danger' : 'info', text: `${r.label}: ${loss ? `a loss of ${abs(r.profit)}` : `a profit of ${abs(r.profit)}`}. There is no earlier month to compare with yet.` }
  } else if (r.trend === 'same') {
    verdict = { tone: 'neutral', text: `Profit is the same as ${r.previous.label}.` }
  } else {
    const up = r.trend === 'up'
    verdict = {
      tone: up ? 'success' : 'danger',
      text: `${up ? 'Profit went up' : 'Profit went down'} by ${abs(r.profitDifference)}${r.profitChange != null ? ` (${r.profitChange > 0 ? '+' : ''}${r.profitChange}%)` : ''} compared with ${r.previous.label}. ${
        loss ? `The shop lost ${abs(r.profit)} this month.` : `The shop kept ${abs(r.profit)} this month.`
      }`,
    }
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
    <>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <Select
          label="Month"
          value={r.month}
          onChange={(e) => setMonth(e.target.value)}
          options={[...r.months].reverse().map((m) => ({ value: m.key, label: m.label }))}
          className="w-full sm:w-56"
        />
        <Button icon={Plus} onClick={() => setAdding(true)}>Add expense</Button>
      </div>

      <Notice tone={verdict.tone} role="status" className="mt-4">{verdict.text}</Notice>
      {notice && <Notice tone="success" role="status" className="mt-3">{notice}</Notice>}

      <section aria-label="Income, expenses and profit" className="mt-4 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <StatCard label="Income" value={formatPeso(r.income)} caption={[`${r.payments} ${r.payments === 1 ? 'payment' : 'payments'}`, change(r.incomeChange)].filter(Boolean).join(' · ')} />
        <StatCard label="Expenses" value={formatPeso(r.expenses)} caption={change(r.expensesChange) || 'Recorded spending'} />
        <StatCard
          label={loss ? 'Loss' : 'Profit'}
          value={<span className={loss ? 'text-danger-fg' : r.profit > 0 ? 'text-success-fg' : undefined}>{abs(r.profit)}</span>}
          caption={`Income − expenses${r.trend === 'up' ? ' · ▲ up' : r.trend === 'down' ? ' · ▼ down' : ''}`}
        />
        <StatCard label="Profit margin" value={r.margin == null ? '—' : `${r.margin}%`} caption="Share of income you keep" />
      </section>

      <Card as="section" className="mt-4 flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-navy">Income and expenses by month</h2>
        <ProfitChart months={chartMonths} selected={r.month} />
      </Card>

      <h2 className="mt-8 text-lg font-semibold text-navy">Month by month</h2>
      <Table caption="Income, expenses and profit per month" className="mt-3">
        <thead>
          <tr>
            <Th>Month</Th>
            <Th align="right">Income</Th>
            <Th align="right">Expenses</Th>
            <Th align="right">Profit or loss</Th>
            <Th align="right">Change from last month</Th>
          </tr>
        </thead>
        <tbody>
          {[...r.months].reverse().map((m) => (
            <tr key={m.key} className={m.key === r.month ? 'bg-active-fill/40' : undefined}>
              <Td className="font-medium text-navy">{m.label}</Td>
              <Td align="right">{formatPeso(m.income)}</Td>
              <Td align="right">{formatPeso(m.expenses)}</Td>
              <Td align="right" className={cx('font-semibold', m.profit < 0 ? 'text-danger-fg' : m.profit > 0 ? 'text-success-fg' : 'text-muted')}>
                {m.profit < 0 ? '−' : ''}{abs(m.profit)} {m.profit < 0 ? 'loss' : ''}
              </Td>
              <Td align="right" className="text-muted">
                {m.profitChange == null ? '—' : `${m.profitChange > 0 ? '▲ +' : m.profitChange < 0 ? '▼ ' : ''}${m.profitChange}%`}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold text-navy">Where {r.label} income came from</h2>
          <Table caption="Income by payment method" className="mt-3">
            <thead><tr><Th>Paid with</Th><Th align="right">Payments</Th><Th align="right">Amount</Th></tr></thead>
            <tbody>
              {r.incomeByMethod.length === 0 && <tr><Td colSpan={3} className="py-6 text-center text-muted">No payments this month.</Td></tr>}
              {r.incomeByMethod.map((x) => (
                <tr key={x.key}><Td>{x.label}</Td><Td align="right">{x.count}</Td><Td align="right" className="font-medium">{formatPeso(x.amount)}</Td></tr>
              ))}
            </tbody>
          </Table>
          <Table caption="Income by service" className="mt-3">
            <thead><tr><Th>Service</Th><Th align="right">Payments</Th><Th align="right">Amount</Th></tr></thead>
            <tbody>
              {r.incomeByService.length === 0 && <tr><Td colSpan={3} className="py-6 text-center text-muted">No payments this month.</Td></tr>}
              {r.incomeByService.map((x) => (
                <tr key={x.key}><Td>{x.label}</Td><Td align="right">{x.count}</Td><Td align="right" className="font-medium">{formatPeso(x.amount)}</Td></tr>
              ))}
            </tbody>
          </Table>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-navy">What {r.label} money went to</h2>
          <Table caption="Expenses by category" className="mt-3">
            <thead><tr><Th>Category</Th><Th align="right">Amount</Th></tr></thead>
            <tbody>
              {r.expensesByCategory.length === 0 && <tr><Td colSpan={2} className="py-6 text-center text-muted">No expenses recorded this month.</Td></tr>}
              {r.expensesByCategory.map((x) => (
                <tr key={x.key}><Td>{x.label}</Td><Td align="right" className="font-medium">{formatPeso(x.amount)}</Td></tr>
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

      <h2 className="mt-8 text-lg font-semibold text-navy">Expenses in {r.label}</h2>
      <Table caption={`Expenses in ${r.label}`} className="mt-3">
        <thead>
          <tr><Th>Date</Th><Th>For</Th><Th>Note</Th><Th align="right">Amount</Th><Th><span className="sr-only">Actions</span></Th></tr>
        </thead>
        <tbody>
          {(expenses.data ?? []).length === 0 && (
            <tr><Td colSpan={5} className="py-8 text-center text-muted">Nothing recorded. Rent, electricity, salaries and other costs go here; supplies and repairs with a cost come from Inventory.</Td></tr>
          )}
          {(expenses.data ?? []).map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap text-muted">{formatShortDate(`${e.date}T12:00`)}</Td>
              <Td className="text-navy">{e.categoryLabel}{e.source && <Badge tone="info" className="ml-2">From Inventory</Badge>}</Td>
              <Td className="text-muted">{e.note || '—'}</Td>
              <Td align="right" className="font-medium">{formatPeso(e.amount)}</Td>
              <Td>
                <TextButton onClick={() => remove(e)} aria-label={`Delete expense: ${e.categoryLabel} ${formatPeso(e.amount)}`}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </TextButton>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>

      {adding && (
        <ExpenseDialog
          onClose={() => setAdding(false)}
          onDone={(m) => {
            setAdding(false)
            setNotice(m)
          }}
        />
      )}
    </>
  )
}

/** Today's collections, money still to collect, and rider cash. */
function DailyReport() {
  const report = useApiData(() => getReport(), [])
  const r = report.data

  return (
    <>
      {!r ? (
        <p className="mt-8 text-sm text-muted">Loading…</p>
      ) : (
        <>
          <section aria-label="Summary" className="mt-6 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
            <StatCard
              label="Collected today"
              value={formatPeso(r.collectedToday)}
              caption={`From ${r.paymentsToday} ${r.paymentsToday === 1 ? 'payment' : 'payments'}`}
            />
            <StatCard
              label="Last 7 days"
              value={formatPeso(r.last7Days)}
              caption={`${formatShortDate(r.range.from)} to ${formatShortDate(r.range.to)}`}
            />
            <StatCard
              label="To collect at pickup"
              value={formatPeso(r.toCollectTotal)}
              caption={`Across ${r.toCollect.length} ${r.toCollect.length === 1 ? 'order' : 'orders'}`}
            />
            <StatCard
              label="Unclaimed orders"
              value={r.unclaimedCount}
              caption={`Past the ${r.unclaimedAfterDays}-day limit`}
            />
          </section>

          <div className="mt-4">
            <Card as="section" className="flex flex-col gap-5">
              <h2 className="text-lg font-semibold text-navy">Collections, last 7 days</h2>
              <CollectionsChart days={r.days} />
            </Card>
          </div>

          {r.riders?.length > 0 && (
            <>
              <h2 className="mt-8 text-lg font-semibold text-navy">Riders today</h2>
              <Table caption="Cash collected by riders today" className="mt-3">
                <thead>
                  <tr>
                    <Th>Rider</Th>
                    <Th align="right">Cash collected at the door</Th>
                    <Th align="right">Handed in</Th>
                    <Th align="right">Cash still with rider</Th>
                  </tr>
                </thead>
                <tbody>
                  {r.riders.map((x) => (
                    <tr key={x.riderId}>
                      <Td className="font-medium text-navy">{x.name}</Td>
                      <Td align="right">{formatPeso(x.cashCollected)}</Td>
                      <Td align="right">{formatPeso(x.handedIn)}</Td>
                      <Td align="right">{x.cashWithRider > 0 ? <Badge tone="warning">{formatPeso(x.cashWithRider)}</Badge> : '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </>
          )}

        </>
      )}
    </>
  )
}
