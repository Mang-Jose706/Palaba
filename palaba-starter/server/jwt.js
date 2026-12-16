// JSON Web Tokens (RFC 7519), HS256: header.payload.signature, each part
// base64url, the signature an HMAC-SHA256 of "header.payload" with the
// server's secret. Built on node:crypto (no extra package).
import crypto from 'node:crypto'

const b64url = (buf) => Buffer.from(buf).toString('base64url')
const json64 = (obj) => b64url(JSON.stringify(obj))
const HEADER = json64({ alg: 'HS256', typ: 'JWT' })

function signature(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url')
}

/** @param {object} payload  claims; `iat` is added, `exp` (seconds) should be set by the caller */
export function signJwt(payload, secret) {
  if (!secret) throw new Error('JWT secret missing')
  const body = json64({ iat: Math.floor(Date.now() / 1000), ...payload })
  const data = `${HEADER}.${body}`
  return `${data}.${signature(data, secret)}`
}

/**
 * The token's claims when the signature is right and it hasn't expired, else null.
 * @param {{ ignoreExpiry?: boolean, now?: number }} [opts]  now in seconds
 */
export function verifyJwt(token, secret, { ignoreExpiry = false, now = Math.floor(Date.now() / 1000) } = {}) {
  if (!secret || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [head, body, sig] = parts
  let header, claims
  try {
    header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8'))
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  // Only HS256: never trust the token to choose its own algorithm (e.g. "none").
  if (header?.alg !== 'HS256') return null
  const expected = Buffer.from(signature(`${head}.${body}`, secret))
  const given = Buffer.from(sig)
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null
  if (!ignoreExpiry && (typeof claims.exp !== 'number' || claims.exp <= now)) return null
  return claims
}
