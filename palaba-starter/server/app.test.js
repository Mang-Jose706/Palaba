// API tests with a mocked database: the repository and the session store are
// fakes in memory, so these run without MySQL. They check the HTTP layer
// (login, roles, status codes) and that every change is handed to the database.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import sample from '../src/test/sampleData.js'
import { createApp } from './app.js'
import { createEngine } from './engine.js'
import { createLoginLimiter } from './sessions.js'

const pw = (u) => [...sample.staff, ...sample.riders].find((x) => x.username === u).password

function fakeRepo() {
  const saves = []
  return {
    saves,
    failNext: false,
    async loadAll() {
      return structuredClone(sample)
    },
    async saveChanges(before, after) {
      if (this.failNext) {
        this.failNext = false
        throw Object.assign(new Error('connection lost'), { code: 'PROTOCOL_CONNECTION_LOST' })
      }
      saves.push({ before: structuredClone(before), after: structuredClone(after) })
    },
  }
}

function fakeSessions() {
  const map = new Map()
  let n = 0
  return {
    async create(userId, app) {
      const token = String(++n).padStart(64, '0')
      map.set(token, { userId, app })
      return token
    },
    async find(token) {
      return map.get(token) ?? null
    },
    async remove(token) {
      map.delete(token)
    },
    async removeForUser(userId) {
      for (const [t, s] of map) if (s.userId === userId) map.delete(t)
    },
  }
}

let server
let base
let repo

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

const login = async (username, app = 'staff') => (await call('POST', '/api/auth/login', { username, password: pw(username), app })).body.token

beforeAll(async () => {
  repo = fakeRepo()
  const engine = createEngine(repo)
  await engine.init()
  const app = createApp({ engine, sessions: fakeSessions(), limiter: createLoginLimiter({ max: 3 }), logger: {} })
  await new Promise((resolve) => {
    server = app.listen(0, resolve)
  })
  base = `http://127.0.0.1:${server.address().port}`
})

afterAll(() => server?.close())

beforeEach(() => {
  repo.saves.length = 0
})

describe('inventory', () => {
  it('needs a login; staff can use it, only the owner deletes', async () => {
    expect((await call('GET', '/api/supplies')).status).toBe(401)
    expect((await call('GET', '/api/supplies', undefined, await login('arnel', 'rider'))).status).toBe(403)
    const staff = await login('bea')
    const owner = await login('ana')
    const made = await call('POST', '/api/supplies', { name: 'Ariel', category: 'detergent', unit: 'kg', qty: 4, lowAt: 2 }, staff)
    expect(made.status).toBe(200)
    expect(repo.saves.at(-1).after.supplies).toHaveLength(1)
    const stock = await call('POST', `/api/supplies/${made.body.id}/stock`, { kind: 'used', qty: 3 }, staff)
    expect(stock.body).toMatchObject({ qty: 1, status: 'low' })
    expect((await call('POST', `/api/supplies/${made.body.id}/stock`, { kind: 'used', qty: 9 }, staff)).status).toBe(400)
    const log = await call('GET', `/api/supplies/${made.body.id}/log`, undefined, staff)
    expect(log.body[0]).toMatchObject({ kind: 'used', byName: expect.any(String) })
    expect((await call('DELETE', `/api/supplies/${made.body.id}`, undefined, staff)).status).toBe(403)
    expect((await call('DELETE', `/api/supplies/${made.body.id}`, undefined, owner)).status).toBe(200)
  })

  it('reports a machine problem and shows it in the summary', async () => {
    const staff = await login('bea')
    const m = await call('POST', '/api/machines', { name: 'Washer 1', kind: 'washer' }, staff)
    expect((await call('POST', `/api/machines/${m.body.id}/status`, { status: 'needs_repair' }, staff)).status).toBe(400)
    expect((await call('POST', `/api/machines/${m.body.id}/status`, { status: 'needs_repair', note: 'Leaks' }, staff)).status).toBe(200)
    const summary = await call('GET', '/api/inventory/summary', undefined, staff)
    expect(summary.body.brokenMachines).toHaveLength(1)
    expect((await call('DELETE', `/api/machines/${m.body.id}`, undefined, staff)).status).toBe(403)
  })
})

describe('profit report', () => {
  it('is for the owner only, and saves an expense with who recorded it', async () => {
    const staff = await login('bea')
    const owner = await login('ana')
    expect((await call('GET', '/api/profit', undefined, staff)).status).toBe(403)
    expect((await call('POST', '/api/expenses', { category: 'rent', amount: 100 }, staff)).status).toBe(403)
    expect((await call('POST', '/api/expenses', { category: 'rent', amount: 0 }, owner)).status).toBe(400)
    const made = await call('POST', '/api/expenses', { category: 'rent', amount: 3000, note: 'Dec' }, owner)
    expect(made.status).toBe(200)
    expect(repo.saves.at(-1).after.expenses).toHaveLength(1)
    const report = await call('GET', '/api/profit', undefined, owner)
    expect(report.body).toMatchObject({ expenses: 3000, periods: expect.any(Array) })
    expect((await call('GET', '/api/profit?frame=week', undefined, owner)).body).toMatchObject({ frame: 'week', expenses: 3000 })
    expect((await call('DELETE', `/api/expenses/${made.body.id}`, undefined, owner)).status).toBe(200)
  })
})

describe('login and roles', () => {
  it('refuses requests without a login', async () => {
    expect((await call('GET', '/api/orders')).status).toBe(401)
  })

  it('logs in with the right password and never returns it', async () => {
    const res = await call('POST', '/api/auth/login', { username: 'ana', password: pw('ana') })
    expect(res.status).toBe(200)
    expect(res.body.token).toMatch(/^\d{64}$/)
    expect(res.body.user).not.toHaveProperty('password')
  })

  it('blocks password guessing after 3 wrong tries (test limit)', async () => {
    for (let i = 0; i < 3; i++) expect((await call('POST', '/api/auth/login', { username: 'carlo', password: 'x' })).status).toBe(401)
    expect((await call('POST', '/api/auth/login', { username: 'carlo', password: pw('carlo') })).status).toBe(429)
  })

  it('owner-only routes refuse staff', async () => {
    const staff = await login('bea')
    expect((await call('GET', '/api/reports', undefined, staff)).status).toBe(403)
    expect((await call('PATCH', '/api/settings', { rushFee: 0 }, staff)).status).toBe(403)
    expect((await call('GET', '/api/reports', undefined, await login('ana'))).status).toBe(200)
  })

  it('riders see only their own trips', async () => {
    const rider = await login('arnel', 'rider')
    expect((await call('GET', '/api/orders', undefined, rider)).status).toBe(403)
    const day = await call('GET', '/api/rider/day', undefined, rider)
    expect(day.status).toBe(200)
    const other = sample.orders.find((o) => o.riderId && o.riderId !== 'r-01')
    if (other) expect((await call('GET', `/api/rider/trips/${other.id}`, undefined, rider)).status).toBeGreaterThanOrEqual(400)
  })

  it('logging out ends the session', async () => {
    const t = await login('bea')
    await call('POST', '/api/auth/logout', {}, t)
    expect((await call('GET', '/api/orders', undefined, t)).status).toBe(401)
  })
})

describe('changes go to the database', () => {
  it('a status change is saved once, with who made it', async () => {
    const staff = await login('bea')
    const o = sample.orders.find((x) => x.status === 'received' && x.kg)
    const res = await call('POST', `/api/orders/${o.id}/status`, { to: 'in_progress' }, staff)
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('in_progress')
    const saved = repo.saves.at(-1).after.orders.find((x) => x.id === o.id)
    expect(saved.status).toBe('in_progress')
    expect(saved.history.at(-1).by).toBe('u-02') // from the token, not from the request body
  })

  it('a broken business rule answers 400 and saves nothing', async () => {
    const staff = await login('bea')
    const o = sample.orders.find((x) => x.status === 'ready' && !x.payment)
    const res = await call('POST', `/api/orders/${o.id}/status`, { to: 'claimed' }, staff)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/paid in full/)
    expect(repo.saves.every((s) => JSON.stringify(s.before) === JSON.stringify(s.after))).toBe(true)
  })

  it('a database failure answers 500 and undoes the change in memory', async () => {
    const staff = await login('bea')
    const o = sample.orders.find((x) => x.status === 'received' && x.kg && x.id !== sample.orders.find((y) => y.status === 'received' && y.kg).id)
    repo.failNext = true
    const res = await call('POST', `/api/orders/${o.id}/status`, { to: 'in_progress' }, staff)
    expect(res.status).toBe(500)
    expect(res.body.error).not.toMatch(/connection lost/) // no internal details to the user
    const after = await call('GET', `/api/orders/${o.id}`, undefined, staff)
    expect(after.body.status).toBe('received')
  })

  it('the public tracking page needs no login and hides staff details', async () => {
    const o = sample.orders[0]
    const res = await call('GET', `/api/track/${o.trackingCode}`)
    expect(res.status).toBe(200)
    expect(JSON.stringify(res.body)).not.toMatch(/mobile|password|history/)
  })
  it('the customer can pin their location from the tracking link, a limited number of times', async () => {
    const o = sample.orders.find((x) => x.type === 'home_pickup' && x.status === 'pickup_scheduled')
    const ok = await call('PUT', `/api/track/${o.trackingCode}/pin`, { lat: 14.6, lng: 121, accuracy: 9 })
    expect(ok.status).toBe(200)
    expect((await call('GET', `/api/track/${o.trackingCode}`)).body.pin).toEqual({ canPin: true, pinned: true, by: 'customer' })
    expect((await call('PUT', `/api/track/${o.trackingCode}/pin`, { lat: 'x', lng: 121 })).status).toBe(400)
    for (let i = 0; i < 8; i++) await call('PUT', `/api/track/${o.trackingCode}/pin`, { lat: 14.6, lng: 121 })
    expect((await call('PUT', `/api/track/${o.trackingCode}/pin`, { lat: 14.6, lng: 121 })).status).toBe(429)
  })

  it('Track my order: order number + mobile opens tracking, with a limit on tries', async () => {
    const o = sample.orders.find((x) => x.id === 'LT-1047')
    const mobile = sample.customers.find((c) => c.id === o.customerId).mobile
    const ok = await call('POST', '/api/track/find', { orderId: 'lt-1047', mobile })
    expect(ok).toEqual({ status: 200, body: { code: o.trackingCode } })
    expect((await call('POST', '/api/track/find', { orderId: 'LT-1047', mobile: '09999999999' })).status).toBe(400)
    for (let i = 0; i < 8; i++) await call('POST', '/api/track/find', { orderId: 'LT-1047', mobile: '09999999999' })
    expect((await call('POST', '/api/track/find', { orderId: 'LT-1047', mobile })).status).toBe(429)
  })

  it('a rider can no longer share a live location', async () => {
    const rider = await login('jun', 'rider').catch(() => null)
    const res = await call('PUT', '/api/rider/trips/LT-1001/location', { lat: 1, lng: 1 }, rider)
    expect(res.status).toBe(404)
  })
})
