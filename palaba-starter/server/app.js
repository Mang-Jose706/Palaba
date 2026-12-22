// Palaba REST API (Express). Every route:
//   1. checks who is calling (login token) and their role,
//   2. runs the business rules in src/api inside engine.transact (all or nothing),
//   3. answers JSON, or { error } with a status code.
//
// Who may call what:
//   public  – no login (sign in/up, password reset, customer tracking page)
//   any     – any signed-in account
//   staff   – owner or staff
//   owner   – owner only (settings, staff accounts, reports)
//   rider   – riders, and only for trips assigned to them

import express from 'express'
import * as api from '../src/api/index.js'
import { paidPaymentFromEvent } from './paymongo.js'

const ROLE_OK = {
  any: () => true,
  staff: (u) => u.role === 'owner' || u.role === 'staff',
  owner: (u) => u.role === 'owner',
  rider: (u) => u.role === 'rider',
}

function publicUser(u) {
  if (!u) return null
  // eslint-disable-next-line no-unused-vars
  const { password, reset, resetSentAt, ...rest } = u
  return rest
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** Business-rule errors are the user's to fix (400); missing records are 404. */
function statusFor(err) {
  if (err.status) return err.status
  if (/not found/i.test(err.message)) return 404
  if (err.code || err.errno || err.sqlMessage) return 500 // database
  return 400
}

/**
 * @param {{ engine, sessions, limiter, logger?, paymongo?, publicUrl? }} deps
 *   `paymongo` = server/paymongo.js client (online payment); `publicUrl` = the app's public address.
 */
export function createApp({ engine, sessions, limiter, logger = console, paymongo = null, publicUrl = null }) {
  const app = express()
  app.disable('x-powered-by')
  // Behind a tunnel or hosting proxy on this machine: use the visitor's address (login limit).
  app.set('trust proxy', 'loopback')

  // ── PayMongo webhook (public, signed) ──────────────────────────────
  // Registered BEFORE the JSON parser: the signature is over the raw body.
  // Only this signed call from PayMongo can mark an order paid online.
  app.post('/api/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    if (!paymongo?.enabled) return res.status(503).json({ error: 'Online payment is not set up.' })
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    if (!paymongo.verifySignature(raw, req.get('paymongo-signature'))) {
      logger.error?.('[payments] webhook refused: bad signature')
      return res.status(400).json({ error: 'Bad signature' })
    }
    let event
    try {
      event = JSON.parse(raw.toString('utf8'))
    } catch {
      return res.status(400).json({ error: 'Bad JSON' })
    }
    const paid = paidPaymentFromEvent(event)
    if (!paid) return res.json({ ok: true, ignored: event?.data?.attributes?.type ?? 'unknown event' })
    try {
      const result = await engine.transact(() =>
        api.recordOnlinePayment(paid.orderId, { method: paid.method, reference: paid.paymentId, amount: paid.amount, checkoutId: paid.checkoutId }),
      )
      logger.info?.(`[payments] ${paid.orderId} ${paid.method} ₱${paid.amount}: ${result.recorded ? 'recorded' : result.reason}`)
      res.json({ ok: true, ...result })
    } catch (err) {
      if (/not found/i.test(err.message)) {
        // Answer 200 so PayMongo stops retrying; the payment stays visible in PayMongo's dashboard.
        logger.error?.(`[payments] webhook for unknown order ${paid.orderId} (${paid.paymentId})`)
        return res.json({ ok: true, ignored: 'unknown order' })
      }
      logger.error?.('[payments] webhook failed:', err)
      res.status(500).json({ error: 'Try again' }) // PayMongo retries
    }
  })

  // Payment simulator pages (only when it stands in for PayMongo).
  if (paymongo?.router) app.use(paymongo.router)

  app.use(express.json({ limit: '200kb' }))

  // Request log: method, path, status, time. Never logs bodies (passwords).
  app.use((req, res, next) => {
    const start = Date.now()
    res.on('finish', () => logger.info?.(`${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${Date.now() - start}ms`))
    next()
  })

  // Who is calling: "Authorization: Bearer <token>" → req.user
  async function identify(req) {
    const token = (req.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) return null
    const session = await sessions.find(token)
    if (!session) return null
    const data = engine.data()
    const user = [...data.staff, ...data.riders].find((u) => u.id === session.userId)
    // A turned-off, pending or deleted account is signed out.
    if (!user || !user.active || user.pending) return null
    req.token = token
    return user
  }

  /**
   * Register a route.
   * @param {'get'|'post'|'patch'|'put'|'delete'} method
   * @param {string} path
   * @param {'public'|'any'|'staff'|'owner'|'rider'} role
   * @param {(req) => Promise<any>} handler  runs inside a transaction
   */
  function route(method, path, role, handler, opts = {}) {
    app[method](path, async (req, res) => {
      try {
        if (role !== 'public') {
          req.user = await identify(req)
          if (!req.user) throw new HttpError(401, 'Please log in again.')
          if (!ROLE_OK[role](req.user)) throw new HttpError(403, 'Your account can’t do this.')
        }
        const result = await engine.transact(() => handler(req, res))
        if (!res.headersSent) res.json(result ?? null)
      } catch (err) {
        const status = statusFor(err)
        if (status >= 500) logger.error?.(`[error] ${method.toUpperCase()} ${path}:`, err)
        res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server. Try again.' : err.message })
      }
    })
  }

  const id = (req) => req.params.id
  const pinTries = new Map() // tracking code → times the pin was changed
  const findTries = new Map() // visitor address → times they looked up an order
  const me = (req) => req.user.id
  const list = (v) => (v == null || v === '' ? undefined : String(v).split(','))

  // ── health ─────────────────────────────────────────────────────────
  app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }))

  // ── auth (public) ──────────────────────────────────────────────────
  app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body ?? {}
    try {
      limiter.check(req.ip, username)
      // One log in for every role: the account decides the role.
      const user = await engine.transact(() => api.signIn(username, password))
      limiter.clear(req.ip, username)
      const token = await sessions.create(user.id, user.role === 'rider' ? 'rider' : 'staff')
      res.json({ user, token })
    } catch (err) {
      if (!err.status && /^wrong username/i.test(err.message)) limiter.fail(req.ip, username)
      const status = statusFor(err) === 400 ? 401 : statusFor(err)
      if (status >= 500) logger.error?.('[error] login:', err)
      res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server. Try again.' : err.message })
    }
  })
  // Only while the shop has no owner: creates the owner. Staff and riders are added by the owner.
  route('post', '/api/auth/signup', 'public', (req) => api.signUp(req.body ?? {}))
  route('get', '/api/setup', 'public', () => api.getSetupState())
  // `login` = username or mobile number (`username` still accepted)
  route('post', '/api/auth/password-reset', 'public', (req) => api.requestPasswordReset(req.body?.login ?? req.body?.username))
  route('post', '/api/auth/password-reset/confirm', 'public', (req) =>
    api.resetPasswordWithCode(req.body?.login ?? req.body?.username, { code: req.body?.code, next: req.body?.next }),
  )

  // ── auth (signed in) ───────────────────────────────────────────────
  route('get', '/api/auth/me', 'any', (req) => publicUser(req.user))
  route(
    'post',
    '/api/auth/logout',
    'any',
    async (req) => {
      await sessions.remove(req.token)
      return null
    },
  )

  // ── customer tracking page (public) ────────────────────────────────
  route('get', '/api/track/:code', 'public', (req) => api.getOrderByTrackingCode(req.params.code))
  // The customer pins their exact spot (GPS, then drag to fix).
  route('put', '/api/track/:code/pin', 'public', (req) => {
    // Public write: at most 10 pin changes per tracking link per hour.
    const now = Date.now()
    const recent = (pinTries.get(req.params.code) ?? []).filter((t) => now - t < 60 * 60 * 1000)
    if (recent.length >= 10) throw new HttpError(429, 'Too many changes. Try again later.')
    pinTries.set(req.params.code, [...recent, now])
    return api.pinLocationByTrackingCode(req.params.code, req.body ?? {})
  })
  route('get', '/api/shop-contact', 'public', () => api.getShopContact())
  // "Track my order": order number + mobile → tracking code. Limited per visitor so numbers can't be guessed.
  route('post', '/api/track/find', 'public', (req) => {
    const now = Date.now()
    const recent = (findTries.get(req.ip) ?? []).filter((t) => now - t < 15 * 60 * 1000)
    if (recent.length >= 10) throw new HttpError(429, 'Too many tries. Wait 15 minutes, or call the shop.')
    findTries.set(req.ip, [...recent, now])
    return api.findTrackingCode(req.body ?? {})
  })

  // Customer taps "Pay online" on the tracking page: a PayMongo checkout for the
  // order's exact total (the same link is reused while the total is unchanged).
  app.post('/api/track/:code/pay', async (req, res) => {
    try {
      if (!paymongo?.enabled) throw new HttpError(503, 'Online payment is not available. Pay at the shop or to the rider.')
      const o = await engine.transact(() => api.getOnlinePayableOrder(req.params.code))
      if (o.checkout?.url && o.checkout.amount === o.total) return res.json({ url: o.checkout.url })
      const base = publicUrl || `${req.protocol}://${req.get('host')}`
      const checkout = await paymongo.createCheckout({
        orderId: o.id,
        amount: o.total,
        description: `Laundry order ${o.id}`,
        successUrl: `${base}/t/${o.trackingCode}?paid=1`,
        cancelUrl: `${base}/t/${o.trackingCode}`,
      })
      await engine.transact(() => api.saveOnlineCheckout(o.id, { ...checkout, amount: o.total }))
      res.json({ url: checkout.url })
    } catch (err) {
      const status = statusFor(err)
      logger.error?.('[payments] checkout:', err.message)
      res.status(status).json({ error: status >= 500 && status !== 502 && status !== 503 ? 'Something went wrong on the server. Try again.' : err.message })
    }
  })

  // ── orders (owner + staff) ─────────────────────────────────────────
  route('get', '/api/orders', 'staff', (req) =>
    api.listOrders({ status: list(req.query.status), type: req.query.type, customerId: req.query.customerId, search: req.query.search }),
  )
  route('post', '/api/orders', 'staff', (req) => api.createOrder({ ...req.body, by: me(req) }))
  route('get', '/api/orders/:id', 'staff', (req) => api.getOrder(id(req)))
  route('patch', '/api/orders/:id', 'staff', (req) => api.updateOrder(id(req), req.body ?? {}))
  route('put', '/api/orders/:id/details', 'staff', (req) => api.editOrder(id(req), { ...req.body, userId: me(req) }))
  route('put', '/api/orders/:id/clothes', 'staff', (req) => api.setClothes(id(req), req.body?.items ?? []))
  route('post', '/api/orders/:id/status', 'staff', (req) => api.changeStatus(id(req), req.body?.to, { by: me(req) }))
  route('post', '/api/orders/:id/undo-status', 'staff', (req) => api.undoLastStatus(id(req), { by: me(req) }))
  route('post', '/api/orders/:id/cancel', 'staff', (req) => api.cancelOrder(id(req), { ...req.body, by: me(req) }))
  route('post', '/api/orders/:id/weight', 'staff', (req) =>
    api.weighOrder(id(req), req.body?.kg, { by: 'staff', userId: me(req), bags: req.body?.bags }),
  )
  route('post', '/api/orders/:id/payment', 'staff', (req) => api.recordPayment(id(req), { ...req.body, by: me(req) }))
  route('delete', '/api/orders/:id/payment', 'staff', (req) => api.undoPayment(id(req), { by: me(req) }))
  route('get', '/api/dashboard', 'staff', () => api.getDashboardSummary())
  route('get', '/api/attention', 'staff', () => api.getAttention())
  route('post', '/api/attention/dismiss', 'staff', (req) => api.dismissAttention(req.body?.orderId, req.body?.group, req.body?.mark, { by: me(req) }))
  // Send a failed or stuck text again.
  route('post', '/api/orders/:id/texts/:kind/resend', 'staff', async (req) => {
    await api.resendOrderText(id(req), req.params.kind)
    return api.getOrder(id(req))
  })
  route('get', '/api/slots', 'staff', (req) => api.getSlots(list(req.query.dates) ?? [], { excludeId: req.query.excludeId }))

  // ── customers (owner + staff) ──────────────────────────────────────
  route('get', '/api/customers', 'staff', (req) => api.listCustomers({ search: req.query.search }))
  route('get', '/api/customers/by-mobile/:mobile', 'staff', (req) => api.findCustomerByMobile(req.params.mobile))
  route('get', '/api/customers/:id', 'staff', (req) => api.getCustomer(id(req)))
  route('post', '/api/customers', 'staff', (req) => api.createCustomer(req.body ?? {}))
  route('patch', '/api/customers/:id', 'staff', (req) => api.updateCustomer(id(req), req.body ?? {}, { by: me(req) }))
  route('delete', '/api/customers/:id', 'staff', (req) => api.deleteCustomer(id(req)))
  route('put', '/api/customers/:id/pin', 'staff', (req) => api.setCustomerPin(id(req), req.body ?? {}))

  // ── settings ───────────────────────────────────────────────────────
  route('get', '/api/settings', 'any', () => api.getSettings())
  route('patch', '/api/settings', 'owner', (req) => api.updateSettings(req.body ?? {}))
  route('get', '/api/riders', 'staff', (req) => api.listRiders({ activeOnly: req.query.activeOnly === 'true' }))

  // ── staff and rider accounts (owner) ───────────────────────────────
  route('get', '/api/staff', 'owner', () => api.listStaff())
  route('post', '/api/users', 'owner', (req) => api.addUser(req.body ?? {}))
  route('patch', '/api/users/:id', 'owner', (req) => api.updateUser(id(req), req.body ?? {}))
  route('post', '/api/users/:id/active', 'owner', async (req) => {
    const user = await api.setUserActive(id(req), Boolean(req.body?.active))
    if (!user.active) await sessions.removeForUser(user.id) // signed out on every device
    return user
  })
  route('delete', '/api/users/:id', 'owner', (req) => api.deleteUser(id(req)))

  // ── inventory: supplies and machines (owner + staff; only the owner deletes) ──
  route('get', '/api/inventory/summary', 'staff', () => api.getInventorySummary())
  route('get', '/api/supplies', 'staff', () => api.listSupplies())
  route('post', '/api/supplies', 'staff', (req) => api.addSupply(req.body ?? {}, { by: me(req) }))
  route('patch', '/api/supplies/:id', 'staff', (req) => api.updateSupply(id(req), req.body ?? {}))
  route('post', '/api/supplies/:id/stock', 'staff', (req) => api.adjustStock(id(req), req.body ?? {}, { by: me(req) }))
  route('get', '/api/supplies/:id/log', 'staff', (req) => api.listSupplyLog(id(req)))
  route('delete', '/api/supplies/:id', 'owner', (req) => api.deleteSupply(id(req)))
  route('get', '/api/machines', 'staff', () => api.listMachines())
  route('post', '/api/machines', 'staff', (req) => api.addMachine(req.body ?? {}, { by: me(req) }))
  route('patch', '/api/machines/:id', 'staff', (req) => api.updateMachine(id(req), req.body ?? {}))
  route('post', '/api/machines/:id/status', 'staff', (req) => api.setMachineStatus(id(req), req.body ?? {}, { by: me(req) }))
  route('get', '/api/machines/:id/log', 'staff', (req) => api.listMachineLog(id(req)))
  route('delete', '/api/machines/:id', 'owner', (req) => api.deleteMachine(id(req)))

  // ── reports (owner) ────────────────────────────────────────────────
  route('get', '/api/reports', 'owner', () => api.getReport())
  // Income, expenses and profit.
  route('get', '/api/profit', 'owner', (req) => api.getProfitReport({ frame: req.query.frame, period: req.query.period }))
  route('get', '/api/expenses', 'owner', (req) => api.listExpenses({ frame: req.query.frame, period: req.query.period }))
  route('post', '/api/expenses', 'owner', (req) => api.addExpense(req.body ?? {}, { by: me(req) }))
  route('delete', '/api/expenses/:id', 'owner', (req) => api.deleteExpense(id(req)))

  // ── rider app: only the rider's own trips ──────────────────────────
  route('get', '/api/rider/day', 'rider', (req) => api.getRiderDay(me(req)))
  route('get', '/api/rider/trips/:id', 'rider', (req) => api.getRiderTrip(id(req), me(req)))
  route('post', '/api/rider/trips/:id/call', 'rider', (req) => api.logRiderCall(id(req), me(req)))
  route('post', '/api/rider/trips/:id/pickup', 'rider', (req) => api.completePickup(id(req), { ...req.body, riderId: me(req) }))
  // Drop picked-up laundry off at the shop: one or many orders at once.
  route('post', '/api/rider/dropoff', 'rider', (req) => api.dropOffAtShop(req.body?.ids, { riderId: me(req) }))
  // At the door: pin the customer's spot when they haven't (never the rider's own position for tracking).
  route('put', '/api/rider/trips/:id/pin', 'rider', (req) => api.pinCustomerLocation(id(req), { ...req.body, riderId: me(req) }))
  // Riders never record payments: they only confirm they collected the cash.
  route('post', '/api/rider/trips/:id/delivered', 'rider', (req) => api.completeDelivery(id(req), { riderId: me(req), cashCollected: req.body?.cashCollected === true }))
  route('post', '/api/rider/trips/:id/problem', 'rider', (req) => api.reportTripProblem(id(req), { ...req.body, riderId: me(req) }))

  app.use('/api', (req, res) => res.status(404).json({ error: 'No such API route.' }))
  return app
}
