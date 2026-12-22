import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import Notice from '../components/Notice.jsx'
import Badge from '../components/Badge.jsx'
import { cx, focusRing } from '../components/cx.js'
import CustomerSearchInput from '../components/CustomerSearchInput.jsx'
import { useBackTo } from '../components/backTo.js'
import Button from '../components/Button.jsx'
import ChoiceCards from '../components/ChoiceCards.jsx'
import Input from '../components/Input.jsx'
import Checkbox from '../components/Checkbox.jsx'
import TextButton from '../components/TextButton.jsx'
import { Check, Plus, X } from 'lucide-react'
import ClothesInput from '../components/ClothesInput.jsx'
import Select from '../components/Select.jsx'
import SegmentedControl from '../components/SegmentedControl.jsx'
import PriceLines from '../components/PriceLines.jsx'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { createOrder, findCustomerByMobile, getCustomer, getOrder, getSettings, getSlots, listRiders, updateCustomer } from '../api/index.js'
import { canBook, dayOptions, nextDay, overflowFor, sessionsNeeded } from '../utils/capacity.js'
import { SERVICES, bulkyCount, bulkyFromSettings, computePrice, discountChoices, formatPeso, roundKg } from '../utils/pricing.js'
import BulkyCounter from '../components/BulkyCounter.jsx'
import DiscountPicker from '../components/DiscountPicker.jsx'
import { PAYMENT_METHODS, paymentOptionsFor } from '../utils/orderRules.js'
import { formatMobile, formatShortDate, fromDateKey, isValidMobile, normalizeMobile, upcomingDays } from '../utils/format.js'

const TYPES = [
  { value: 'drop_off', title: 'Drop-off', caption: 'The customer brings the laundry to the shop' },
  { value: 'home_pickup', title: 'Home pickup', caption: 'A rider collects it from the customer' },
]

const RETURN_METHODS = [
  { value: 'shop_pickup', title: 'Claim at shop', caption: 'The customer claims it at the shop' },
  { value: 'home_delivery', title: 'Delivery', caption: 'A rider brings it back home' },
]

// The wash day is set with the service; how it goes back to the customer comes right after.
const DROP_OFF_STEPS = ['Type', 'Customer', 'Service', 'Delivery', 'Review']
const PICKUP_STEPS = ['Type', 'Customer', 'Service', 'Delivery', 'Pickup', 'Review']

// A delivery is promised for a day, not a time: it counts as late once that day is over
// (after 8:00 PM, when the shop closes).
const DELIVERY_DAY_ENDS = 20


function TemporarySlotNote({ slots, need, first }) {
  // The first day (today) and its temporary slot are full: the order went to a later day.
  if (first && slots && first.date !== slots.date && !canBook(first, need)) {
    return (
      <Notice tone="neutral">
        {formatShortDate(fromDateKey(first.date))} is full, and so is its temporary slot, so this order is booked for {formatShortDate(fromDateKey(slots.date))}.
      </Notice>
    )
  }
  const extra = slots ? overflowFor(slots, need) : 0
  if (!extra) return null
  const next = formatShortDate(fromDateKey(nextDay(slots.date)))
  return (
    <Notice tone="neutral">
      This day is full: {extra} of {need} {need === 1 ? 'slot goes' : 'slots go'} to its <strong>temporary slot</strong>, held on {next} so the order is secured. If the
      day's work is done early, wash it that day; if not, it moves to {next}.
    </Notice>
  )
}

function Section({ title, children }) {
  return (
    <section className="flex flex-col gap-4">
      {title && <h3 className="text-base font-semibold text-navy">{title}</h3>}
      {children}
    </section>
  )
}

/**
 * X inside a field. With a saved customer selected it clears the whole
 * customer (start a new one); otherwise just that field.
 */
function ClearButton({ label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cx('mr-2 grid size-8 place-items-center rounded-full text-muted hover:bg-tint hover:text-navy', focusRing)}
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  )
}

function ReviewRow({ label, children }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right text-navy">{children}</dd>
    </div>
  )
}

export default function NewOrder() {
  const backTo = useBackTo('/')
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [step, setStep] = useState(1)
  const [reached, setReached] = useState(1) // furthest step opened; earlier ones can be clicked
  const type = params.get('type') === 'pickup' ? 'home_pickup' : 'drop_off'
  const isPickup = type === 'home_pickup'
  const STEPS = isPickup ? PICKUP_STEPS : DROP_OFF_STEPS
  const current = STEPS[step - 1]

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
  const [bulkyPicked, setBulkyPicked] = useState({}) // { comforter: 2 }
  const [discountPick, setDiscountPick] = useState(null) // { kind, idNumber }; null = not touched (loyalty is suggested)
  const [items, setItems] = useState([])
  const [clothesOpen, setClothesOpen] = useState(false)
  // Rebook: /orders/new?from=LT-1001 starts from that order.
  const fromId = params.get('from')
  const [rebookedFrom, setRebookedFrom] = useState('')
  const [preferredRider, setPreferredRider] = useState('')
  const prefilled = useRef(false)
  // Drop-off
  const [promiseDay, setPromiseDay] = useState(days[1].value)
  const [notes, setNotes] = useState('')
  // ?washDate=YYYY-MM-DD from the Dashboard's capacity card
  const [washDate, setWashDate] = useState(days.some((d) => d.value === params.get('washDate')) ? params.get('washDate') : days[0].value)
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
  // Bulky items priced per piece (comforters…): each takes its own washing slot.
  const bulky = bulkyFromSettings(bulkyPicked, settings.data ?? {})
  const pieces = bulkyCount(bulky)
  const clothesKg = isPickup ? null : roundKg(kg) ? kg : pieces ? 0 : kg // 0 kg = bulky items only
  const need = sessionsNeeded({ kg: isPickup ? null : roundKg(kg) ? kg : pieces ? 0 : null, bulky })
  const dayChoices = dayOptions(days, slots.data, need)
  const chosenDay = isPickup ? pickupDay : washDate
  useEffect(() => {
    const current = slots.data?.find((x) => x.date === chosenDay)
    if (!current || canBook(current, need)) return
    const free = slots.data.find((x) => canBook(x, need))
    if (free) (isPickup ? setPickupDay : setWashDate)(free.date)
  }, [slots.data, need, chosenDay, isPickup])
  // Home delivery: deliver the day after washing (rush: on its wash day). Shop pickup has no
  // schedule: the customer collects it any time once it's ready.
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
        setBulkyPicked(Object.fromEntries((old.bulky ?? []).map((b) => [b.id, b.qty])))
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

  // Discount: what staff picked, or the loyalty discount a returning customer has earned.
  const discountOptions = discountChoices(s ?? {}, { loyalty: Boolean(returning?.loyalty) })
  const discountKind = discountPick ? discountPick.kind : returning?.loyalty ? 'loyalty' : ''
  const discountChoice = discountOptions.find((c) => c.kind === discountKind) ?? null
  const discountId = discountPick?.idNumber ?? ''

  // Live price (rule 1: always from computePrice).
  const sessionPrice = s?.prices?.[service] ?? 0
  const price = computePrice({
    kg: clothesKg,
    bulky,
    sessionPrice,
    pickup: isPickup,
    delivery: deliveredHome,
    pickupFee: s?.pickupFee ?? 0,
    deliveryFee: s?.deliveryFee ?? 0,
    rush,
    rushFee: s?.rushFee ?? 0,
    discount: discountChoice && (!discountChoice.needsId || discountId.trim()) ? { kind: discountChoice.kind, percent: discountChoice.percent } : null,
  })
  const billableKg = roundKg(kg)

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
    if (!isPickup && !billableKg && !pieces) e.kg = 'Enter the weight, or add a bulky item.'
    if (discountChoice?.needsId && !discountId.trim()) e.discountId = 'Enter the ID number shown by the customer.'
    if (dayChoices.find((d) => d.value === chosenDay)?.disabled) e.day = 'Not enough washing slots on this day. Choose another.'
    if (!isPickup && deliveredHome && promiseDay < washDate) e.promise = "The delivery date can't be before the wash day."
    if ((isPickup || deliveredHome) && !address.trim()) e.address = isPickup ? 'Enter the pickup address.' : 'Enter the delivery address.'
    if ((isPickup || deliveredHome) && !riderId) e.riderId = 'Choose a rider.'
    if (!isPickup && paymentOption === 'pay_now' && method !== 'cash' && !reference.trim()) {
      e.reference = 'Enter the reference number.'
    }
    return e
  }

  /** Which step a field error belongs to. */
  function stepOf(key) {
    const at = (label) => STEPS.indexOf(label) + 1
    if (key === 'name' || key === 'mobile') return at('Customer')
    if (key === 'kg' || key === 'discountId') return at('Service')
    if (key === 'reference') return at('Review')
    if (key === 'day') return at(isPickup ? 'Pickup' : 'Service')
    if (key === 'address') return at(isPickup ? 'Customer' : 'Delivery')
    return at(isPickup ? 'Pickup' : 'Delivery') // promise, riderId
  }

  function goTo(n) {
    setStep(n)
    setReached((r) => Math.max(r, n))
    setFormError('')
  }

  /** Next: check only this step's fields. */
  function next() {
    const mine = Object.fromEntries(Object.entries(validate()).filter(([k]) => stepOf(k) === step))
    setErrors(mine)
    if (Object.keys(mine).length) return
    goTo(step + 1)
  }

  const dirty = Boolean(name.trim() || mobile.trim() || kg || address.trim() || notes.trim() || items.length)

  async function close() {
    if (busy) return
    if (dirty && !(await confirm({ title: 'Discard this order?', message: 'What you typed will be lost.', confirmLabel: 'Discard', tone: 'danger' }))) return
    // Back to the page underneath (or the Dashboard when opened directly).
    if (location.key !== 'default') navigate(-1)
    else navigate(backTo, { replace: true })
  }

  // Escape closes; the page behind doesn't scroll while the overlay is open.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (e.target?.getAttribute?.('aria-expanded') === 'true') return // Escape closes the name suggestions first
      if (document.querySelectorAll('[aria-modal="true"], [role="alertdialog"]').length > 1) return // a confirm is on top
      close()
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  })

  async function handleSubmit(ev) {
    ev.preventDefault()
    if (step < STEPS.length) return next() // Enter moves to the next step
    const e = validate()
    setErrors(e)
    setFormError('')
    if (Object.keys(e).length) {
      // Go back to the first step that needs fixing.
      setStep(Math.min(...Object.keys(e).map(stepOf)))
      setFormError('Please fix the highlighted fields.')
      return
    }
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
        bulky: bulkyPicked,
        discount: discountChoice ? { kind: discountChoice.kind, idNumber: discountId.trim() } : undefined,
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
        // Only a home delivery is scheduled; shop pickup is any time once it's ready.
        const promised = fromDateKey(promiseDay)
        promised.setHours(DELIVERY_DAY_ENDS, 0, 0, 0)
        order = await createOrder({
          ...base,
          kg: Number(kg) || 0,
          washDate,
          returnMethod,
          riderId: deliveredHome ? riderId : undefined,
          deliveryTo: deliveredHome ? { address: address.trim(), landmark: landmark.trim() } : undefined,
          promisedAt: deliveredHome ? promised.toISOString() : null,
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

  const riderOptions = (riders.data ?? []).map((r) => ({ value: r.id, label: r.name }))
  const riderName = riders.data?.find((x) => x.id === riderId)?.name
  const dayLabel = (key) => days.find((d) => d.value === key)?.label ?? key
  const methodLabel = PAYMENT_METHODS.find((m) => m.id === method)?.label
  const summary = [SERVICES[service].label, !isPickup && billableKg ? `${billableKg} kg` : null, pieces ? `${pieces} bulky ${pieces === 1 ? 'item' : 'items'}` : null, price.total == null ? 'price after weighing' : formatPeso(price.total)]
    .filter(Boolean)
    .join(' · ')
  const last = step === STEPS.length
  const submitLabel = busy
    ? 'Saving…'
    : isPickup
      ? 'Schedule pickup'
      : paymentOption === 'pay_now' && price.total != null
        ? `Collect ${formatPeso(price.total)} and create`
        : 'Create order'

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-navy/40 md:items-center md:p-6" role="presentation">
      <form
        onSubmit={handleSubmit}
        noValidate
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-order-title"
        className="flex h-full w-full flex-col bg-surface md:h-[min(720px,100%)] md:max-w-[760px] md:rounded-card md:shadow-2xl"
      >
        {/* Header: title, close, steps */}
        <header className="shrink-0 border-b border-line px-5 pt-4 pb-3 md:px-6">
          <div className="flex items-center justify-between gap-4">
            <h2 id="new-order-title" className="text-xl font-bold text-navy">
              {isPickup ? 'New home pickup' : 'New order'}
            </h2>
            <button type="button" onClick={close} aria-label="Close" className={cx('rounded-control p-2 text-muted hover:bg-tint hover:text-navy', focusRing)}>
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <ol className="mt-3 flex items-center gap-1.5" aria-label="Steps">
            {STEPS.map((label, i) => {
              const n = i + 1
              const done = n < step
              const current = n === step
              const canGo = n <= reached && !current
              return (
                <li key={label} className="flex min-w-0 flex-1 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canGo}
                    onClick={() => goTo(n)}
                    aria-current={current ? 'step' : undefined}
                    className={cx('flex min-w-0 items-center gap-1.5 rounded-control py-1 text-left disabled:cursor-default', canGo && 'hover:text-accent', focusRing)}
                  >
                    <span
                      className={cx(
                        'grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold',
                        current ? 'bg-accent text-white' : done ? 'bg-tint text-accent' : 'bg-[#EEF2F7] text-muted',
                      )}
                    >
                      {done ? <Check className="size-3.5" aria-hidden="true" /> : n}
                    </span>
                    <span className={cx('truncate text-[13px] max-sm:hidden', current ? 'font-semibold text-navy' : 'text-muted')}>{label}</span>
                  </button>
                  {n < STEPS.length && <span className="h-px min-w-2 flex-1 bg-line" aria-hidden="true" />}
                </li>
              )
            })}
          </ol>
        </header>

        {/* Body: the current step (only this part scrolls) */}
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 md:px-6">
          {rebookedFrom && step === 1 && <Notice tone="neutral">Rebooking from {rebookedFrom}. Check the details, then enter the weight and date.</Notice>}

          {current === 'Type' && (
            <>
              <Section title="Order type">
                <ChoiceCards label="To the shop" options={TYPES} value={type} onChange={switchType} />
              </Section>
            </>
          )}

          {current === 'Customer' && (
            <>
              <Section title="Customer">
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
                    end={name && <ClearButton label="Clear name" onClick={() => (returning ? clearCustomer() : setName(''))} />}
                  />
                  <Input
                    label="Mobile"
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    onBlur={() => isValidMobile(mobile) && setMobile(formatMobile(mobile))}
                    error={errors.mobile}
                    hint={mobileChanged ? `Their saved number ${formatMobile(returning.mobile)} will be updated.` : undefined}
                    end={mobile && <ClearButton label="Clear mobile number" onClick={() => (returning ? clearCustomer() : setMobile(''))} />}
                  />
                </div>
              </Section>
              {isPickup && (
                <Section title="Pickup address">
                  <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} placeholder="Street, barangay" />
                  <Input label="Landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Optional" />
                </Section>
              )}
            </>
          )}

          {current === 'Service' && (
            <>
              <Section title="Service">
                <ChoiceCards label="Service" options={serviceOptions} value={service} onChange={setService} />
                <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
                  {!isPickup && (
                    <Input
                      label={pieces ? 'Weight of clothes (kg), optional' : 'Weight (kg)'}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.1"
                      suffix="kg"
                      placeholder="0"
                      value={kg}
                      onChange={(e) => setKg(e.target.value)}
                      error={errors.kg}
                      data-autofocus
                    />
                  )}
                  <Checkbox checked={rush} onChange={setRush} className="sm:mb-0.5">
                    Rush (+{formatPeso(s?.rushFee ?? 0)})
                  </Checkbox>
                </div>
                {isPickup ? (
                  <p className="text-[13px] text-muted">Staff weigh it at the shop; the customer gets the amount by text.</p>
                ) : (
                  <>
                    <Select label="Wash day" value={washDate} onChange={(e) => setWashDate(e.target.value)} options={dayChoices} error={errors.day} />
                    <TemporarySlotNote slots={slots.data?.find((x) => x.date === washDate)} need={need} first={slots.data?.[0]} />
                  </>
                )}
              </Section>
              {s?.bulkyItems?.length > 0 && (
                <Section title="Bulky items">
                  <p className="-mt-2 text-[13px] text-muted">Comforters and other big pieces are washed on their own and priced per piece.</p>
                  <BulkyCounter items={s.bulkyItems} value={bulkyPicked} onChange={setBulkyPicked} />
                </Section>
              )}
              {discountOptions.length > 0 && (
                <Section title="Discount">
                  {returning?.loyalty && discountKind === 'loyalty' && (
                    <p className="-mt-2 text-[13px] text-muted">
                      {returning.name.split(' ')[0]} has {returning.completedOrders} finished orders, so the loyalty discount is applied. Change it below if another discount fits better.
                    </p>
                  )}
                  <DiscountPicker
                    settings={s}
                    loyalty={Boolean(returning?.loyalty)}
                    kind={discountKind}
                    idNumber={discountId}
                    onChange={setDiscountPick}
                    error={errors.discountId}
                  />
                </Section>
              )}
              <Section title="Notes">
                {clothesOpen || items.length > 0 ? (
                  <ClothesInput value={items} onChange={setItems} />
                ) : (
                  <TextButton className="self-start" onClick={() => setClothesOpen(true)}>
                    <Plus className="mr-1 size-4" aria-hidden="true" />
                    Add clothes list
                  </TextButton>
                )}
                <Input label="Staff note" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
              </Section>
            </>
          )}

          {current === 'Delivery' && (
            <>
              <Section title="Back to the customer">
                <ChoiceCards label="Back to the customer" options={RETURN_METHODS} value={returnMethod} onChange={setReturnMethod} />
                {!deliveredHome && <p className="text-[13px] text-muted">The customer can collect it any time once it's ready. They get a text when it is.</p>}
              </Section>
              {!isPickup && deliveredHome && (
                <Section title="Delivery details">
                  <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} placeholder="Street, barangay" />
                  <Input label="Landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Optional" />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                      label="Delivery date"
                      value={promiseDay}
                      onChange={(e) => setPromiseDay(e.target.value)}
                      options={days.filter((d) => d.value >= washDate)}
                      error={errors.promise}
                    />
                    <Select
                      label="Rider"
                      value={riderId}
                      onChange={(e) => setRiderId(e.target.value)}
                      error={errors.riderId}
                      placeholder={riders.data?.length ? undefined : 'No active riders'}
                      options={riderOptions}
                    />
                  </div>
                </Section>
              )}
            </>
          )}

          {current === 'Pickup' && (
            <Section title="Pickup">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select label="Pickup date" value={pickupDay} onChange={(e) => setPickupDay(e.target.value)} options={dayChoices} error={errors.day} />
                <div className="sm:col-span-2 empty:hidden">
                  <TemporarySlotNote slots={slots.data?.find((x) => x.date === pickupDay)} need={need} first={slots.data?.[0]} />
                </div>
                <Select
                  label="Rider"
                  value={riderId}
                  onChange={(e) => setRiderId(e.target.value)}
                  error={errors.riderId}
                  placeholder={riders.data?.length ? undefined : 'No active riders'}
                  options={riderOptions}
                />
              </div>
            </Section>
          )}

          {current === 'Review' && (
            <>
              <Section title="Review">
                <dl className="flex flex-col gap-2 rounded-control border border-line p-4">
                  <ReviewRow label="Customer">
                    {name.trim()} · {mobile}
                  </ReviewRow>
                  <ReviewRow label="Order type">
                    {isPickup ? 'Home pickup' : 'Drop-off'} → {deliveredHome ? 'Delivery' : 'Claim at shop'}
                  </ReviewRow>
                  {(isPickup || deliveredHome) && (
                    <ReviewRow label="Address">{[address.trim(), landmark.trim()].filter(Boolean).join(' · ')}</ReviewRow>
                  )}
                  {isPickup ? (
                    <ReviewRow label="Pickup">
                      {dayLabel(pickupDay)} · {riderName ?? 'No rider'}
                    </ReviewRow>
                  ) : (
                    <>
                      <ReviewRow label="Wash day">{dayLabel(washDate)}</ReviewRow>
                      {deliveredHome ? (
                        <ReviewRow label="Delivery">
                          {dayLabel(promiseDay)}
                          {riderName ? ` · ${riderName}` : ''}
                        </ReviewRow>
                      ) : (
                        <ReviewRow label="Pickup">Any time once it's ready</ReviewRow>
                      )}
                    </>
                  )}
                  {items.length > 0 && <ReviewRow label="Clothes">{items.reduce((n, i) => n + Number(i.qty || 0), 0)} items</ReviewRow>}
                </dl>
                <PriceLines price={price} service={service} sessionPrice={sessionPrice} />
              </Section>
              <Section title="Payment">
                {isPickup ? (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted">Paid after weighing at the shop</span>
                    <Badge tone="warning">Unpaid</Badge>
                  </div>
                ) : (
                  <>
                    <SegmentedControl label="Payment" options={options.map((o) => ({ value: o.id, label: o.label }))} value={paymentOption} onChange={setPaymentOption} />
                    {paymentOption === 'pay_now' && (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value)} options={PAYMENT_METHODS.map((m) => ({ value: m.id, label: m.label }))} />
                        {method !== 'cash' && <Input label="Reference number" value={reference} onChange={(e) => setReference(e.target.value)} error={errors.reference} />}
                      </div>
                    )}
                    <div className="flex justify-between border-t border-line pt-3 font-semibold text-navy">
                      <span>{paymentOption === 'pay_now' ? `Collect now${method ? ` · ${methodLabel}` : ''}` : 'Due later'}</span>
                      <span>{price.total == null ? '—' : formatPeso(price.total)}</span>
                    </div>
                  </>
                )}
              </Section>
            </>
          )}

          {formError && (
            <p role="alert" className="rounded-control bg-danger-bg px-3 py-2 text-sm text-danger-fg">
              {formError}
            </p>
          )}
        </div>

        {/* Footer: running summary + Back / Next */}
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line px-5 py-3 md:px-6">
          <p className="min-w-0 flex-1 truncate text-sm text-muted" aria-live="polite">
          </p>
          {step > 1 && (
            <Button variant="secondary" onClick={() => goTo(step - 1)} disabled={busy}>
              Back
            </Button>
          )}
          {last ? (
            <Button type="submit" disabled={busy || settings.loading} className="min-w-40">
              {submitLabel}
            </Button>
          ) : (
            <Button type="submit" className="min-w-28">
              Next
            </Button>
          )}
        </footer>
      </form>
    </div>
  )
}
