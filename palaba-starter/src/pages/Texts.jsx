// Texts page: every text the system sent to customers, in full.
// In outbox mode (no SMS gateway set up) this is where texts "arrive": the owner
// can show exactly what each customer would get on their phone.

import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { MessageSquareText } from 'lucide-react'
import Badge from '../components/Badge.jsx'
import Card from '../components/Card.jsx'
import Notice from '../components/Notice.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { cx, focusRing, pageShell } from '../components/cx.js'
import useApiData from '../components/useApiData.js'
import { useFromHere } from '../components/backTo.js'
import { listTexts } from '../api/index.js'
import { formatDateTime, formatMobile } from '../utils/format.js'

const STATUS = {
  outbox: { tone: 'info', label: 'Outbox' },
  sent: { tone: 'success', label: 'Sent' },
  failed: { tone: 'danger', label: 'Not sent' },
}

export default function Texts() {
  const texts = useApiData(() => listTexts(), [])
  const from = useFromHere()
  // New texts show up by themselves (e.g. when staff on another phone mark an order ready).
  useEffect(() => {
    const t = setInterval(texts.reload, 5000)
    return () => clearInterval(t)
  }, [texts.reload])

  const data = texts.data
  const outbox = data?.mode !== 'semaphore'

  return (
    <main className={pageShell}>
      <PageHeader title="Texts" subtitle="Messages to customers, newest first" />
      {data && (
        <Notice tone={outbox ? 'info' : 'success'} className="mb-4">
          {outbox
            ? 'Demo mode: texts are kept here instead of going to phones. Each one is exactly what the customer would receive.'
            : 'Texts are sent to customers’ phones by SMS.'}
        </Notice>
      )}
      {texts.error && <Notice tone="danger">{texts.error.message}</Notice>}
      {!data && !texts.error && <p className="text-sm text-muted">Loading…</p>}
      {data?.texts.length === 0 && (
        <Card className="flex flex-col items-center gap-2 p-8 text-center">
          <MessageSquareText className="size-8 text-muted" aria-hidden="true" />
          <p className="font-semibold text-navy">No texts yet</p>
          <p className="max-w-sm text-sm text-muted">Texts go out when the customer must act: pickup set, amount after weighing, ready, on the way, and payment received.</p>
        </Card>
      )}
      <ul className="flex flex-col gap-3">
        {data?.texts.map((t, i) => {
          const status = STATUS[t.status] ?? STATUS.outbox
          return (
            <li key={`${t.orderId}-${t.at}-${i}`}>
              <Card className="flex flex-col gap-2.5 p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-semibold text-navy">{t.kindLabel}</span>
                  <Link to={`/orders/${t.orderId}`} state={from} className={cx('font-medium text-accent hover:underline', focusRing)}>
                    {t.orderId}
                  </Link>
                  <span className="text-muted">
                    To {t.customerName} · {formatMobile(t.to)}
                  </span>
                  <span className="ml-auto flex items-center gap-2 text-[13px] text-muted">
                    {formatDateTime(t.at)}
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </span>
                </div>
                {/* Shown like a message on the customer's phone. */}
                <p className="max-w-2xl rounded-2xl rounded-tl-sm bg-tint px-3.5 py-2.5 text-sm leading-5 whitespace-pre-wrap text-navy">
                  {t.message ?? 'Message text was not saved for this older text.'}
                </p>
                {t.error && <p className="text-[13px] text-danger-fg">{t.error}</p>}
              </Card>
            </li>
          )
        })}
      </ul>
    </main>
  )
}
