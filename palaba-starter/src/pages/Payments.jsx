import { useState } from 'react'
import { Link } from 'react-router-dom'
import Badge from '../components/Badge.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import Input from '../components/Input.jsx'
import Modal from '../components/Modal.jsx'
import Notice from '../components/Notice.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Table, { Td, Th } from '../components/Table.jsx'
import TextButton from '../components/TextButton.jsx'
import { cx, focusRing, pageShell } from '../components/cx.js'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { useFromHere } from '../components/backTo.js'
import { ErrorNotice, useSubmit } from '../dialogs/shared.jsx'
import { getPaymentChecks, receiveRiderCash, reportPaymentNotReceived, resolvePaymentProblem, verifyPayment } from '../api/index.js'
import { formatPeso } from '../utils/pricing.js'
import { formatDateTime } from '../utils/format.js'

/** Staff counted a rider's cash: enter the amount; a difference needs a note. */
function ReceiveCashDialog({ group, user, onClose, onDone }) {
  const [received, setReceived] = useState(String(group.total))
  const [note, setNote] = useState('')
  const { busy, error, run } = useSubmit()
  const counted = Number(received)
  const differs = received !== '' && counted !== group.total

  return (
    <Modal
      open
      onClose={onClose}
      title={`Receive cash from ${group.rider.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || received === ''}
            onClick={() =>
              run(async () => {
                await receiveRiderCash(group.rider.id, { received: counted, note, by: user?.id })
                onDone(`${formatPeso(counted)} received from ${group.rider.name}.`)
              })
            }
          >
            Received {received === '' ? '' : formatPeso(counted)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-0.5 rounded-control bg-[#EEF2F7] p-4">
        <span className="text-[13px] text-muted">The rider recorded</span>
        <span className="text-[28px] leading-9 font-bold">{formatPeso(group.total)}</span>
        <span className="text-[13px] text-muted">
          {group.items.length} cash {group.items.length === 1 ? 'payment' : 'payments'}: {group.items.map((i) => i.orderId).join(', ')}
        </span>
      </div>
      <Input label="Cash you counted (₱)" type="number" inputMode="decimal" min="0" value={received} onChange={(e) => setReceived(e.target.value)} data-autofocus />
      {differs && (
        <>
          <Notice tone="warning">
            {counted < group.total ? `Short by ${formatPeso(group.total - counted)}.` : `Over by ${formatPeso(counted - group.total)}.`} Say what happened; the owner sees it in Reports.
          </Notice>
          <Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Rider says LT-1043 paid by GCash, not cash" />
        </>
      )}
      <ErrorNotice error={error} />
    </Modal>
  )
}

/** Staff could not find an e-wallet payment in the shop's account. */
function NotReceivedDialog({ item, user, onClose, onDone }) {
  const [note, setNote] = useState('')
  const { busy, error, run } = useSubmit()
  return (
    <Modal
      open
      onClose={onClose}
      title={`Payment for ${item.orderId} not found`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await reportPaymentNotReceived(item.orderId, { note, by: user?.id })
                onDone(`${item.orderId} is flagged for the owner.`)
              })
            }
          >
            Flag as not received
          </Button>
        </>
      }
    >
      <p className="text-sm text-navy">
        {formatPeso(item.amount)} by {item.methodLabel}, reference {item.reference || '—'}, recorded by {item.recordedByName ?? 'unknown'}.
      </p>
      <Input label="What did you find?" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. No GCash payment with this reference" data-autofocus />
      <ErrorNotice error={error} />
    </Modal>
  )
}

/**
 * Payments to check (owner + staff): cash riders still hold, and e-wallet or
 * bank payments nobody has found in the shop's account yet.
 */
export default function Payments() {
  const { user } = useAuth()
  const confirm = useConfirm()
  const fromHere = useFromHere()
  const checks = useApiData(() => getPaymentChecks(), [])
  const [dialog, setDialog] = useState(null) // { name, group?, item? }
  const [notice, setNotice] = useState('')
  const c = checks.data

  const orderLink = (id) => (
    <Link to={`/orders/${id}`} state={fromHere} className={cx('rounded-sm font-medium text-accent hover:underline', focusRing)}>
      {id}
    </Link>
  )
  const done = (text) => {
    setDialog(null)
    setNotice(text)
  }

  return (
    <main className={pageShell}>
      <PageHeader title="Payments to check" subtitle={c ? (c.count ? `${c.count} to check` : 'All checked') : ''} />
      {notice && (
        <Notice tone="success" className="mt-4">
          {notice}
        </Notice>
      )}

      {!c ? (
        <p className="mt-8 text-sm text-muted">Loading…</p>
      ) : (
        <div className="mt-6 flex flex-col gap-8">
          <section className="flex flex-col gap-3">
            <div>
              <h2 className="text-lg font-semibold text-navy">Cash from riders</h2>
              <p className="text-[13px] text-muted">Count the cash each rider hands over at the end of the day.</p>
            </div>
            {c.cash.length === 0 ? (
              <p className="rounded-card border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">No rider is holding cash.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {c.cash.map((g) => (
                  <Card key={g.rider.id} className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-navy">{g.rider.name}</p>
                        <p className="text-[13px] text-muted">
                          {g.items.length} cash {g.items.length === 1 ? 'payment' : 'payments'}
                        </p>
                      </div>
                      <p className="text-2xl font-bold text-navy">{formatPeso(g.total)}</p>
                    </div>
                    <ul className="flex flex-col gap-1 text-sm">
                      {g.items.map((i) => (
                        <li key={i.orderId} className="flex justify-between gap-3">
                          <span>
                            {orderLink(i.orderId)} <span className="text-muted">· {i.customerName}</span>
                          </span>
                          <span className="text-navy">{formatPeso(i.amount)}</span>
                        </li>
                      ))}
                    </ul>
                    <Button onClick={() => setDialog({ name: 'cash', group: g })}>Receive cash</Button>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <div>
              <h2 className="text-lg font-semibold text-navy">E-wallet and bank payments to verify</h2>
              <p className="text-[13px] text-muted">Find each one in the shop’s GCash, Maya or bank app by its reference number.</p>
            </div>
            {c.toVerify.length === 0 ? (
              <p className="rounded-card border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">Nothing to verify.</p>
            ) : (
              <Table caption="E-wallet and bank payments to verify">
                <thead>
                  <tr>
                    <Th>Order</Th>
                    <Th>Customer</Th>
                    <Th>Amount</Th>
                    <Th>Method</Th>
                    <Th>Reference</Th>
                    <Th>Recorded by</Th>
                    <Th>
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {c.toVerify.map((i) => (
                    <tr key={i.orderId}>
                      <Td>{orderLink(i.orderId)}</Td>
                      <Td className="text-navy">{i.customerName}</Td>
                      <Td className="font-semibold text-navy">{formatPeso(i.amount)}</Td>
                      <Td className="text-navy">{i.methodLabel}</Td>
                      <Td className="font-mono text-navy">{i.reference || '—'}</Td>
                      <Td className="text-muted">
                        {i.recordedByName ?? '—'} · {formatDateTime(i.paidAt)}
                      </Td>
                      <Td align="right" className="whitespace-nowrap">
                        <TextButton
                          onClick={async () => {
                            await verifyPayment(i.orderId, { by: user?.id })
                            setNotice(`${i.orderId}: ${formatPeso(i.amount)} verified.`)
                          }}
                        >
                          Found it
                        </TextButton>
                        <TextButton className="text-danger-fg hover:bg-danger-bg" onClick={() => setDialog({ name: 'missing', item: i })}>
                          Not found
                        </TextButton>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>

          {c.problems.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold text-navy">Payments not received</h2>
              <ul className="flex flex-col gap-2">
                {c.problems.map((i) => (
                  <li key={i.orderId}>
                    <Notice tone={i.problem.resolvedAt ? 'neutral' : 'danger'}>
                      <span className="font-semibold">
                        {i.orderId} · {formatPeso(i.amount)} {i.methodLabel}
                      </span>{' '}
                      · {i.problem.note} · flagged by {i.problem.byName ?? 'staff'}, {formatDateTime(i.problem.at)}
                      {i.problem.resolvedAt ? ' · resolved' : ''}
                      {!i.problem.resolvedAt && user?.role === 'owner' && (
                        <TextButton
                          className="ml-2"
                          onClick={async () => {
                            const ok = await confirm({
                              title: `Mark ${i.orderId} resolved?`,
                              message: 'Use this when the customer paid after all, or the loss was settled.',
                              confirmLabel: 'Mark resolved',
                            })
                            if (!ok) return
                            await resolvePaymentProblem(i.orderId, { by: user?.id })
                            setNotice(`${i.orderId} resolved.`)
                          }}
                        >
                          Mark resolved
                        </TextButton>
                      )}
                    </Notice>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {c.turnovers.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold text-navy">Recent cash turnovers</h2>
              <ul className="flex flex-col gap-1 text-sm">
                {c.turnovers.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-navy">
                      {formatDateTime(t.at)} · {t.riderName} → {t.byName ?? 'staff'}: {formatPeso(t.received)}
                    </span>
                    {t.received < t.expected && <Badge tone="danger">Short {formatPeso(t.expected - t.received)}</Badge>}
                    {t.received > t.expected && <Badge tone="warning">Over {formatPeso(t.received - t.expected)}</Badge>}
                    {t.note && <span className="text-muted">“{t.note}”</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {dialog?.name === 'cash' && <ReceiveCashDialog group={dialog.group} user={user} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.name === 'missing' && <NotReceivedDialog item={dialog.item} user={user} onClose={() => setDialog(null)} onDone={done} />}
    </main>
  )
}
