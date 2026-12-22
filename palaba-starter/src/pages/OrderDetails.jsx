import { useEffect, useState } from 'react'
import TextButton from '../components/TextButton.jsx'
import { useNavigate, useParams } from 'react-router-dom'
import { Check, Copy, Printer, RotateCcw, Undo2 } from 'lucide-react'
import BackLink from '../components/BackLink.jsx'
import { MobileTopBar } from '../components/MobileHeader.jsx'
import Badge, { OverdueBadge, UnclaimedBadge } from '../components/Badge.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import ClaimSlip from '../components/ClaimSlip.jsx'
import Notice from '../components/Notice.jsx'
import PriceLines from '../components/PriceLines.jsx'
import ClothesList from '../components/ClothesList.jsx'
import CustomerPinCard from '../components/CustomerPinCard.jsx'
import EditClothesDialog from '../dialogs/EditClothesDialog.jsx'
import StatusTracker from '../components/StatusTracker.jsx'
import { cx, focusRing, pageShell } from '../components/cx.js'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import OrderDialogs, { dialogForAction } from '../dialogs/OrderDialogs.jsx'
import ActionNotice, { useMarkReady, useUndo } from '../components/ActionNotice.jsx'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { TEXT_KINDS, getOrder, getSettings, markReady, resendOrderText, textStatus, textToSend, trackingLink, updateOrder } from '../api/index.js'
import { CANNOT_CANCEL_MESSAGE, STATUSES, canCancel, canUndoPayment, statusLabel, undoInfo, canChangeRider, canEditOrder, canReschedulePickup, openTripIssue, otherStaffActions, canRecordPayment, isClosed, isHomeDelivery, isPaid, nextAction, paymentOptionLabel, showCannotCancel, statusHeadline, statusSteps, isWeighed, methodLabel } from '../utils/orderRules.js'
import { rebookLink } from '../utils/rebook.js'
import { customerPin, hasHomeTrip } from '../utils/location.js'
import { nextDay, overflowOf, sessionsNeeded, washDay } from '../utils/capacity.js'
import { DISCOUNT_KINDS, formatPeso, orderPrice, roundKg, sessionsFor } from '../utils/pricing.js'
import { formatDateTime, formatLongDay, formatMobile, formatShortDate, fromDateKey } from '../utils/format.js'
import { useBackTo } from '../components/backTo.js'
import { cashWithRider, paymentCheck } from '../utils/payments.js'

/** One text on the order: kind, time, where it stands (Delivered / Not sent…), and Send again when it failed or got stuck. */
function TextRow({ t, latest, busy, onResend }) {
  const st = textStatus(t)
  return (
    <li className="flex flex-col gap-0.5">
      <span className="flex items-center justify-between gap-3">
        <span className="text-navy">{TEXT_KINDS[t.kind] ?? t.kind}</span>
        <span className="flex items-center gap-2 text-muted">
          {formatDateTime(t.at)}
          {(t.state || t.notSent) && <Badge tone={st.tone}>{st.label}</Badge>}
        </span>
      </span>
      {st.problem && (
        <span className="flex flex-wrap items-center justify-between gap-x-3 text-[13px] text-danger-fg">
          {st.reason}. Tell the customer another way, or send it again.
          {latest && (
            <TextButton onClick={onResend} disabled={busy}>
              {busy ? 'Sending…' : 'Send again'}
            </TextButton>
          )}
        </span>
      )}
    </li>
  )
}

function SectionCard({ title, action, children, className }) {
  return (
    <Card as="section" className={cx('flex flex-col gap-4', className)}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold text-navy">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  )
}

function LinkButton({ children, ...rest }) {
  return (
    <TextButton className="-my-2 -mr-3" {...rest}>
      {children}
    </TextButton>
  )
}

function Row({ label, children, strong }) {
  return (
    <div className={cx('flex justify-between gap-4 text-sm', strong && 'font-semibold')}>
      <dt className={strong ? 'text-navy' : 'text-muted'}>{label}</dt>
      <dd className="text-right text-navy">{children}</dd>
    </div>
  )
}

export default function OrderDetails() {
  const backTo = useBackTo()
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const order = useApiData(() => getOrder(id), [id])
  const settings = useApiData(() => getSettings(), [])
  const [dialog, setDialog] = useState(null)
  const [editingClothes, setEditingClothes] = useState(false)
  const [notice, setNotice] = useState(null)
  const [resending, setResending] = useState(null) // text kind being sent again
  // While a text is on its way, check every 5 s so "Delivered" or "Not sent" shows by itself.
  const textOnItsWay = order.data?.texts?.some((t) => t.gatewayId && ['queued', 'sent'].includes(t.state))
  useEffect(() => {
    if (!textOnItsWay) return
    const timer = setInterval(order.reload, 5000)
    return () => clearInterval(timer)
  }, [textOnItsWay, order.reload])
  async function sendAgain(kind) {
    setResending(kind)
    try {
      await resendOrderText(order.data.id, kind)
      order.reload()
      setNotice({ tone: 'success', text: `${TEXT_KINDS[kind] ?? 'The'} text was handed to the SMS phone again.` })
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    } finally {
      setResending(null)
    }
  }
  const [copied, setCopied] = useState(false)
  const [editingNote, setEditingNote] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const confirm = useConfirm()
  const markOrderReady = useMarkReady()
  const { undoStatus, removePayment } = useUndo()

  if (order.error) {
    return (
      <main className={pageShell}>
        <BackLink to={backTo}>Back</BackLink>
        <p className="mt-4 text-muted">Order {id} was not found.</p>
      </main>
    )
  }
  const o = order.data
  if (!o) return <main className={cx(pageShell, 'text-sm text-muted')}>Loading…</main>

  const action = nextAction(o)
  const undo = undoInfo(o)
  const extraActions = otherStaffActions(o)
  const tripIssue = openTripIssue(o)
  const price = orderPrice(o)
  const steps = statusSteps(o)
  const stepNo = steps.findIndex((s) => s.state === 'current') + 1
  const paid = isPaid(o)
  const method = methodLabel(o.payment?.method)
  const kg = roundKg(o.kg)

  async function runAction() {
    setNotice(null)
    if (action.type === 'mark_ready') {
      try {
        const result = await markOrderReady(o)
        if (result) setNotice(result)
      } catch (err) {
        setNotice({ tone: 'danger', text: err.message })
      }
      return
    }
    setDialog(dialogForAction(action, o))
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(trackingLink(o))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setNotice({ tone: 'neutral', text: `Tracking link: ${trackingLink(o)}` })
    }
  }

  async function saveNote() {
    if (o.notes && !noteDraft.trim()) {
      const ok = await confirm({
        title: 'Delete this note?',
        message: `“${o.notes}” will be removed from ${o.id}.`,
        confirmLabel: 'Delete note',
        tone: 'danger',
      })
      if (!ok) return
    }
    await updateOrder(o.id, { notes: noteDraft.trim() })
    setEditingNote(false)
  }

  async function runUndo(kind) {
    try {
      const text = kind === 'payment' ? await removePayment(o) : await undoStatus(o)
      if (text) setNotice({ tone: 'neutral', text })
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }

  const statusTone = STATUSES[o.status]?.tone ?? 'neutral'

  const cancelButton = canCancel(o) && (
    <TextButton onClick={() => setDialog({ name: 'cancel-order', order: o })} className="text-danger-fg hover:bg-danger-bg max-md:col-span-2 max-md:justify-center">
      Cancel order
    </TextButton>
  )

  const actionButtons = (
    <>
      <Button variant="secondary" icon={copied ? Check : Copy} onClick={copyLink}>
        {copied ? 'Copied' : 'Copy link'}
      </Button>
      <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
        Print slip
      </Button>
      <Button variant="secondary" icon={RotateCcw} className="max-md:col-span-2" onClick={() => navigate(rebookLink(o))}>
        Rebook
      </Button>
    </>
  )

  return (
    <>
    <MobileTopBar title={o.id} back={backTo} />
    <main className={pageShell}>
      <BackLink to={backTo} className="max-md:hidden">Back</BackLink>

      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2 md:gap-3">
          <h1 className="text-[28px] leading-9 font-bold tracking-tight text-navy max-md:sr-only">{o.id}</h1>
          <Badge tone={statusTone}>{statusHeadline(o)}</Badge>
          {o.rush && <Badge tone="danger">Rush</Badge>}
          {overflowOf(o) > 0 && <Badge tone="warning">Temporary slot</Badge>}
          <OverdueBadge order={o} />
          <UnclaimedBadge order={o} settings={settings.data} />
        </div>
        {/* Desktop: actions in the header (Figma). Phones: below Payment (staff-mobile-order-details.html). */}
        <div className="flex flex-wrap gap-3 max-md:hidden">
          {cancelButton}
          {actionButtons}
          {extraActions.map((a) => (
            <Button key={a.type} variant="secondary" onClick={() => setDialog({ name: 'change-status', order: o, to: a.to })}>
              {a.label}
            </Button>
          ))}
          {action && <Button onClick={runAction}>{action.label}</Button>}
        </div>
      </header>

      <ActionNotice notice={notice} onChange={setNotice} className="mt-4" />

      <div className="mt-4 flex flex-col gap-4 md:mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        {/* ── Left column ───────────────────────────────── */}
        <div className="max-lg:contents lg:flex lg:flex-col lg:gap-4">
          <SectionCard
            className="max-lg:order-2"
            title="Status"
            action={o.status !== 'cancelled' && <span className="text-sm text-accent">Step {stepNo} of {steps.length}</span>}
          >
            <StatusTracker order={o} />
            {o.status === 'cancelled' ? (
              <Notice tone="danger">
                Cancelled {o.closedAt && formatDateTime(o.closedAt)}
                {o.cancelReason && ` · ${o.cancelReason}`}
                {o.payment?.refundedAt && ` · ${formatPeso(o.payment.amount)} returned to the customer`}
              </Notice>
            ) : canCancel(o) ? null : (
              showCannotCancel(o) && (
                // Rule 4: from in_progress on, hide Cancel and explain why.
                <p className="border-t border-line pt-4 text-[13px] text-muted">{CANNOT_CANCEL_MESSAGE}</p>
              )
            )}
            {undo && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-[#F3F5F6] px-3 py-1">
                <span className="text-[13px] text-muted">Changed to {statusLabel(undo.from)} by mistake?</span>
                <TextButton onClick={() => runUndo('status')}>
                  <Undo2 className="mr-1 size-4" aria-hidden="true" />
                  Undo: back to {statusLabel(undo.to)}
                </TextButton>
              </div>
            )}
          </SectionCard>

          {(hasHomeTrip(o) || customerPin(o.customer)) && (
            <SectionCard title="Customer location" className="max-lg:order-6">
              <CustomerPinCard customer={o.customer} />
            </SectionCard>
          )}

          <SectionCard
            className="max-lg:order-5"
            title="Items"
            action={canEditOrder(o) && <LinkButton onClick={() => setDialog({ name: 'edit-order', order: o })}>Edit</LinkButton>}
          >
            <PriceLines price={price} service={o.service} sessionPrice={o.rates?.sessionPrice ?? 0} />
            {kg && (
              <p className="-mt-1 text-xs text-muted">
                {kg} kg · {sessionsFor(o.kg)} {sessionsFor(o.kg) === 1 ? 'session' : 'sessions'}
                {o.kg !== kg && ` · scale read ${o.kg} kg`}
              </p>
            )}
            <dl className="flex flex-col gap-2.5 border-t border-line pt-3">
              <Row label="Weighed by">
                {!isWeighed(o)
                  ? 'Not yet'
                  : [o.weighedByName ?? (o.weighedBy === 'rider' ? 'Rider' : 'Shop staff'), o.weighedAt && formatDateTime(o.weighedAt)].filter(Boolean).join(' · ')}
              </Row>
              {o.discount && (
                <Row label="Discount">
                  {DISCOUNT_KINDS[o.discount.kind]?.label} · {o.discount.percent}% off
                  {o.discount.idNumber && <span className="block text-[13px] text-muted">ID no. {o.discount.idNumber}</span>}
                </Row>
              )}
              {['received', 'picked_up', 'pickup_scheduled'].includes(o.status) && (
                <Row label="Wash day">
                  {formatLongDay(fromDateKey(washDay(o)))} · {sessionsNeeded(o)} {sessionsNeeded(o) === 1 ? 'slot' : 'slots'}
                  {overflowOf(o) > 0 && (
                    <span className="block text-[13px] text-muted">
                      {overflowOf(o)} in the temporary slot, held on {formatShortDate(fromDateKey(nextDay(washDay(o))))}. Wash it today if the day's work is done; if not, it moves there.
                    </span>
                  )}
                </Row>
              )}
            </dl>
          </SectionCard>

          <SectionCard
            className="max-lg:order-7"
            title="Clothes"
            action={!isClosed(o) && <LinkButton onClick={() => setEditingClothes(true)}>{o.items?.length ? 'Edit list' : 'Add list'}</LinkButton>}
          >
            <ClothesList items={o.items} empty="No list yet." />
          </SectionCard>

          {(o.tripIssues?.length > 0 || o.calls?.length > 0) && (
            <SectionCard title="Rider reports" className="max-lg:order-9">
              {o.tripIssues?.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {o.tripIssues.map((t) => (
                    <li key={t.at}>
                      <Notice tone="warning">
                        <span className="font-semibold">
                          {t.trip === 'pickup' ? 'Pickup' : 'Delivery'} not done · {formatDateTime(t.at)}
                        </span>
                        <br />
                        {t.reason}
                        {t.note && !t.reason.includes(t.note) && ` · “${t.note}”`} ·{' '}
                        {t.nextStep === 'try_later' ? 'Rider will try again later today' : 'Shop will call the customer'}
                      </Notice>
                    </li>
                  ))}
                </ul>
              )}
              {o.calls?.length > 0 && (
                <p className="text-[13px] text-muted">
                  Rider called the customer {o.calls.length} {o.calls.length === 1 ? 'time' : 'times'} (last {formatDateTime(o.calls.at(-1).at)}).
                </p>
              )}
            </SectionCard>
          )}

          <SectionCard
            className="max-lg:order-10"
            title="Notes"
            action={
              !editingNote && (
                <LinkButton
                  onClick={() => {
                    setNoteDraft(o.notes ?? '')
                    setEditingNote(true)
                  }}
                >
                  {o.notes ? 'Edit note' : 'Add note'}
                </LinkButton>
              )
            }
          >
            {editingNote ? (
              <div className="flex flex-col gap-3">
                <label className="sr-only" htmlFor="order-note">
                  Note for staff
                </label>
                <textarea
                  id="order-note"
                  rows={3}
                  autoFocus
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  className="w-full rounded-control border border-line p-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
                />
                <div className="flex gap-3">
                  <Button onClick={saveNote}>Save note</Button>
                  <Button variant="secondary" onClick={() => setEditingNote(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted">{o.notes || 'No notes yet.'}</p>
            )}
          </SectionCard>

          <SectionCard title="Texts" className="max-lg:order-11">
            {o.texts?.length ? (
              <ul className="flex flex-col gap-2 text-sm">
                {o.texts.map((t) => (
                  <TextRow key={`${t.kind}-${t.at}`} t={t} latest={t === o.texts.findLast((x) => x.kind === t.kind)} busy={resending === t.kind} onResend={() => sendAgain(t.kind)} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No texts sent yet.</p>
            )}
          </SectionCard>
        </div>

        {/* ── Right column (first on phones) ────────────── */}
        <div className="max-lg:contents lg:flex lg:flex-col lg:gap-4">
          <SectionCard
            title="Customer"
            className="max-lg:order-4"
            action={<LinkButton onClick={() => setDialog({ name: 'edit-customer', order: o, customer: o.customer })}>Edit</LinkButton>}
          >
            <div className="-mt-2">
              <p className="font-medium text-navy">{o.customer?.name}</p>
              <p className="text-sm text-muted">{formatMobile(o.customer?.mobile)}</p>
              {o.customer?.notes && <p className="mt-2 text-[13px] text-muted">{o.customer.notes}</p>}
            </div>
          </SectionCard>

          {o.type === 'drop_off' && o.deliveryTo && (
            <SectionCard
              title="Delivery"
              className="max-lg:order-8"
              action={!isClosed(o) && <LinkButton onClick={() => setDialog({ name: 'edit-pickup', order: o })}>Edit delivery</LinkButton>}
            >
              {tripIssue && (
                <Notice tone="warning">
                  Delivery not done: {tripIssue.reason}.{' '}
                  {tripIssue.nextStep === 'try_later' ? 'Rider will try again later today.' : 'Call the customer, then try again.'}
                </Notice>
              )}
              <dl className="flex flex-col gap-2.5">
                <Row label="Address">{o.deliveryTo.address}</Row>
                {o.deliveryTo.landmark && <Row label="Landmark">{o.deliveryTo.landmark}</Row>}
                <Row label="Rider">{o.rider?.name ?? 'Not assigned'}</Row>
              </dl>
            </SectionCard>
          )}

          {o.type === 'home_pickup' && (
            <SectionCard
              title="Pickup and delivery"
              className="max-lg:order-8"
              action={
                (canReschedulePickup(o) || canChangeRider(o)) && (
                  <LinkButton onClick={() => setDialog({ name: 'edit-pickup', order: o })}>
                    {canReschedulePickup(o) ? 'Reschedule' : 'Change rider'}
                  </LinkButton>
                )
              }
            >
              {tripIssue && (
                <Notice tone="warning">
                  {tripIssue.trip === 'pickup' ? 'Pickup' : 'Delivery'} not done: {tripIssue.reason}.{' '}
                  {tripIssue.nextStep === 'try_later' ? 'Rider will try again later today.' : 'Call the customer, then reschedule.'}
                </Notice>
              )}
              <dl className="flex flex-col gap-2.5">
                <Row label="Address">{o.pickup?.address}</Row>
                {o.pickup?.landmark && <Row label="Landmark">{o.pickup.landmark}</Row>}
                <Row label="Pickup">
                  {o.pickup?.date && formatLongDay(fromDateKey(o.pickup.date))}
                </Row>
                <Row label="Rider">{o.rider?.name ?? 'Not assigned'}</Row>
                <Row label="After washing">{isHomeDelivery(o) ? 'Deliver back home' : 'Claim at shop'}</Row>
              </dl>
            </SectionCard>
          )}

          <SectionCard title="Payment" className="max-lg:order-3">
            <dl className="flex flex-col gap-2.5">
              <Row label="Option">{paymentOptionLabel(o.paymentOption)}</Row>
              {paid ? (
                <>
                  <Row label={o.payment.refundedAt ? 'Refunded' : 'Paid'} strong>
                    {formatPeso(o.payment.amount)}
                  </Row>
                  <Row label="Method">
                    {method} · {formatShortDate(o.payment.paidAt)}
                  </Row>
                  {o.payment.reference && <Row label="Reference">{o.payment.reference}</Row>}
                  <Row label="Collected by">
                    {[o.collectedByName ?? 'Shop', formatDateTime(o.payment.paidAt)].join(' · ')}
                  </Row>
                  {paymentCheck(o) && (
                    <Row label="Check">
                      <Badge tone={paymentCheck(o).tone}>{paymentCheck(o).text}</Badge>
                    </Row>
                  )}
                </>
              ) : o.status === 'cancelled' ? (
                <Row label="Amount due" strong>
                  Nothing · cancelled
                </Row>
              ) : (
                <Row label="Amount due" strong>
                  {price.total == null ? 'After weighing' : formatPeso(price.total)}
                </Row>
              )}
            </dl>
            {o.onlinePaymentIssue && <Notice tone="danger">Online payment {o.onlinePaymentIssue.reference}: {o.onlinePaymentIssue.problem}</Notice>}
            {cashWithRider(o) && (
              <Notice tone="warning">
                {o.rider?.name ?? 'The rider'} collected {formatPeso(o.riderCash.amount)} cash on {formatDateTime(o.riderCash.at)}. Record the payment when it’s handed in.
              </Notice>
            )}
            {!paid && !isClosed(o) && price.total != null && (
              <Notice tone="warning">
                {isHomeDelivery(o)
                  ? `Rider collects ${formatPeso(price.total)}.`
                  : `Collect ${formatPeso(price.total)} before release.`}
              </Notice>
            )}
            {canRecordPayment(o) && action?.type !== 'collect' && (
              <Button variant="secondary" onClick={() => setDialog({ name: 'record-payment', order: o })}>
                Record payment
              </Button>
            )}
            {canUndoPayment(o) && (
              <TextButton onClick={() => runUndo('payment')} className="-ml-3 self-start text-danger-fg hover:bg-danger-bg">
                Undo payment
              </TextButton>
            )}
          </SectionCard>

          <div className="flex flex-col gap-3 max-lg:order-1 md:hidden">
            {action && (
              <Button onClick={runAction} fullWidth>
                {action.label}
              </Button>
            )}
            {extraActions.map((a) => (
              <Button key={a.type} variant="secondary" fullWidth onClick={() => setDialog({ name: 'change-status', order: o, to: a.to })}>
                {a.label}
              </Button>
            ))}
            <div className="grid grid-cols-2 gap-3">
              {actionButtons}
              {cancelButton}
            </div>
          </div>

        </div>
      </div>

      {/* Off-screen slip so "Print slip" prints just the slip. */}
      <div aria-hidden="true" className="pointer-events-none fixed top-0 -left-[10000px] w-[360px]">
        {settings.data && <ClaimSlip order={o} settings={settings.data} trackingUrl={trackingLink(o)} />}
      </div>

      {editingClothes && (
        <EditClothesDialog
          order={o}
          onClose={() => setEditingClothes(false)}
          onDone={(text) => {
            setEditingClothes(false)
            setNotice({ tone: 'success', text })
          }}
        />
      )}

      <OrderDialogs
        dialog={dialog}
        user={user}
        onClose={() => setDialog(null)}
        onSwitch={setDialog}
        onDone={(text, tone = 'success') => {
          const done = dialog
          setDialog(null)
          const undo = done?.name === 'record-payment' ? 'payment' : ['change-status', 'mark-claimed'].includes(done?.name) ? 'status' : null
          setNotice({ tone, text, orderId: o.id, undo })
        }}
      />
    </main>
    </>
  )
}
