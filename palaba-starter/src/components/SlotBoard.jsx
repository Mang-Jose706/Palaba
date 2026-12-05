import { useMemo } from 'react'
import Card from './Card.jsx'
import useApiData from './useApiData.js'
import { cx } from './cx.js'
import { getSlots } from '../api/index.js'
import { slotsLabel } from '../utils/capacity.js'
import { formatShortDate, fromDateKey, upcomingDays } from '../utils/format.js'

/** Washing slots used over the next 7 days. Hidden when there is no daily limit. */
export default function SlotBoard() {
  const days = useMemo(() => upcomingDays(7), [])
  const slots = useApiData(() => getSlots(days.map((d) => d.value)), [])
  if (!slots.data?.[0]?.capacity) return null
  return (
    <Card as="section" aria-label="Washing slots" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-navy">Washing slots</h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {slots.data.map((s, i) => (
          <li key={s.date} className={cx('rounded-control border border-line px-3 py-2', s.left === 0 && 'bg-danger-bg')}>
            <p className="text-[13px] text-muted">{i === 0 ? 'Today' : formatShortDate(fromDateKey(s.date))}</p>
            <p className="font-semibold text-navy">
              {s.used} / {s.capacity}
            </p>
            <p className={cx('text-xs', s.left === 0 ? 'text-danger-fg' : 'text-muted')}>{slotsLabel(s)}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}
