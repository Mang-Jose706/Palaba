import Input from './Input.jsx'
import Select from './Select.jsx'
import { discountChoices } from '../utils/pricing.js'

/**
 * Pick a discount for an order: none, or one of the discounts the owner turned on.
 * Student, senior and PWD ask for the ID number; loyalty is offered only to a customer who earned it.
 *
 * @param {{ settings: object, loyalty?: boolean, kind: string, idNumber: string, onChange: (next: { kind: string, idNumber: string }) => void, error?: string }} props
 */
export default function DiscountPicker({ settings, loyalty = false, kind, idNumber, onChange, error, className }) {
  const choices = discountChoices(settings ?? {}, { loyalty })
  // Nothing to choose: keep the form short.
  if (choices.length === 0) return null
  const picked = choices.find((c) => c.kind === kind)
  return (
    <div className={className}>
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <Select
          label="Discount"
          value={picked ? picked.kind : ''}
          onChange={(e) => onChange({ kind: e.target.value, idNumber })}
          options={[{ value: '', label: 'No discount' }, ...choices.map((c) => ({ value: c.kind, label: `${c.label} (${c.percent}% off)` }))]}
          hint={picked ? 'Taken off the laundry and bulky items, not the fees.' : undefined}
        />
        {picked?.needsId && (
          <Input
            label={picked.idLabel}
            value={idNumber}
            onChange={(e) => onChange({ kind: picked.kind, idNumber: e.target.value })}
            error={error}
            placeholder="Check the ID, then type its number"
          />
        )}
      </div>
    </div>
  )
}
