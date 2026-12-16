import { describe, expect, it } from 'vitest'
import { signJwt, verifyJwt } from './jwt.js'
import { createSessionStore } from './sessions.js'

const SECRET = 'test-secret-that-is-long-enough-for-hs256-signing'
const later = () => Math.floor(Date.now() / 1000) + 3600

describe('JWT (HS256)', () => {
  it('signs and verifies: three base64url parts, claims come back', () => {
    const token = signJwt({ sub: 'u-01', app: 'staff', exp: later() }, SECRET)
    expect(token.split('.')).toHaveLength(3)
    expect(verifyJwt(token, SECRET)).toMatchObject({ sub: 'u-01', app: 'staff' })
  })

  it('rejects a changed payload, a wrong secret, "alg: none" and an expired token', () => {
    const token = signJwt({ sub: 'u-02', exp: later() }, SECRET)
    const [h, , s] = token.split('.')
    const forged = `${h}.${Buffer.from(JSON.stringify({ sub: 'u-01', exp: later() })).toString('base64url')}.${s}`
    expect(verifyJwt(forged, SECRET)).toBeNull()
    expect(verifyJwt(token, 'another-secret-another-secret-123456')).toBeNull()
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${token.split('.')[1]}.`
    expect(verifyJwt(none, SECRET)).toBeNull()
    const old = signJwt({ sub: 'u-01', exp: Math.floor(Date.now() / 1000) - 5 }, SECRET)
    expect(verifyJwt(old, SECRET)).toBeNull()
    expect(verifyJwt(old, SECRET, { ignoreExpiry: true })).toMatchObject({ sub: 'u-01' })
  })
})

/** A tiny stand-in for the `sessions` table. */
function fakeDb() {
  const rows = new Map()
  return {
    rows,
    async query(sql, params) {
      if (sql.startsWith('INSERT INTO sessions')) {
        const [token, user_id, app] = params
        rows.set(token, { user_id, app })
        return [{}]
      }
      if (sql.startsWith('SELECT')) return [rows.has(params[0]) ? [rows.get(params[0])] : []]
      if (sql.includes('WHERE token')) rows.delete(params[0])
      if (sql.includes('WHERE user_id')) for (const [k, v] of rows) if (v.user_id === params[0]) rows.delete(k)
      return [{}]
    },
  }
}

describe('login sessions use JWTs that can still be cancelled', () => {
  it('a login token is a JWT for that user; logout or turning the account off ends it at once', async () => {
    const db = fakeDb()
    const store = createSessionStore(db, { secret: SECRET })
    const token = await store.create('u-02', 'staff')
    expect(verifyJwt(token, SECRET)).toMatchObject({ sub: 'u-02', app: 'staff' })
    expect(await store.find(token)).toEqual({ userId: 'u-02', app: 'staff' })

    await store.remove(token)
    expect(await store.find(token)).toBeNull() // logged out: the signature alone is not enough

    const again = await store.create('u-02', 'staff')
    await store.removeForUser('u-02')
    expect(await store.find(again)).toBeNull() // account turned off
  })

  it('refuses tokens signed with another secret, and needs a secret to start', async () => {
    const db = fakeDb()
    const store = createSessionStore(db, { secret: SECRET })
    const token = await store.create('u-01', 'staff')
    const other = createSessionStore(db, { secret: 'a-different-secret-a-different-secret' })
    expect(await other.find(token)).toBeNull()
    expect(() => createSessionStore(db, {})).toThrow(/JWT_SECRET/)
  })
})
