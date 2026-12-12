import { useMemo } from 'react'
import useApiData from './useApiData.js'
import { cx } from './cx.js'
import { getSlots } from '../api/index.js'
import { formatShortDate, fromDateKey, upcomingDays } from '../utils/format.js'

/** Washing slots used over the next 7 days, in one line. Hidden when there is no daily limit. */
export default function SlotBoard() {
  const days = useMemo(() => upcomingDays(7), [])
  const slots = useApiData(() => getSlots(days.map((d) => d.value)), [])
  if (!slots.data?.[0]?.capacity) return null
  return (
    <section aria-label="Washing slots" className="flex flex-wrap items-center gap-2">
      <h2 className="mr-1 text-sm font-semibold text-navy">
        Washing slots <span className="font-normal text-muted">(booked / daily limit)</span>
      </h2>
      {slots.data.map((s, i) => (
        <span
          key={s.date}
          title={s.left === 0 ? 'Full' : `${s.left} left`}
          className={cx(
            'rounded-full border px-3 py-1 text-[13px]',
            s.left === 0 ? 'border-danger-bg bg-danger-bg text-danger-fg' : 'border-line bg-surface text-muted',
          )}
        >
          {i === 0 ? 'Today' : formatShortDate(fromDateKey(s.date))} <strong className="font-semibold text-navy">{s.used}/{s.capacity}</strong>
          {s.left === 0 && ' · Full'}
        </span>
      ))}
    </section>
  )
}
