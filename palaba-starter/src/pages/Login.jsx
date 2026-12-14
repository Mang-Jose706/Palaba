import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Info, User } from 'lucide-react'
import AuthCard, { AuthError, PasswordInput } from '../components/AuthCard.jsx'
import Input from '../components/Input.jsx'
import Button from '../components/Button.jsx'
import { useAuth } from '../components/AuthProvider.jsx'
import useApiData from '../components/useApiData.js'
import { getSetupState } from '../api/index.js'
import { cx, focusRing } from '../components/cx.js'

export const linkClass = cx('rounded-sm font-semibold text-accent hover:underline', focusRing)

/** Each role's own screens. */
const homeFor = (user) => (user.role === 'rider' ? '/rider' : '/')

/** A page someone was sent away from goes back there only if their role may open it. */
function allowed(user, path) {
  if (!path) return false
  return user.role === 'rider' ? path.startsWith('/rider') : !path.startsWith('/rider')
}

/**
 * One log in for owner, staff and riders (/login). The server decides the role
 * from the account; each person then lands on their own screens.
 */
export default function Login() {
  const { user, loading, signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState(location.state?.username ?? '')
  // A one-time note (e.g. "Password changed") is shown once, then removed from
  // the tab's history so a refresh doesn't bring it back.
  const [message] = useState(location.state?.message ?? '')
  useEffect(() => {
    if (location.state?.message) navigate(location.pathname, { replace: true, state: { ...location.state, message: undefined } })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const setup = useApiData(() => getSetupState(), [])
  const from = location.state?.from?.pathname
  const destination = (u) => (allowed(u, from) ? from : homeFor(u))

  if (!loading && user) return <Navigate to={destination(user)} replace />

  async function handleSubmit(e) {
    e.preventDefault()
    if (!username.trim() || !password) {
      setError('Enter your username or mobile number, and your password.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const u = await signIn(username, password)
      navigate(destination(u), { replace: true })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <AuthCard
      bubbles
      title="Log in"
    >
      {setup.data && !setup.data.hasOwner && (
        <div className="mb-5 rounded-control bg-info-bg p-4 text-sm text-info-fg">
          <p className="font-semibold">New shop? Start here.</p>
          <p className="mt-0.5">There are no accounts yet. Create the owner account first, then add your staff and riders.</p>
          <Button to="/signup" fullWidth className="mt-3">
            Create the owner account
          </Button>
        </div>
      )}
      {message && (
        <p role="status" className="mb-4 rounded-control bg-success-bg px-3 py-2 text-sm text-success-fg">
          {message}
        </p>
      )}
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Username or mobile number"
          name="username"
          icon={User}
          placeholder="e.g. ana or 0917 123 4567"
          autoComplete="username"
          autoCapitalize="none"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          aria-invalid={error ? true : undefined}
        />
        <PasswordInput
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
        />
        <div className="-mt-2 flex flex-col items-end">
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-expanded={showHelp}
            aria-controls="forgot-help"
            className={cx('inline-flex min-h-control items-center rounded-control px-1 text-[13px] font-semibold text-accent hover:underline max-md:min-h-control-mobile', focusRing)}
          >
            Forgot password?
          </button>
          {showHelp && (
            <div id="forgot-help" className="flex w-full items-start gap-2 rounded-control bg-info-bg px-3 py-2 text-[13px] text-info-fg">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                Staff and riders: ask the owner to reset your password from Settings. Owner:{' '}
                <Link to="/forgot-password" state={{ username }} className={linkClass}>
                  reset with a code by text
                </Link>
                .
              </p>
            </div>
          )}
        </div>
        <AuthError>{error}</AuthError>
        <Button type="submit" fullWidth disabled={busy} className="mt-2 min-h-12">
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
        Customer?{' '}
        <Link to="/track" className={linkClass}>
          Track your order
        </Link>
      </p>
    </AuthCard>
  )
}

