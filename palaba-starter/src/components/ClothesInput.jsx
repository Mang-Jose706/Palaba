import { Plus } from 'lucide-react'
import Input from './Input.jsx'
import TextButton from './TextButton.jsx'
import { COMMON_CLOTHES } from '../utils/clothes.js'

const isCustom = (item) => item.custom || !COMMON_CLOTHES.includes(item.name)

/** Count common clothes, plus any other items typed by staff. */
export default function ClothesInput({ value, onChange }) {
  const others = value.filter(isCustom)
  const qtyOf = (name) => value.find((i) => !isCustom(i) && i.name === name)?.qty ?? ''

  function setCommon(name, qty) {
    const rest = value.filter((i) => isCustom(i) || i.name !== name)
    onChange(qty === '' ? rest : [...rest, { name, qty }])
  }
  const change = (item, patch) => onChange(value.map((i) => (i === item ? { ...i, custom: true, ...patch } : i)))

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COMMON_CLOTHES.map((name) => (
          <Input key={name} label={name} type="number" inputMode="numeric" min="0" step="1" value={qtyOf(name)} onChange={(e) => setCommon(name, e.target.value)} />
        ))}
      </div>
      {others.map((item, n) => (
        <div key={n} className="grid grid-cols-[minmax(0,1fr)_5rem_auto] items-end gap-3">
          <Input label="Other item" value={item.name} onChange={(e) => change(item, { name: e.target.value })} />
          <Input label="Pieces" type="number" inputMode="numeric" min="0" step="1" value={item.qty} onChange={(e) => change(item, { qty: e.target.value })} />
          <TextButton onClick={() => onChange(value.filter((i) => i !== item))} aria-label={`Remove ${item.name || 'item'}`}>
            Remove
          </TextButton>
        </div>
      ))}
      <TextButton className="self-start" onClick={() => onChange([...value, { name: '', qty: '1', custom: true }])}>
        <Plus className="mr-1 size-4" aria-hidden="true" />
        Add another item
      </TextButton>
    </div>
  )
}
