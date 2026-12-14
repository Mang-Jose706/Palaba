// Public "Track my order" page /track: the customer types their order number
// and mobile number and lands on their tracking page /t/:code. This is how
// customers reach tracking from a text, since texts can't carry links
// (Philippine networks drop texts with links). The address is printed on the
// claim slip, which also has a QR code.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PackageSearch } from 'lucide-react'
import AuthCard, { AuthError } from '../../components/AuthCard.jsx'
import Input from '../../components/Input.jsx'
import Button from '../../components/Button.jsx'
import { findTrackingCode } from '../../api/index.js'

export default function FindOrder() {
  const navigate = useNavigate()
  const [orderId, setOrderId] = useState('')
  const [mobile, setMobile] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { code } = await findTrackingCode({ orderId, mobile })
      navigate(`/t/${code}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard title="Track my order" subtitle="Use the order number on your claim slip or text, and your mobile number.">
      <form onSubmit={submit} noValidate className="flex w-full flex-col gap-4 text-left">
        <Input
          label="Order number"
          name="order"
          placeholder="e.g. LT-1047"
          autoCapitalize="characters"
          autoComplete="off"
          value={orderId}
          onChange={(e) => setOrderId(e.target.value)}
          icon={PackageSearch}
        />
        <Input
          label="Mobile number"
          name="mobile"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0917 123 4567"
          value={mobile}
          onChange={(e) => setMobile(e.target.value)}
        />
        <AuthError>{error}</AuthError>
        <Button type="submit" fullWidth disabled={busy} className="mt-1 min-h-12">
          {busy ? 'Finding your order…' : 'Track order'}
        </Button>
      </form>
    </AuthCard>
  )
}
