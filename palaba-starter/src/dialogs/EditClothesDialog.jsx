import { useState } from 'react'
import Modal from '../components/Modal.jsx'
import Button from '../components/Button.jsx'
import ClothesInput from '../components/ClothesInput.jsx'
import { setClothes } from '../api/index.js'
import { ErrorNotice, useSubmit } from './shared.jsx'

/** Add or correct the list of clothes. The price does not change. */
export default function EditClothesDialog({ order, onClose, onDone }) {
  const [items, setItems] = useState(order.items ?? [])
  const { busy, error, run } = useSubmit()

  function submit() {
    run(async () => {
      await setClothes(order.id, items)
      onDone(`Saved the list of clothes for ${order.id}.`)
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Clothes in ${order.id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            Save list
          </Button>
        </>
      }
    >
      <ClothesInput value={items} onChange={setItems} />
      <ErrorNotice error={error} />
    </Modal>
  )
}
