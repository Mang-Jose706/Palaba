import { useState } from 'react'
import Modal from '../components/Modal.jsx'
import Button from '../components/Button.jsx'
import Input from '../components/Input.jsx'
import Select from '../components/Select.jsx'
import { EXPENSE_CATEGORIES, addExpense } from '../api/index.js'
import { toDateKey } from '../utils/format.js'
import { ErrorNotice, useSubmit } from './shared.jsx'

/** Owner: record money the shop spent (rent, electricity, salaries…). */
export default function ExpenseDialog({ onClose, onDone }) {
  const today = toDateKey(new Date())
  const [form, setForm] = useState({ category: 'rent', amount: '', date: today, note: '' })
  const [errors, setErrors] = useState({})
  const { busy, error, run } = useSubmit()
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  function submit(e) {
    e?.preventDefault()
    const errs = {}
    if (form.amount === '' || Number(form.amount) <= 0) errs.amount = 'Enter an amount above 0.'
    if (!form.date) errs.date = 'Choose the date.'
    else if (form.date > today) errs.date = 'The date can’t be in the future.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    run(async () => {
      await addExpense(form)
      onDone('Expense saved.')
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Add expense"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>Save expense</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Select label="What was it for?" value={form.category} onChange={set('category')} options={EXPENSE_CATEGORIES} />
        <Input label="Amount" type="number" inputMode="decimal" min="0" step="any" suffix="₱" value={form.amount} onChange={set('amount')} error={errors.amount} data-autofocus />
        <Input label="Date spent" type="date" max={today} value={form.date} onChange={set('date')} error={errors.date} />
        <Input label="Note (optional)" placeholder="December rent, Meralco bill…" value={form.note} onChange={set('note')} />
        <button type="submit" hidden />
      </form>
      <ErrorNotice error={error} />
    </Modal>
  )
}
