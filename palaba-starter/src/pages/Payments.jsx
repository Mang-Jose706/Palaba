import { useState } from 'react'
import { Link } from 'react-router-dom'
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
import { getPaymentChecks, recordRiderCash, reportPaymentNotReceived, resolvePaymentProblem, verifyPayment } from '../api/index.js'
import { formatPeso } from '../utils/pricing.js'
import { formatDateTime } from '../utils/format.js'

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
 * Payments to check (owner + staff): cash riders collected at the door and
 * must hand in (staff record it here), and e-wallet or bank payments nobody
 * has found in the shop's account yet.
 */
export default function Payments() {
  const { user } = useAuth()
  const confirm = useConfirm()
  const fromHere = useFromHere()
  const checks = useApiData(() => getPaymentChecks(), [])
  const [dialog, setDialog] = useState(null) // { name, item }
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
              <p className="text-[13px] text-muted">Cash riders collected at the door. Record it when the rider hands it to you.</p>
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
                    <Button
                      onClick={async () => {
                        const ok = await confirm({
                          title: `Record ${formatPeso(g.total)} from ${g.rider.name}?`,
                          message: `Only after you have counted the cash. ${g.items.length === 1 ? 'The order' : `All ${g.items.length} orders`} will be marked paid in cash, and each customer gets a receipt text. A single order can also be recorded from its page.`,
                          confirmLabel: `Record ${formatPeso(g.total)}`,
                          tone: 'primary',
                        })
                        if (!ok) return
                        try {
                          await recordRiderCash(g.rider.id, { by: user?.id })
                          setNotice(`${formatPeso(g.total)} from ${g.rider.name} recorded.`)
                        } catch (err) {
                          setNotice(err.message)
                        }
                      }}
                    >
                      Record {formatPeso(g.total)} handed in
                    </Button>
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

        </div>
      )}

      {dialog?.name === 'missing' && <NotReceivedDialog item={dialog.item} user={user} onClose={() => setDialog(null)} onDone={done} />}
    </main>
  )
}
