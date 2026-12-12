// Login sessions: a random token per signed-in device, kept in the `sessions` table.
import crypto from 'node:crypto'

const DAYS = 7

const toDateTime = (d) => d.toISOString().replace('T', ' ').replace('Z', '')

export function createSessionStore(db) {
  return {
    async create(userId, app) {
      const token = crypto.randomBytes(32).toString('hex')
      const now = new Date()
      const expires = new Date(now.getTime() + DAYS * 24 * 60 * 60 * 1000)
      await db.query('INSERT INTO sessions (token, user_id, app, created_at, expires_at) VALUES (?, ?, ?, ?, ?)', [
        token,
        userId,
        app,
        toDateTime(now),
        toDateTime(expires),
      ])
      return token
    },
    /** @returns {Promise<{ userId: string, app: string } | null>} */
    async find(token) {
      if (!/^[a-f0-9]{64}$/.test(token ?? '')) return null
      const [rows] = await db.query('SELECT user_id, app FROM sessions WHERE token = ? AND expires_at > ?', [token, toDateTime(new Date())])
      return rows[0] ? { userId: rows[0].user_id, app: rows[0].app } : null
    },
    async remove(token) {
      await db.query('DELETE FROM sessions WHERE token = ?', [token])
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
