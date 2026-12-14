import { Minus, Plus } from 'lucide-react'
import { cx, focusRing } from './cx.js'
import { formatPeso } from '../utils/pricing.js'

/**
 * – qty + for each bulky item the shop prices per piece (comforter, blanket…).
 * @param {{ items: { id, label, price }[], value: Record<string, number>, onChange: (next) => void }} props
 */
export default function BulkyCounter({ items = [], value = {}, onChange, className }) {
  if (!items.length) return null
  const set = (id, qty) => onChange({ ...value, [id]: Math.max(0, Math.min(50, qty)) })
  const btn = cx('grid size-9 place-items-center rounded-full border border-line text-navy hover:bg-tint disabled:opacity-40 disabled:hover:bg-transparent', focusRing)
  return (
    <ul className={cx('flex flex-col divide-y divide-line rounded-control border border-line', className)}>
      {items.map((item) => {
        const qty = value[item.id] ?? 0
        return (
          <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="min-w-0">
              <span className="block text-sm font-medium text-navy">{item.label}</span>
              <span className="block text-[12px] text-muted">{formatPeso(item.price)} each · 1 slot each</span>
            </span>
            <span className="flex items-center gap-2">
              <button type="button" className={btn} disabled={qty === 0} onClick={() => set(item.id, qty - 1)} aria-label={`One less ${item.label}`}>
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <span className="w-6 text-center text-base font-semibold text-navy" aria-live="polite" aria-label={`${qty} ${item.label}`}>
                {qty}
              </span>
              <button type="button" className={btn} onClick={() => set(item.id, qty + 1)} aria-label={`One more ${item.label}`}>
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
