// Data masking for logs: personal data and secrets never reach the server log
// in full. Used by the server's logger (server/index.js) for every log line, and
// by the SMS log lines.

/** 09171234501 → 0917***4501 (also +63 / 63 forms and spaced or dashed numbers). */
export function maskMobile(mobile) {
  const digits = String(mobile ?? '').replace(/\D/g, '')
  if (digits.length < 7) return '***'
  return `${digits.slice(0, 4)}***${digits.slice(-4)}`
}

/** juan.delacruz@mail.com → j***@mail.com */
export function maskEmail(email) {
  const [name, domain] = String(email).split('@')
  return `${name.slice(0, 1)}***@${domain}`
}

const MOBILE = /(?:\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}/g
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]*/g
const BCRYPT = /\$2[aby]?\$\d{2}\$[./A-Za-z0-9]{53}/g
// A tracking code opens that customer's page: keep 2 characters.
const TRACKING = /(\/t\/|\/api\/track\/)([a-z0-9]{6,})/gi
const SECRET_FIELD = /("?(?:password|password_hash|token|apikey|api_key|secret|code)"?\s*[:=]\s*"?)([^"\s,&}]+)/gi

/** Mask every mobile number, email, JWT, password hash, tracking code and secret field in a text. */
export function maskText(text) {
  return String(text)
    .replace(JWT, '[token]')
    .replace(BCRYPT, '[hash]')
    .replace(SECRET_FIELD, (_, key) => `${key}***`)
    .replace(EMAIL, (e) => maskEmail(e))
    .replace(MOBILE, (m) => maskMobile(m))
    .replace(TRACKING, (_, path, code) => `${path}${code.slice(0, 2)}****`)
}

/** Any log argument → masked text (errors keep their message and stack). */
export function maskLogArg(arg) {
  if (typeof arg === 'string') return maskText(arg)
  if (arg instanceof Error) {
    // Database errors carry the SQL, which can hold customer values.
    const extra = arg.sqlMessage ? ` (${arg.sqlMessage})` : ''
    return maskText(`${arg.stack ?? arg.message}${extra}`)
  }
  if (arg && typeof arg === 'object') {
    try {
      return maskText(JSON.stringify(arg))
    } catch {
      return '[object]'
    }
  }
  return arg
}
