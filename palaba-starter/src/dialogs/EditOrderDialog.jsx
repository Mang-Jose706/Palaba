import { useState } from 'react'
import Modal from '../components/Modal.jsx'
import Button from '../components/Button.jsx'
import ChoiceCards from '../components/ChoiceCards.jsx'
import Input from '../components/Input.jsx'
import Checkbox from '../components/Checkbox.jsx'
import Notice from '../components/Notice.jsx'
import PriceLines from '../components/PriceLines.jsx'
import useApiData from '../components/useApiData.js'
import { editOrder, getCustomer, getSettings } from '../api/index.js'
import DiscountPicker from '../components/DiscountPicker.jsx'
import { canWeigh } from '../utils/orderRules.js'
import { SERVICES, discountChoices, formatPeso, orderPrice, ratesFromSettings, roundKg, bulkyCount, bulkyFromSettings } from '../utils/pricing.js'
import BulkyCounter from '../components/BulkyCounter.jsx'
import { ErrorNotice, useSubmit } from './shared.jsx'

/**
 * Fix a mistake on a received, unpaid order: service, weight, bags.
 * Price is recomputed with computePrice (via orderPrice).
 */
export default function EditOrderDialog({ order, user, onClose, onDone }) {
  const settings = useApiData(() => getSettings(), [])
  const customer = useApiData(() => getCustomer(order.customerId), [order.customerId])
  const [service, setService] = useState(order.service)
  const [kg, setKg] = useState(order.kg != null ? String(order.kg) : '')
  const [bags, setBags] = useState(String(order.bags ?? 1))
  const [rush, setRush] = useState(Boolean(order.rush))
  const [bulkyPicked, setBulkyPicked] = useState(() => Object.fromEntries((order.bulky ?? []).map((b) => [b.id, b.qty])))
  const [discountPick, setDiscountPick] = useState({ kind: order.discount?.kind ?? '', idNumber: order.discount?.idNumber ?? '' })
  const { busy, error, run } = useSubmit()
  const weighable = canWeigh(order)

  const rates = service === order.service || !settings.data ? order.rates : ratesFromSettings(service, settings.data)
  const rushFee = rush && !order.rush ? settings.data?.rushFee ?? 0 : rates?.rushFee ?? 0
  const bulky = settings.data ? bulkyFromSettings(bulkyPicked, settings.data) : order.bulky ?? []
  const kgValue = weighable ? (roundKg(kg) ? Number(kg) : kg !== '' && Number(kg) === 0 ? 0 : null) : order.kg
  // The discount the order already has keeps its percent; a newly picked one uses today's Settings.
  const loyalty = Boolean(customer.data?.loyalty) || order.discount?.kind === 'loyalty'
  const discountOptions = settings.data ? discountChoices(settings.data, { loyalty }) : []
  const picked = discountOptions.find((c) => c.kind === discountPick.kind) ?? (order.discount?.kind === discountPick.kind ? { kind: order.discount.kind, percent: order.discount.percent } : null)
  const discount = picked ? { kind: picked.kind, percent: order.discount?.kind === picked.kind ? order.discount.percent : picked.percent } : null
  const preview = orderPrice({ ...order, service, rush, bulky, rates: { ...rates, rushFee }, kg: kgValue, discount })

  function submit() {
    run(async () => {
      await editOrder(order.id, { service, kg: weighable ? kg : undefined, bags, rush, bulky: bulkyPicked, discount: picked ? { kind: picked.kind, idNumber: discountPick.idNumber } : null, userId: user?.id })
      onDone(`Saved changes to ${order.id}.`)
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${order.id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || (weighable && kg !== '' && !roundKg(kg) && !(Number(kg) === 0 && bulkyCount(bulky) > 0))}>
            Save changes
          </Button>
        </>
      }
    >
      <ChoiceCards
        label="Service"
        value={service}
        onChange={setService}
        options={Object.values(SERVICES).map((s) => ({
          value: s.id,
          title: s.label,
          caption: `${formatPeso(s.id === order.service ? order.rates?.sessionPrice : settings.data?.prices?.[s.id])} per session`,
        }))}
      />
      <div className="grid grid-cols-2 gap-4">
        {weighable ? (
          <Input label="Weight (kg)" type="number" inputMode="decimal" min="0" step="0.1" suffix="kg" value={kg} onChange={(e) => setKg(e.target.value)} />
        ) : (
          <Input label="Weight (kg)" value={order.kg != null ? `${order.kg} kg` : 'Not weighed'} readOnly disabled />
        )}
        <Input label="Bags" type="number" inputMode="numeric" min="1" value={bags} onChange={(e) => setBags(e.target.value)} />
      </div>
      <Checkbox checked={rush} onChange={setRush}>
        Rush laundry
      </Checkbox>
      {settings.data?.bulkyItems?.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-navy">Bulky items</span>
          <BulkyCounter items={settings.data.bulkyItems} value={bulkyPicked} onChange={setBulkyPicked} />
        </div>
      )}
      {settings.data && (
        <DiscountPicker
          settings={{ ...settings.data, discounts: { ...settings.data.discounts, ...(order.discount ? { [order.discount.kind === 'loyalty' ? 'loyaltyPercent' : order.discount.kind]: order.discount.percent } : {}) } }}
          loyalty={loyalty}
          kind={picked?.kind ?? ''}
          idNumber={discountPick.idNumber}
          onChange={setDiscountPick}
        />
      )}
      <PriceLines price={preview} service={service} sessionPrice={rates?.sessionPrice ?? 0} />
      <ErrorNotice error={error} />
    </Modal>
  )
}
