// Dialogs for the Inventory page: supplies (add/edit, stock in/out, history)
// and machines (add/edit, report a problem, history).
import { useState } from 'react'
import Modal from '../components/Modal.jsx'
import Button from '../components/Button.jsx'
import Input from '../components/Input.jsx'
import Select from '../components/Select.jsx'
import Badge from '../components/Badge.jsx'
import useApiData from '../components/useApiData.js'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import {
  MACHINE_KINDS,
  MACHINE_STATUSES,
  SUPPLY_CATEGORIES,
  addMachine,
  addSupply,
  adjustStock,
  deleteMachine,
  deleteSupply,
  listMachineLog,
  listSupplyLog,
  setMachineStatus,
  updateMachine,
  updateSupply,
} from '../api/index.js'
import { formatDateTime } from '../utils/format.js'
import { ErrorNotice, useSubmit } from './shared.jsx'

const cancelAnd = (onClose, action) => (
  <>
    <Button variant="secondary" onClick={onClose}>
      Cancel
    </Button>
    {action}
  </>
)

// ── supplies ─────────────────────────────────────────────────────────

/** Add a supply, or edit one when `supply` has an id (the count changes through StockDialog). */
export function SupplyDialog({ supply = {}, isOwner, onClose, onDone }) {
  const isNew = !supply.id
  const [form, setForm] = useState({
    name: supply.name ?? '',
    category: supply.category ?? 'detergent',
    unit: supply.unit ?? '',
    qty: supply.qty ?? '',
    lowAt: supply.lowAt ?? '',
    perSession: supply.perSession || '',
  })
  const [errors, setErrors] = useState({})
  const { busy, error, run } = useSubmit()
  const confirm = useConfirm()
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  function submit(e) {
    e?.preventDefault()
    const errs = {}
    if (!form.name.trim()) errs.name = 'Enter the supply name.'
    if (!form.unit.trim()) errs.unit = 'Enter a unit, like kg, bottles or pcs.'
    if (isNew && (form.qty === '' || Number(form.qty) < 0)) errs.qty = 'Enter how many you have now (0 if none).'
    if (form.lowAt !== '' && Number(form.lowAt) < 0) errs.lowAt = 'Enter 0 or more.'
    if (form.perSession !== '' && Number(form.perSession) < 0) errs.perSession = 'Enter 0 or more.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    run(async () => {
      if (isNew) {
        await addSupply({ name: form.name, category: form.category, unit: form.unit, qty: form.qty, lowAt: form.lowAt || 0, perSession: form.perSession || 0 })
        onDone(`Added ${form.name.trim()}.`)
      } else {
        await updateSupply(supply.id, { name: form.name, category: form.category, unit: form.unit, lowAt: form.lowAt || 0, perSession: form.perSession || 0 })
        onDone(`Saved changes to ${form.name.trim()}.`)
      }
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'Add supply' : 'Edit supply'}
      footer={cancelAnd(onClose, <Button onClick={submit} disabled={busy}>{isNew ? 'Add supply' : 'Save changes'}</Button>)}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Supply name" placeholder="Ariel powder, Downy…" value={form.name} onChange={set('name')} error={errors.name} data-autofocus />
        <Select label="Category" value={form.category} onChange={set('category')} options={SUPPLY_CATEGORIES} />
        <Input label="Unit" placeholder="kg, bottles, pcs…" value={form.unit} onChange={set('unit')} error={errors.unit} />
        {isNew && (
          <Input label="In stock now" type="number" inputMode="decimal" min="0" step="any" value={form.qty} onChange={set('qty')} error={errors.qty} />
        )}
        <Input
          label="Running low at (optional)"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={form.lowAt}
          onChange={set('lowAt')}
          error={errors.lowAt}
          hint="You’ll see a warning when the stock is this much or less."
        />
        <Input
          label="Used per washing session (optional)"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          suffix={form.unit.trim() || undefined}
          value={form.perSession}
          onChange={set('perSession')}
          error={errors.perSession}
          hint="Taken off the stock by itself when staff start washing an order. One session is 7 kg of clothes, or one bulky item. Leave empty to count by hand."
        />
        <button type="submit" hidden />
      </form>
      <ErrorNotice error={error} />
      {!isNew && isOwner && (
        <Button
          variant="danger"
          onClick={async () => {
            const ok = await confirm({
              title: `Delete ${supply.name}?`,
              message: 'It leaves the list with its history. This can’t be undone.',
              confirmLabel: 'Delete supply',
              tone: 'danger',
            })
            if (ok)
              run(async () => {
                await deleteSupply(supply.id)
                onDone(`${supply.name} was deleted.`)
              })
          }}
        >
          Delete supply
        </Button>
      )}
    </Modal>
  )
}

const STOCK_MODES = {
  restock: { title: 'Add stock', field: 'How many did you add?', button: 'Add stock', note: 'Bought from, delivery…' },
  used: { title: 'Take from stock', field: 'How many did you use?', button: 'Take from stock', note: 'Used for, damaged…' },
  count: { title: 'Count the shelf', field: 'How many are on the shelf now?', button: 'Save count', note: 'Why the count changed (optional)' },
}

/** Restock, use, or count a supply. `mode` is restock | used | count. */
export function StockDialog({ supply, mode, onClose, onDone }) {
  const m = STOCK_MODES[mode]
  const [qty, setQty] = useState(mode === 'count' ? String(supply.qty) : '')
  const [note, setNote] = useState('')
  const [cost, setCost] = useState('')
  const [fieldError, setFieldError] = useState('')
  const { busy, error, run } = useSubmit()

  function submit(e) {
    e?.preventDefault()
    if (qty === '' || Number(qty) < 0) return setFieldError('Enter a number, 0 or more.')
    if (mode !== 'count' && Number(qty) === 0) return setFieldError('Enter an amount above 0.')
    setFieldError('')
    run(async () => {
      await adjustStock(supply.id, { kind: mode, qty, note, cost: mode === 'restock' ? cost : undefined })
      onDone(
        mode === 'restock' ? `Added ${qty} ${supply.unit} of ${supply.name}.` : mode === 'used' ? `Took ${qty} ${supply.unit} of ${supply.name}.` : `${supply.name} counted: ${qty} ${supply.unit}.`,
      )
    })
  }

  return (
    <Modal open onClose={onClose} title={`${m.title}: ${supply.name}`} footer={cancelAnd(onClose, <Button onClick={submit} disabled={busy}>{m.button}</Button>)}>
      <p className="text-sm text-muted">
        Now in stock: <strong className="text-navy">{supply.qty} {supply.unit}</strong>
      </p>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label={m.field} type="number" inputMode="decimal" min="0" step="any" suffix={supply.unit} value={qty} onChange={(e) => setQty(e.target.value)} error={fieldError} data-autofocus />
        {mode === 'restock' && (
          <Input
            label="Total cost (optional)"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            suffix="₱"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            hint="What you paid for all of it. It is added to your expenses in Reports."
          />
        )}
        <Input label="Note (optional)" placeholder={m.note} value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="submit" hidden />
      </form>
      <ErrorNotice error={error} />
    </Modal>
  )
}

const KIND_TEXT = { start: 'Added to the list', restock: 'Added', used: 'Used', count: 'Counted', auto: 'Washing used', return: 'Put back' }

export function SupplyHistoryDialog({ supply, onClose }) {
  const log = useApiData(() => listSupplyLog(supply.id), [supply.id])
  return (
    <Modal open onClose={onClose} title={`History: ${supply.name}`} size="lg">
      {log.loading && <p className="text-sm text-muted">Loading…</p>}
      {log.data?.length === 0 && <p className="text-sm text-muted">No changes yet.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {(log.data ?? []).map((l) => (
          <li key={l.id} className="flex items-start justify-between gap-4 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-navy">
                {KIND_TEXT[l.kind] ?? l.kind} {l.kind !== 'count' || l.change !== 0 ? `${l.change > 0 ? '+' : ''}${l.change} ${supply.unit}` : ''}
                <span className="font-normal text-muted"> → {l.qtyAfter} {supply.unit} left</span>
              </p>
              {l.note && <p className="text-muted">{l.note}</p>}
            </div>
            <p className="shrink-0 text-right text-[13px] text-muted">
              {formatDateTime(l.at)}
              {l.byName && <><br />{l.byName}</>}
            </p>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

// ── machines ─────────────────────────────────────────────────────────

/** Add a machine, or rename one when `machine` has an id. */
export function MachineDialog({ machine = {}, isOwner, onClose, onDone }) {
  const isNew = !machine.id
  const [form, setForm] = useState({ name: machine.name ?? '', kind: machine.kind ?? 'washer' })
  const [nameError, setNameError] = useState('')
  const { busy, error, run } = useSubmit()
  const confirm = useConfirm()

  function submit(e) {
    e?.preventDefault()
    if (!form.name.trim()) return setNameError('Enter the machine name, like “Washer 1”.')
    setNameError('')
    run(async () => {
      if (isNew) await addMachine(form)
      else await updateMachine(machine.id, form)
      onDone(isNew ? `Added ${form.name.trim()}.` : `Saved changes to ${form.name.trim()}.`)
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'Add machine' : 'Edit machine'}
      footer={cancelAnd(onClose, <Button onClick={submit} disabled={busy}>{isNew ? 'Add machine' : 'Save changes'}</Button>)}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Machine name" placeholder="Washer 1" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} error={nameError} data-autofocus />
        <Select label="Kind" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))} options={MACHINE_KINDS} />
        <button type="submit" hidden />
      </form>
      <ErrorNotice error={error} />
      {!isNew && isOwner && (
        <Button
          variant="danger"
          onClick={async () => {
            const ok = await confirm({
              title: `Delete ${machine.name}?`,
              message: 'It leaves the list with its repair history. This can’t be undone.',
              confirmLabel: 'Delete machine',
              tone: 'danger',
            })
            if (ok)
              run(async () => {
                await deleteMachine(machine.id)
                onDone(`${machine.name} was deleted.`)
              })
          }}
        >
          Delete machine
        </Button>
      )}
    </Modal>
  )
}

/** Report that a machine needs repair, is being repaired, or works again. `to` is the new state. */
export function MachineStatusDialog({ machine, to, onClose, onDone }) {
  const [note, setNote] = useState('')
  const [cost, setCost] = useState('')
  const [noteError, setNoteError] = useState('')
  const { busy, error, run } = useSubmit()
  const text = {
    needs_repair: { title: 'Report a problem', label: 'What is wrong?', placeholder: 'Won’t drain, makes a loud noise…', button: 'Mark as needs repair', done: 'needs repair' },
    under_repair: { title: 'Repair started', label: 'Who is fixing it? (optional)', placeholder: 'Technician name, expected date…', button: 'Mark as being repaired', done: 'being repaired' },
    working: { title: 'Machine is working again', label: 'What was done? (optional)', placeholder: 'Replaced the drain pump…', button: 'Mark as working', done: 'working again' },
  }[to]

  function submit(e) {
    e?.preventDefault()
    if (to === 'needs_repair' && !note.trim()) return setNoteError('Say what is wrong, so the repairer knows.')
    setNoteError('')
    run(async () => {
      await setMachineStatus(machine.id, { status: to, note, cost })
      onDone(`${machine.name} is marked as ${text.done}.`)
    })
  }

  return (
    <Modal open onClose={onClose} title={`${text.title}: ${machine.name}`} footer={cancelAnd(onClose, <Button onClick={submit} disabled={busy}>{text.button}</Button>)}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label={text.label} placeholder={text.placeholder} value={note} onChange={(e) => setNote(e.target.value)} error={noteError} data-autofocus />
        {to !== 'needs_repair' && (
          <Input
            label="Repair cost (optional)"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            suffix="₱"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            hint="Added to your expenses in Reports."
          />
        )}
        <button type="submit" hidden />
      </form>
      <ErrorNotice error={error} />
    </Modal>
  )
}

export function MachineHistoryDialog({ machine, onClose }) {
  const log = useApiData(() => listMachineLog(machine.id), [machine.id])
  return (
    <Modal open onClose={onClose} title={`History: ${machine.name}`} size="lg">
      {log.loading && <p className="text-sm text-muted">Loading…</p>}
      {log.data?.length === 0 && <p className="text-sm text-muted">No changes yet.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {(log.data ?? []).map((l) => (
          <li key={l.id} className="flex items-start justify-between gap-4 py-3 text-sm">
            <div className="min-w-0">
              <Badge tone={MACHINE_STATUSES[l.status]?.tone}>{MACHINE_STATUSES[l.status]?.label}</Badge>
              {l.note && <p className="mt-1 text-navy">{l.note}</p>}
            </div>
            <p className="shrink-0 text-right text-[13px] text-muted">
              {formatDateTime(l.at)}
              {l.byName && <><br />{l.byName}</>}
            </p>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
