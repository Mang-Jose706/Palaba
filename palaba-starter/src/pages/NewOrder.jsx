import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { MobileTopBar } from '../components/MobileHeader.jsx'
import Notice from '../components/Notice.jsx'
import Badge from '../components/Badge.jsx'
import { cx, pageShell } from '../components/cx.js'
import CustomerSearchInput from '../components/CustomerSearchInput.jsx'
import BackLink from '../components/BackLink.jsx'
import { useBackTo } from '../components/backTo.js'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import ChoiceCards from '../components/ChoiceCards.jsx'
import Input from '../components/Input.jsx'
import Checkbox from '../components/Checkbox.jsx'
import TextButton from '../components/TextButton.jsx'
import { Plus } from 'lucide-react'
import ClothesInput from '../components/ClothesInput.jsx'
import Select from '../components/Select.jsx'
import SegmentedControl from '../components/SegmentedControl.jsx'
import PriceLines from '../components/PriceLines.jsx'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { createOrder, findCustomerByMobile, getCustomer, getOrder, getSettings, getSlots, listRiders, updateCustomer } from '../api/index.js'
import { dayOptions, hasRoom, sessionsNeeded } from '../utils/capacity.js'
import { SERVICES, computePrice, formatPeso, roundKg } from '../utils/pricing.js'
import { PAYMENT_METHODS, paymentOptionsFor } from '../utils/orderRules.js'
import { formatMobile, fromDateKey, isValidMobile, normalizeMobile, upcomingDays } from '../utils/format.js'

const TYPES = [
  {
    value: 'drop_off',
    label: (
      <>
        <span className="md:hidden">Drop-off</span>
        <span className="max-md:hidden">Drop-off at the shop</span>
      </>
    ),
  },
  { value: 'home_pickup', label: 'Home pickup' },
]

const RETURN_METHODS = [
  { value: 'home_delivery', label: 'Deliver back home' },
  { value: 'shop_pickup', label: 'Picks up at the shop' },
]

// Promised pickup times for drop-offs: 8:00 AM – 8:00 PM, every hour.
const PROMISE_TIMES = Array.from({ length: 13 }, (_, i) => {
  const h = 8 + i
  const label = `${((h + 11) % 12) + 1}:00 ${h < 12 ? 'AM' : 'PM'}`
  return { value: String(h), label }
})


function SectionCard({ title, action, children }) {
  return (
    <Card as="section" className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <h2 className="text-lg font-semibold text-navy">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  )
}

export default function NewOrder() {
  const backTo = useBackTo('/')
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const type = params.get('type') === 'pickup' ? 'home_pickup' : 'drop_off'
  const isPickup = type === 'home_pickup'

  const settings = useApiData(() => getSettings(), [])
  const riders = useApiData(() => listRiders({ activeOnly: true }), [])
  const days = useMemo(() => upcomingDays(7), [])

  // Customer
  const [mobile, setMobile] = useState('')
  const [name, setName] = useState('')
  const [returning, setReturning] = useState(null)
  const returningRef = useRef(null)
  returningRef.current = returning
  // Service
  const [service, setService] = useState('wash_dry_fold')
  const [kg, setKg] = useState('')
  const [rush, setRush] = useState(false)
  const [items, setItems] = useState([])
  const [clothesOpen, setClothesOpen] = useState(false)
  // Rebook: /orders/new?from=LT-1001 starts from that order.
  const fromId = params.get('from')
  const [rebookedFrom, setRebookedFrom] = useState('')
  const [preferredRider, setPreferredRider] = useState('')
  const prefilled = useRef(false)
  // Drop-off
  const [promiseDay, setPromiseDay] = useState(days[1].value)
  const [promiseTime, setPromiseTime] = useState('16')
  const [notes, setNotes] = useState('')
  const [washDate, setWashDate] = useState(days[0].value)
  // Home pickup
  const [address, setAddress] = useState('')
  const [landmark, setLandmark] = useState('')
  const [pickupDay, setPickupDay] = useState(days[0].value)
  const [returnMethod, setReturnMethod] = useState(params.get('type') === 'pickup' ? 'home_delivery' : 'shop_pickup')
  const deliveredHome = returnMethod === 'home_delivery'
  const [riderId, setRiderId] = useState('')
  // Payment
  const [paymentOption, setPaymentOption] = useState('pay_now')
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')

  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()

  const s = settings.data
  const options = useMemo(() => paymentOptionsFor(type, returnMethod), [type, returnMethod])

  // Laundry slots: full days can't be chosen.
  const slots = useApiData(() => getSlots(days.map((d) => d.value)), [])
  const need = sessionsNeeded({ kg: isPickup ? null : kg })
  const dayChoices = dayOptions(days, slots.data, need)
  const chosenDay = isPickup ? pickupDay : washDate
  useEffect(() => {
    const current = slots.data?.find((x) => x.date === chosenDay)
    if (!current || hasRoom(current, need)) return
    const free = slots.data.find((x) => hasRoom(x, need))
    if (free) (isPickup ? setPickupDay : setWashDate)(free.date)
  }, [slots.data, need, chosenDay, isPickup])
  // Promise the day after washing; a rush order is promised on its wash day.
  useEffect(() => {
    const i = days.findIndex((d) => d.value === washDate)
    setPromiseDay(days[Math.min(days.length - 1, i + (rush ? 0 : 1))].value)
  }, [washDate, rush, days])

  // Defaults that depend on loaded data / the chosen tab.
  useEffect(() => {
    if (!riderId && riders.data?.length) setRiderId(riders.data[0].id)
  }, [riders.data, riderId])
  useEffect(() => {
    // Keep the payment choice valid for the tab and the return method.
    if (!options.some((o) => o.id === paymentOption)) setPaymentOption(options[0].id)
  }, [options, paymentOption])

  useEffect(() => {
    if (!preferredRider || !riders.data?.some((r) => r.id === preferredRider)) return
    setRiderId(preferredRider)
    setPreferredRider('')
  }, [preferredRider, riders.data])

  // Copy the customer, service, address and clothes. Weight, dates, payment and rush start fresh.
  useEffect(() => {
    if (!fromId || prefilled.current) return
    prefilled.current = true
    getOrder(fromId)
      .then(async (old) => {
        const c = await getCustomer(old.customerId)
        selectCustomer(c)
        setService(old.service)
        setReturnMethod(old.returnMethod)
        const place = old.pickup ?? old.deliveryTo
        if (place) {
          setAddress(place.address ?? '')
          setLandmark(place.landmark ?? '')
        }
        setItems(old.items ?? [])
        setPreferredRider(old.riderId ?? '')
        setRebookedFrom(old.id)
      })
      .catch(() => setFormError(`Order ${fromId} could not be copied.`))
  }, [fromId])

  // A saved customer, picked from the name suggestions or found by number.
  function selectCustomer(c) {
    setReturning(c)
    setName(c.name)
    setMobile(formatMobile(c.mobile))
    setAddress(c.address || '')
    setLandmark(c.landmark || '')
    setErrors((e) => ({ ...e, name: undefined, mobile: undefined }))
  }

  function clearCustomer() {
    setReturning(null)
    setName('')
    setMobile('')
    setAddress('')
    setLandmark('')
  }

  // Typing a number that belongs to a saved customer selects that customer.
  // Editing the number of the selected customer keeps them selected; the new
  // number is saved to their record when the order is created.
  useEffect(() => {
    if (!isValidMobile(mobile)) return
    let alive = true
    findCustomerByMobile(mobile).then((c) => {
      if (!alive || !c || returningRef.current?.id === c.id) return
      setReturning(c)
      setName(c.name)
      setAddress((a) => a || c.address || '')
      setLandmark((l) => l || c.landmark || '')
    })
    return () => {
      alive = false
    }
  }, [mobile])

  const mobileChanged = returning && isValidMobile(mobile) && normalizeMobile(mobile) !== normalizeMobile(returning.mobile)
  const nameChanged = returning && name.trim() && name.trim() !== returning.name

  // Live price (rule 1: always from computePrice).
  const sessionPrice = s?.prices?.[service] ?? 0
  const price = computePrice({
    kg: isPickup ? null : kg,
    sessionPrice,
    pickup: isPickup,
    delivery: deliveredHome,
    pickupFee: s?.pickupFee ?? 0,
    deliveryFee: s?.deliveryFee ?? 0,
    rush,
    rushFee: s?.rushFee ?? 0,
  })
  const billableKg = roundKg(kg)
  // What is still missing before the order can be saved (shown under the button).
  const missing = [
    !name.trim() && 'customer name',
    !mobile.trim() && 'mobile number',
    !isPickup && !billableKg && 'weight',
  ].filter(Boolean)

  function switchType(next) {
    setParams(next === 'home_pickup' ? { type: 'pickup' } : {}, { replace: true })
    setReturnMethod(next === 'home_pickup' ? 'home_delivery' : 'shop_pickup')
    setErrors({})
    setFormError('')
  }

  function validate() {
    const e = {}
    if (!isValidMobile(mobile)) e.mobile = 'Enter an 11-digit mobile number starting with 09.'
    if (!name.trim()) e.name = 'Enter the customer name.'
    if (!isPickup && !billableKg) e.kg = 'Enter the weight.'
    if (dayChoices.find((d) => d.value === chosenDay)?.disabled) e.day = 'Not enough washing slots on this day. Choose another.'
    if (!isPickup && promiseDay < washDate) e.promise = "The promised date can't be before the wash day."
    if ((isPickup || deliveredHome) && !address.trim()) e.address = isPickup ? 'Enter the pickup address.' : 'Enter the delivery address.'
    if ((isPickup || deliveredHome) && !riderId) e.riderId = 'Choose a rider.'
    if (!isPickup && paymentOption === 'pay_now' && method !== 'cash' && !reference.trim()) {
      e.reference = 'Enter the reference number.'
    }
    return e
  }

  async function handleSubmit(ev) {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    setFormError('')
    if (Object.keys(e).length) {
      setFormError('Please fix the highlighted fields.')
      return
    }
    // Check the summary before saving (money may be collected now).
    const methodLabel = PAYMENT_METHODS.find((m) => m.id === method)?.label
    const riderName = riders.data?.find((x) => x.id === riderId)?.name
    const dayLabel = days.find((d) => d.value === pickupDay)?.label
    const ok = await confirm({
      title: isPickup ? `Schedule a pickup for ${name.trim()}?` : `Create the order for ${name.trim()}?`,
      message: (
        <dl className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Service</dt>
            <dd className="text-right">
              {SERVICES[service].label}
              {!isPickup && ` · ${billableKg} kg`}
            </dd>
          </div>
          {rush && (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Rush</dt>
              <dd className="text-right">{formatPeso(price.rushFee)} fee</dd>
            </div>
          )}
          {isPickup ? (
            <>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Pickup</dt>
                <dd className="text-right">
                  {dayLabel}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Rider</dt>
                <dd className="text-right">{riderName}</dd>
              </div>
            </>
          ) : null}
          <div className="flex justify-between gap-4 font-semibold">
            <dt>{!isPickup && paymentOption === 'pay_now' ? `Collect now · ${methodLabel}` : 'Total'}</dt>
            <dd>{price.total == null ? 'After weighing' : formatPeso(price.total)}</dd>
          </div>
        </dl>
      ),
      confirmLabel: isPickup ? 'Schedule pickup' : paymentOption === 'pay_now' ? `Collect ${formatPeso(price.total)} and create` : 'Create order',
      tone: 'primary',
    })
    if (!ok) return
    setBusy(true)
    try {
      // Saved customer whose name or number was corrected here: update their record first,
      // so texts for this order go to the new number.
      if (returning && (nameChanged || mobileChanged)) {
        const patch = {}
        if (nameChanged) patch.name = name.trim()
        if (mobileChanged) patch.mobile = mobile
        await updateCustomer(returning.id, patch, { by: user?.id })
      }
      const base = {
        type,
        customerId: returning?.id,
        customer: returning ? undefined : { name, mobile, address, landmark },
        service,
        paymentOption,
        notes: notes.trim(),
        rush,
        items,
        by: user?.id,
      }
      let order
      if (isPickup) {
        order = await createOrder({
          ...base,
          returnMethod,
          riderId,
          pickup: { date: pickupDay, address: address.trim(), landmark: landmark.trim() },
        })
      } else {
        const promised = fromDateKey(promiseDay)
        promised.setHours(Number(promiseTime), 0, 0, 0)
        order = await createOrder({
          ...base,
          kg: Number(kg),
          washDate,
          returnMethod,
          riderId: deliveredHome ? riderId : undefined,
          deliveryTo: deliveredHome ? { address: address.trim(), landmark: landmark.trim() } : undefined,
          promisedAt: promised.toISOString(),
          payment: paymentOption === 'pay_now' ? { method, reference: reference.trim() } : undefined,
        })
      }
      navigate(`/orders/${order.id}/created${isPickup ? '' : '?print=1'}`)
    } catch (err) {
      setFormError(err.message)
      setBusy(false)
    }
  }

  const serviceOptions = Object.values(SERVICES).map((svc) => ({
    value: svc.id,
    title: svc.label,
    caption: `${formatPeso(s?.prices?.[svc.id])} per session`,
  }))

  return (
    <>
    <MobileTopBar title="New order" back="/" />
    <main className={pageShell}>
      <BackLink to={backTo} className="max-md:hidden" />
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-navy max-md:sr-only">New order</h1>

      {rebookedFrom && (
        <Notice tone="neutral" className="mt-4">
          Rebooking from {rebookedFrom}. Check the details, then enter the weight and date.
        </Notice>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* ── Left: details ─────────────────────────────── */}
        <div className="flex flex-col gap-4">
          {/* Both travel questions together: how the laundry gets to the shop, and how it gets back. */}
          <SectionCard title="How the laundry travels">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-navy">To the shop</span>
                <SegmentedControl label="To the shop" options={TYPES} value={type} onChange={switchType} size="lg" />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-navy">After washing</span>
                <SegmentedControl label="After washing" options={RETURN_METHODS} value={returnMethod} onChange={setReturnMethod} size="lg" />
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Customer">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <CustomerSearchInput
                value={name}
                onChange={(text) => {
                  setName(text)
                  if (!text.trim()) setReturning(null)
                }}
                onSelect={selectCustomer}
                selectedId={returning?.id}
                error={errors.name}
                hint={
                  nameChanged
                    ? `The saved name “${returning.name}” will be updated.`
                    : returning
                      ? `Returning customer · ${returning.orderCount} ${returning.orderCount === 1 ? 'order' : 'orders'}`
                      : ''
                }
              />
              <Input
                label="Mobile number"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder=""
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                onBlur={() => isValidMobile(mobile) && setMobile(formatMobile(mobile))}
                error={errors.mobile}
                hint={mobileChanged ? `Their saved number ${formatMobile(returning.mobile)} will be updated.` : undefined}
              />
            </div>
            {returning && (
              <button
                type="button"
                onClick={clearCustomer}
                className="self-start rounded-control px-1 text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
              >
                Not {returning.name}? Start a new customer
              </button>
            )}
          </SectionCard>

          {isPickup && (
            <SectionCard title="Pickup address">
              <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} placeholder="House no., street, barangay" />
              <Input label="Landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Near the chapel, blue gate" />
              <Select label="Pickup date" value={pickupDay} onChange={(e) => setPickupDay(e.target.value)} options={dayChoices} error={errors.day} />
              <Select
                label="Rider for the pickup"
                value={riderId}
                onChange={(e) => setRiderId(e.target.value)}
                error={errors.riderId}
                placeholder={riders.data?.length ? undefined : 'No active riders'}
                options={(riders.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
              />
            </SectionCard>
          )}

          <SectionCard title="Service requested">
            <ChoiceCards label="Service" options={serviceOptions} value={service} onChange={setService} />
            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
            {!isPickup && (
              <Input
                label="Weight (kg)"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                suffix="kg"
                placeholder="0"
                value={kg}
                onChange={(e) => setKg(e.target.value)}
                error={errors.kg}
              />
            )}
            <Checkbox checked={rush} onChange={setRush} className="sm:mb-0.5">
              Rush laundry (+{formatPeso(s?.rushFee ?? 0)})
            </Checkbox>
            </div>
          </SectionCard>

          {!isPickup && deliveredHome && (
            <SectionCard title="Delivery address">
              <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} placeholder="House no., street, barangay" />
              <Input label="Landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Near the chapel, blue gate" />
              <Select
                label="Rider for the delivery"
                value={riderId}
                onChange={(e) => setRiderId(e.target.value)}
                error={errors.riderId}
                placeholder={riders.data?.length ? undefined : 'No active riders'}
                options={(riders.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
              />
            </SectionCard>
          )}

          {!isPickup && (
            <SectionCard title="Schedule">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select className="sm:col-span-2" label="Wash day" value={washDate} onChange={(e) => setWashDate(e.target.value)} options={dayChoices} error={errors.day} />
                <Select label={deliveredHome ? 'Delivery date' : 'Pickup date'} value={promiseDay} onChange={(e) => setPromiseDay(e.target.value)} options={days.filter((d) => d.value >= washDate)} error={errors.promise} />
                <Select label="Time" value={promiseTime} onChange={(e) => setPromiseTime(e.target.value)} options={PROMISE_TIMES} />
              </div>
            </SectionCard>
          )}

          <SectionCard title="Clothes and notes (optional)">
            {clothesOpen || items.length > 0 ? (
              <ClothesInput value={items} onChange={setItems} />
            ) : (
              <TextButton className="self-start" onClick={() => setClothesOpen(true)}>
                <Plus className="mr-1 size-4" aria-hidden="true" />
                Add a list of clothes
              </TextButton>
            )}
            <Input label="Notes for staff" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Handle the white shirts separately" />
          </SectionCard>
        </div>

        {/* ── Right: summary, payment, submit ───────────── */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-6">
          <SectionCard title={isPickup ? 'Charges' : 'Order summary'}>
            {!isPickup && !billableKg ? (
              <p className="text-sm text-muted">Enter the weight to see the price.</p>
            ) : (
              <PriceLines price={price} service={service} sessionPrice={sessionPrice} />
            )}
          </SectionCard>

          <SectionCard title={isPickup ? 'Payment' : 'When will the customer pay?'}>
            {isPickup ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-navy">Status</span>
                  <Badge tone="warning">Unpaid</Badge>
                </div>
              </div>
            ) : (
              <>
                <SegmentedControl
                  label="When will the customer pay?"
                  options={options.map((o) => ({ value: o.id, label: o.label }))}
                  value={paymentOption}
                  onChange={setPaymentOption}
                />
                {paymentOption === 'pay_now' && (
                  <>
                    <Select
                      label="Method"
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      options={PAYMENT_METHODS.map((m) => ({ value: m.id, label: m.label }))}
                    />
                    {method !== 'cash' && (
                      <Input label="Reference number" value={reference} onChange={(e) => setReference(e.target.value)} error={errors.reference} />
                    )}
                  </>
                )}
                <div className="mt-2 flex justify-between border-t border-line pt-3 font-semibold">
                  <span>{paymentOption === 'pay_now' ? 'Collect now' : deliveredHome ? 'Due on delivery' : 'Due at pickup'}</span>
                  <span>{price.total == null ? '—' : formatPeso(price.total)}</span>
                </div>
              </>
            )}
          </SectionCard>

          {formError && (
            <p role="alert" className="rounded-control bg-danger-bg px-3 py-2 text-sm text-danger-fg">
              {formError}
            </p>
          )}

          <Button type="submit" fullWidth disabled={busy || settings.loading || missing.length > 0} className="min-h-12">
            {busy ? 'Saving…' : isPickup ? 'Schedule pickup' : 'Create order and print slip'}
          </Button>
          {missing.length > 0 && (
            <p className="-mt-2 text-center text-[13px] text-muted">Still needed: {missing.join(', ')}.</p>
          )}
        </div>
      </form>
    </main>
    </>
  )
}
