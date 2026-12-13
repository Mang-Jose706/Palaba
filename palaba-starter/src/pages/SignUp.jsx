import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AtSign, Phone, User } from 'lucide-react'
import AuthCard, { AuthError, PasswordInput } from '../components/AuthCard.jsx'
import Input from '../components/Input.jsx'
import Button from '../components/Button.jsx'
import { useAuth } from '../components/AuthProvider.jsx'
import { linkClass } from './Login.jsx'
import { getSetupState, signUp } from '../api/index.js'
import useApiData from '../components/useApiData.js'
import { formatMobile, isValidMobile } from '../utils/format.js'

/**
 * Create the owner account of a brand-new shop. This is the only sign-up:
 * once the shop has an owner, the owner creates staff and rider accounts in
 * Settings, and this page sends people to the log in.
 */
export default function SignUp() {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [form, setForm] = useState({ name: '', mobile: '', username: '', password: '', again: '' })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const setup = useApiData(() => getSetupState(), [])

  if (setup.loading) return null
  if (setup.data?.hasOwner && !busy) {
    return <Navigate to="/login" replace state={{ message: 'This shop already has an owner. Ask the owner to create your account.' }} />
  }

  function validate() {
    const e = {}
    if (!form.name.trim()) e.name = 'Enter your full name.'
    if (!isValidMobile(form.mobile)) e.mobile = 'Enter an 11-digit mobile number starting with 09.'
    if (!/^[a-z0-9._-]{3,}$/i.test(form.username.trim())) e.username = 'At least 3 letters or numbers, no spaces.'
    if (form.password.length < 6) e.password = 'At least 6 characters.'
    if (form.again !== form.password) e.again = 'The passwords don’t match.'
    return e
  }

  async function handleSubmit(ev) {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    setError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await signUp({ name: form.name, mobile: form.mobile, username: form.username, password: form.password })
      await signIn(form.username, form.password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <AuthCard
      bubbles
      title="Create the owner account"
      subtitle="You’re setting up a new shop. After this, you add your staff and riders in Settings."
      footer={
        <p>
          Already have an account?{' '}
          <Link to="/login" className={linkClass}>
            Log in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input label="Full name" icon={User} placeholder="Enter your full name" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} />
        <Input
          label="Mobile number"
          icon={Phone}
          type="tel"
          inputMode="tel"
          placeholder="0917 555 0142"
          autoComplete="tel"
          value={form.mobile}
          onChange={set('mobile')}
          onBlur={() => isValidMobile(form.mobile) && setForm((f) => ({ ...f, mobile: formatMobile(f.mobile) }))}
          error={errors.mobile}
          hint="Also used to log in and to text you a code if you forget your password."
        />
        <Input
          label="Username"
          icon={AtSign}
          placeholder="Choose a username"
          autoComplete="username"
          autoCapitalize="none"
          value={form.username}
          onChange={set('username')}
          error={errors.username}
        />
        <PasswordInput
          placeholder="At least 6 characters"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={errors.password}
        />
        <PasswordInput
          label="Confirm password"
          placeholder="Enter your password again"
          autoComplete="new-password"
          value={form.again}
          onChange={set('again')}
          error={errors.again}
        />

        <AuthError>{error}</AuthError>
        <Button type="submit" fullWidth disabled={busy} className="mt-2 min-h-12">
          {busy ? 'Creating account…' : 'Create owner account'}
        </Button>
      </form>
    </AuthCard>
  )
}
