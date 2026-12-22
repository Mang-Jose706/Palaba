import { cx } from './cx.js'
import { formatPeso } from '../utils/pricing.js'

// Two series: income (blue) and expenses (amber) side by side per period; the profit
// is written under each one (green = profit, red = loss) so it never depends on color alone.
const INCOME = '#1B5A9E'
const EXPENSES = '#E3A04A'

/** @param {{ periods: { key, label, chartLabel, income, expenses, profit }[], selected?: string }} props */
export default function ProfitChart({ periods, selected, height = 170, className }) {
  const max = Math.max(1, ...periods.flatMap((m) => [m.income, m.expenses]))
  const bar = (value) => (value ? Math.max(4, Math.round((value / max) * height)) : 0)
  return (
    <figure className={className}>
      <div className="mb-3 flex gap-4 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: INCOME }} />Income</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: EXPENSES }} />Expenses</span>
      </div>
      <div className="flex items-end gap-2 sm:gap-4" style={{ height: height + 28 }} aria-hidden="true">
        {periods.map((m) => (
          <div key={m.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
            <div className="flex w-full items-end justify-center gap-1">
              {[[m.income, INCOME], [m.expenses, EXPENSES]].map(([v, color], i) => (
                <div key={i} className="flex min-w-0 flex-1 flex-col items-center justify-end">
                  <span className="mb-1 text-[11px] whitespace-nowrap text-muted max-sm:hidden">{v ? formatPeso(v) : ''}</span>
                  <span className="w-full rounded-t-[4px]" style={{ height: bar(v), background: color }} />
                </div>
              ))}
            </div>
            <span className="h-px w-full bg-line" />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 sm:gap-4" aria-hidden="true">
        {periods.map((m) => (
          <div key={m.key} className="min-w-0 flex-1 text-center">
            <p className={cx('text-[13px]', m.key === selected ? 'font-semibold text-navy' : 'text-muted')}>{m.chartLabel}</p>
            <p className={cx('text-xs font-semibold whitespace-nowrap', m.profit < 0 ? 'text-danger-fg' : 'text-success-fg')}>
              {m.profit < 0 ? 'Loss ' : m.profit > 0 ? 'Profit ' : ''}
              {formatPeso(Math.abs(m.profit))}
            </p>
          </div>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>Income, expenses and profit per period</caption>
          <thead><tr><th>Period</th><th>Income</th><th>Expenses</th><th>Profit</th></tr></thead>
          <tbody>
            {periods.map((m) => (
              <tr key={m.key}><td>{m.label}</td><td>{formatPeso(m.income)}</td><td>{formatPeso(m.expenses)}</td><td>{formatPeso(m.profit)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}
