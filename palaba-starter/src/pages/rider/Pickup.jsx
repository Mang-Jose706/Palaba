import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import RiderShell from '../../components/RiderShell.jsx'
import Badge, { StatusBadge } from '../../components/Badge.jsx'
import Button from '../../components/Button.jsx'
import Card from '../../components/Card.jsx'
import ContactCard from '../../components/ContactCard.jsx'
import Input from '../../components/Input.jsx'
import Notice from '../../components/Notice.jsx'
import { cx, focusRing } from '../../components/cx.js'
import useApiData from '../../components/useApiData.js'
import { useAuth } from '../../components/AuthProvider.jsx'
import { useConfirm } from '../../components/ConfirmProvider.jsx'
import { completePickup, getRiderTrip, logRiderCall } from '../../api/index.js'
import { serviceLabel } from '../../utils/pricing.js'

function Row({ label, children }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right text-navy">{children}</dd>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <Card as="section" className="flex flex-col gap-3 p-4">
      <h2 className="text-base font-semibold text-navy">{title}</h2>
      {children}
    </Card>
  )
}

export default function Pickup() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const trip = useApiData(() => getRiderTrip(id, user.id), [id, user.id])
  const o = trip.data

  const [bags, setBags] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()

  if (trip.error) {
    return (
      <RiderShell title={`Pickup · ${id}`}>
        <Notice tone="danger">{trip.error.message}</Notice>
      </RiderShell>
    )
  }
  if (!o) {
    return (
      <RiderShell title={`Pickup · ${id}`}>
        <p className="text-sm text-muted">Loading…</p>
      </RiderShell>
    )
  }

  const done = o.status !== 'pickup_scheduled'

  async function submit() {
    setError('')
    const ok = await confirm({
      title: `Mark ${o.id} picked up?`,
      message: <p>Don’t weigh it here. Staff weigh it at the shop and set the price.</p>,
      confirmLabel: 'Mark picked up',
      tone: 'primary',
    })
    if (!ok) return
    setBusy(true)
    try {
      await completePickup(o.id, {
        riderId: user.id,
        bags: bags === '' ? undefined : Number(bags),
        note,
      })
      navigate('/rider', { state: { message: `${o.id} picked up.` } })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <RiderShell title={`Pickup · ${o.id}`}>
      <div className="flex flex-wrap gap-2">
        <StatusBadge status={o.status} />
        <Badge tone="neutral">{o.pickup?.window}</Badge>
      </div>

      <ContactCard
        customer={o.customer}
        address={o.pickup?.address}
        landmark={o.pickup?.landmark}
        onCall={() => logRiderCall(o.id, user.id)}
      />

      <Section title="Order">
        <dl className="flex flex-col gap-2.5">
          <Row label="Service">{serviceLabel(o.service)}</Row>
          <Row label="After washing">{o.returnMethod === 'home_delivery' ? 'Deliver back home' : 'Customer picks up at the shop'}</Row>
          <Row label="Payment">Unpaid · set after the shop weighs it</Row>
          {o.notes && <Row label="Notes">{o.notes}</Row>}
        </dl>
      </Section>

      {done ? (
        <Notice tone={o.status === 'cancelled' ? 'danger' : 'success'}>
          {o.status === 'cancelled' ? 'The shop cancelled this pickup. No need to go.' : 'This pickup is done.'}
        </Notice>
      ) : (
        <>
          <Notice tone="info">Don’t weigh the laundry. Staff weigh it at the shop and set the price.</Notice>

          <Section title="Bags">
            <Input
              label="Number of bags"
              type="number"
              inputMode="numeric"
              min="1"
              placeholder={String(o.bags ?? 1)}
              value={bags}
              onChange={(e) => setBags(e.target.value)}
            />
            <Input label="Note for the shop (optional)" placeholder="Stains, delicate items, missing items" value={note} onChange={(e) => setNote(e.target.value)} />
          </Section>

          {error && (
            <Notice tone="danger" role="alert">
              {error}
            </Notice>
          )}

          <Button fullWidth onClick={submit} disabled={busy} className="min-h-12">
            Mark picked up
          </Button>
          <Link
            to={`/rider/pickup/${o.id}/not-done`}
            className={cx('flex min-h-control-mobile items-center justify-center rounded-control text-[15px] font-semibold text-muted hover:text-navy', focusRing)}
          >
            Pickup not done
          </Link>
        </>
      )}
    </RiderShell>
  )
}
