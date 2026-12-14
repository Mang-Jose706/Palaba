import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import Card from './Card.jsx'
import useApiData from './useApiData.js'
import { cx, focusRing } from './cx.js'
import { getSlots } from '../api/index.js'
import { upcomingDays } from '../utils/format.js'

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * Today's washing capacity (slots booked of the daily limit) with a bar, and
 * the next 7 days as small bars. Clicking a day starts a new order on that
 * wash day; full days are red and can't be picked.
 */
export default function CapacityCard({ className }) {
  const navigate = useNavigate()
  const days = useMemo(() => upcomingDays(7), [])
  const slots = useApiData(() => getSlots(days.map((d) => d.value)), [])
  const list = slots.data
  const today = list?.[0]
  const noLimit = today && !today.capacity
  const pct = (s) => (s.capacity ? Math.min(100, Math.round((s.used / s.capacity) * 100)) : 0)

  return (
    <Card as="section" aria-label="Washing capacity" className={cx('flex flex-col gap-3', className)}>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm text-muted">Today’s capacity</span>
        {today && !noLimit && <span className="text-sm font-semibold text-navy">{pct(today)}%</span>}
      </div>
      {!today ? (
        <span className="text-[28px] leading-9 font-bold text-navy">–</span>
      ) : noLimit ? (
        <span className="text-[28px] leading-9 font-bold text-navy">No limit</span>
      ) : (
        <>
          <span className="text-[28px] leading-9 font-bold text-navy">
            {today.left} <span className="text-base font-semibold text-muted">of {today.capacity} slots left</span>
          </span>
          <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF2F7]" role="presentation">
            <div className={cx('h-full rounded-full', today.left === 0 ? 'bg-danger-fg' : 'bg-accent')} style={{ width: `${pct(today)}%` }} />
          </div>
          <ul className="mt-1 grid grid-cols-7 gap-1.5" aria-label="Next 7 days">
            {list.map((s, i) => {
              const d = new Date(`${s.date}T00:00:00`)
              const full = s.left === 0
              return (
                <li key={s.date}>
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => navigate(`/orders/new?washDate=${s.date}`)}
                    title={full ? 'Full' : `${s.left} ${s.left === 1 ? 'slot' : 'slots'} left · new order for this day`}
                    aria-label={`${i === 0 ? 'Today' : WEEKDAY[d.getDay()]} ${d.getDate()}: ${s.used} of ${s.capacity} booked${full ? ', full' : ''}`}
                    className={cx('flex w-full flex-col items-center gap-1 rounded-control py-1 hover:bg-tint disabled:cursor-not-allowed disabled:hover:bg-transparent', focusRing)}
                  >
                    <span className="flex h-9 w-3 items-end overflow-hidden rounded-full bg-[#EEF2F7]">
                      <span className={cx('w-full rounded-full', full ? 'bg-danger-fg' : 'bg-accent/70')} style={{ height: `${Math.max(pct(s), 4)}%` }} />
                    </span>
                    <span className={cx('text-[11px] leading-none', i === 0 ? 'font-semibold text-navy' : 'text-muted')}>{i === 0 ? 'Today' : WEEKDAY[d.getDay()]}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Card>
  )
}
