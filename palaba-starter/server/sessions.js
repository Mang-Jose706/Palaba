// Login sessions as JSON Web Tokens (server/jwt.js).
//
// Each login gets a signed JWT: { sub: user id, app: staff|rider, sid, iat, exp }.
// The server checks the signature and expiry on every request, then looks up the
// session id (`sid`) in the `sessions` table: logging out or turning an account
// off deletes that row, so the token stops working at once (a bare JWT can't be
// cancelled before it expires).
import crypto from 'node:crypto'
import { signJwt, verifyJwt } from './jwt.js'

const DAYS = 7

const toDateTime = (d) => d.toISOString().replace('T', ' ').replace('Z', '')

/**
 * @param {object} db  mysql pool
 * @param {{ secret: string }} opts  JWT_SECRET from server/.env
 */
export function createSessionStore(db, { secret } = {}) {
  if (!secret) throw new Error('JWT_SECRET missing')
  const claimsOf = (token, opts) => {
    const claims = verifyJwt(token, secret, opts)
    return claims && /^[a-f0-9]{64}$/.test(claims.sid ?? '') ? claims : null
  }
  return {
    async create(userId, app) {
      const sid = crypto.randomBytes(32).toString('hex')
      const now = new Date()
      const expires = new Date(now.getTime() + DAYS * 24 * 60 * 60 * 1000)
      await db.query('INSERT INTO sessions (token, user_id, app, created_at, expires_at) VALUES (?, ?, ?, ?, ?)', [
        sid,
        userId,
        app,
        toDateTime(now),
        toDateTime(expires),
      ])
      return signJwt({ sub: userId, app, sid, exp: Math.floor(expires.getTime() / 1000) }, secret)
    },
    /** @returns {Promise<{ userId: string, app: string } | null>} */
    async find(token) {
      const claims = claimsOf(token)
      if (!claims) return null
      const [rows] = await db.query('SELECT user_id, app FROM sessions WHERE token = ? AND expires_at > ?', [claims.sid, toDateTime(new Date())])
      const row = rows[0]
      // The token must belong to the session's user.
      return row && row.user_id === claims.sub ? { userId: row.user_id, app: row.app } : null
    },
    async remove(token) {
      const claims = claimsOf(token, { ignoreExpiry: true })
      if (claims) await db.query('DELETE FROM sessions WHERE token = ?', [claims.sid])
    },
    async removeForUser(userId) {
      await db.query('DELETE FROM sessions WHERE user_id = ?', [userId])
    },
  }
}

/** Slows down password guessing: at most 10 failed logins per username and address in 15 minutes. */
export function createLoginLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const fails = new Map()
  const key = (ip, username) => `${ip}|${String(username ?? '').trim().toLowerCase()}`
  return {
    check(ip, username) {
      const f = fails.get(key(ip, username))
      if (f && f.count >= max && Date.now() - f.first < windowMs) {
        throw Object.assign(new Error('Too many wrong tries. Wait 15 minutes, then try again.'), { status: 429 })
      }
    },
    fail(ip, username) {
      const k = key(ip, username)
      const f = fails.get(k)
      if (!f || Date.now() - f.first >= windowMs) fails.set(k, { count: 1, first: Date.now() })
      else f.count += 1
    },
    clear(ip, username) {
      fails.delete(key(ip, username))
    },
  }
}
