import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, X } from 'lucide-react'
import useApiData from './useApiData.js'
import { cx, focusRing } from './cx.js'
import { useFromHere } from './backTo.js'
import { dismissAttention, getAttention } from '../api/index.js'

const DOT = { danger: 'bg-danger-fg', warning: 'bg-warning-fg' }

/**
 * Bell beside the Dashboard search: a red count of orders that need action;
 * click to open an overlay listing them by kind (overdue, pickup or delivery
 * not done, online payment issue, text not sent, unclaimed, cash with rider).
 */
export default function AttentionButton({ className }) {
  const attention = useApiData(() => getAttention(), [])
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const button = useRef(null)
  const fromHere = useFromHere()
  const [hidden, setHidden] = useState([]) // dismissed here, until the next reload confirms it
  const shown = attention.data && {
    groups: attention.data.groups
      .map((g) => ({ ...g, items: g.items.filter((i) => !hidden.includes(`${g.id}:${i.id}:${i.mark}`)) }))
      .filter((g) => g.items.length),
  }
  const a = shown
  const count = a ? a.groups.reduce((n, g) => n + g.items.length, 0) : 0

  async function dismiss(g, i) {
    const key = `${g.id}:${i.id}:${i.mark}`
    setHidden((h) => [...h, key])
    try {
      await dismissAttention(i.id, g.id, i.mark)
    } catch {
      setHidden((h) => h.filter((k) => k !== key)) // not saved: show it again
    }
    attention.reload()
  }
  // Things change on the server (texts fail, riders report problems): check every 20 s.
  useEffect(() => {
    const timer = setInterval(attention.reload, 20_000)
    return () => clearInterval(timer)
  }, [attention.reload])

  // Close on Escape or a click outside the panel.
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    const onClick = (e) => {
      if (!box.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  return (
    <div ref={box} className={cx('relative', className)}>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="attention-panel"
        aria-label={count ? `${count} ${count === 1 ? 'order needs' : 'orders need'} attention` : 'Nothing needs attention'}
        className={cx(
          'relative grid size-11 shrink-0 place-items-center rounded-control border border-line bg-surface text-navy hover:bg-tint max-md:size-12',
          focusRing,
        )}
      >
        <Bell className="size-5" aria-hidden="true" />
        {count > 0 && (
          <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger-fg px-1 text-[11px] font-bold text-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div
          id="attention-panel"
          role="dialog"
          aria-label="Needs attention"
          className="absolute right-0 z-40 mt-2 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-card border border-line bg-surface shadow-xl max-md:fixed max-md:top-20 max-md:right-3 max-md:left-3 max-md:mt-0 max-md:w-auto"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold text-navy">Needs attention</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className={cx('rounded-control p-1 text-muted hover:text-navy', focusRing)}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {!a ? (
              <p className="px-4 py-6 text-center text-sm text-muted">Loading…</p>
            ) : a.groups.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted">All good. Nothing needs attention.</p>
            ) : (
              a.groups.map((g) => (
                <section key={g.id} className="border-b border-line last:border-0">
                  <h3 className="flex items-center gap-2 px-4 pt-3 pb-1 text-[13px] font-semibold text-navy">
                    <span className={cx('size-2 rounded-full', DOT[g.tone])} aria-hidden="true" />
                    {g.label} · {g.items.length}
                  </h3>
                  <ul className="pb-2">
                    {g.items.map((i) => (
                      <li key={i.id} className="flex items-start hover:bg-tint">
                        <Link
                          to={`/orders/${i.id}`}
                          state={fromHere}
                          onClick={() => setOpen(false)}
                          className={cx('flex min-w-0 flex-1 flex-col py-2 pl-4', focusRing)}
                        >
                          <span className="text-sm text-navy">
                            <span className="font-medium">{i.id}</span> · {i.customerName}
                          </span>
                          <span className="text-[13px] text-muted">{i.detail}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => dismiss(g, i)}
                          aria-label={`Dismiss ${i.id} from ${g.label}`}
                          title="Dismiss: it no longer needs attention"
                          className={cx('m-1 grid size-9 shrink-0 place-items-center rounded-control text-muted hover:bg-surface hover:text-navy', focusRing)}
                        >
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
