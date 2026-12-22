// The API over HTTP: the same functions as the browser-only mock, but each
// one calls the Express server (server/app.js), which saves to MySQL.
// Used when VITE_API_MODE=server (.env.development / .env.production).

import { previewOrderText as previewWith } from './sms.js'

const BASE = import.meta.env?.VITE_API_URL ?? '/api'
const TOKEN_KEY = 'palaba:token'
const POLL_MS = 10_000 // other devices' changes (riders, other staff) show within 10 s

// ── token ────────────────────────────────────────────────────────────

function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // private mode: stay signed in for this tab only
  }
}

// ── change notifications (useApiData reloads on these) ───────────────

const listeners = new Set()
let timer = null

function notify() {
  listeners.forEach((l) => l())
}

export function subscribe(listener) {
  listeners.add(listener)
  if (!timer && typeof window !== 'undefined') {
    timer = setInterval(() => document.visibilityState === 'visible' && notify(), POLL_MS)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}

export function resetData() {
  throw new Error('Reset the database with "npm run db:setup -- --reset" instead.')
}

// ── requests ─────────────────────────────────────────────────────────

async function request(method, path, body) {
  let res
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(getToken() && { authorization: `Bearer ${getToken()}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Can’t reach the Palaba server. Check your internet connection, or ask the owner if the server is running.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && getToken() && !path.startsWith('/auth/login')) setToken(null)
    throw new Error(data?.error ?? `Server error (${res.status})`)
  }
  if (method !== 'GET') notify()
  return data
}

const get = (path) => request('GET', path)
const post = (path, body = {}) => request('POST', path, body)
const patch = (path, body) => request('PATCH', path, body)
const put = (path, body) => request('PUT', path, body)
const del = (path) => request('DELETE', path)

const qs = (params) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === '') continue
    q.set(k, Array.isArray(v) ? v.join(',') : String(v))
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}
const enc = encodeURIComponent

// ── auth ─────────────────────────────────────────────────────────────

export async function signIn(username, password) {
  const { user, token } = await post('/auth/login', { username, password })
  setToken(token)
  return user
}

export async function signOut() {
  try {
    if (getToken()) await post('/auth/logout')
  } finally {
    setToken(null)
  }
  return null
}

export async function getCurrentUser() {
  if (!getToken()) return null
  try {
    return await get('/auth/me')
  } catch {
    return null
  }
}

/** Only while the shop has no owner: creates the owner account. */
export const signUp = (input) => post('/auth/signup', input)
export const getSetupState = () => get('/setup')
export const requestPasswordReset = (username) => post('/auth/password-reset', { username })
export const resetPasswordWithCode = (username, { code, next }) => post('/auth/password-reset/confirm', { username, code, next })

// ── public tracking page ─────────────────────────────────────────────

export const getOrderByTrackingCode = (code) => get(`/track/${enc(code)}`)
export const getShopContact = () => get('/shop-contact')
export const findTrackingCode = ({ orderId, mobile }) => post('/track/find', { orderId, mobile })
/** Start an online payment: returns PayMongo's checkout address. */
export const payOnline = (code) => post(`/track/${enc(code)}/pay`)

// ── orders ───────────────────────────────────────────────────────────
// `by` / `userId` / `riderId` are ignored: the server takes them from the login token.

export const listOrders = (filters = {}) => get(`/orders${qs(filters)}`)
export const getOrder = (id) => get(`/orders/${enc(id)}`)
export const createOrder = (input) => post('/orders', input)
export const changeStatus = (id, to) => post(`/orders/${enc(id)}/status`, { to })
export const startWashing = (id) => changeStatus(id, 'in_progress')
export const markReady = (id) => changeStatus(id, 'ready')
export const sendOutForDelivery = (id) => changeStatus(id, 'out_for_delivery')
export const markClaimed = (id) => changeStatus(id, 'claimed')
export const markDelivered = (id) => changeStatus(id, 'delivered')
export const markPickedUp = (id) => changeStatus(id, 'received')
export const cancelOrder = (id, { reason, note = '', refunded = false } = {}) => post(`/orders/${enc(id)}/cancel`, { reason, note, refunded })
export const undoLastStatus = (id) => post(`/orders/${enc(id)}/undo-status`)
export const undoPayment = (id) => del(`/orders/${enc(id)}/payment`)
export const recordPayment = (id, { method, reference = '', amount }) => post(`/orders/${enc(id)}/payment`, { method, reference, amount })
export const weighOrder = (id, kg, { bags } = {}) => post(`/orders/${enc(id)}/weight`, { kg, bags })
export const updateOrder = (id, changes) => patch(`/orders/${enc(id)}`, changes)
export const setClothes = (id, items) => put(`/orders/${enc(id)}/clothes`, { items })
export const editOrder = (id, { service, kg, bags, rush, bulky, discount }) => put(`/orders/${enc(id)}/details`, { service, kg, bags, rush, bulky, discount })
export const getDashboardSummary = () => get('/dashboard')
export const getAttention = () => get('/attention')
export const dismissAttention = (orderId, group, mark) => post('/attention/dismiss', { orderId, group, mark })
export const resendOrderText = (id, kind) => post(`/orders/${enc(id)}/texts/${enc(kind)}/resend`)
export const getSlots = (dates, { excludeId } = {}) => get(`/slots${qs({ dates, excludeId })}`)

// ── customers ────────────────────────────────────────────────────────

export const listCustomers = ({ search } = {}) => get(`/customers${qs({ search })}`)
export const getCustomer = (id) => get(`/customers/${enc(id)}`)
export const findCustomerByMobile = (mobile) => get(`/customers/by-mobile/${enc(mobile)}`)
export const createCustomer = (input) => post('/customers', input)
export const updateCustomer = (id, changes) => patch(`/customers/${enc(id)}`, changes)
export const deleteCustomer = (id) => del(`/customers/${enc(id)}`)

// ── settings, accounts, reports ──────────────────────────────────────

let lastSettings = null

export async function getSettings() {
  lastSettings = await get('/settings')
  return lastSettings
}

export async function updateSettings(changes) {
  lastSettings = await patch('/settings', changes)
  return lastSettings
}

/** Text preview in dialogs: uses the shop details last loaded from the server. */
export function previewOrderText(kind, order) {
  return previewWith(kind, order, lastSettings ?? {})
}

export const listStaff = () => get('/staff')
export const listRiders = ({ activeOnly = false } = {}) => get(`/riders${qs({ activeOnly: activeOnly || undefined })}`)
export const addUser = (input) => post('/users', input)
export const updateUser = (id, changes) => patch(`/users/${enc(id)}`, changes)
export const setUserActive = (id, active) => post(`/users/${enc(id)}/active`, { active })
export const deleteUser = (id) => del(`/users/${enc(id)}`)
export const getReport = () => get('/reports')

// ── inventory ────────────────────────────────────────────────────────

export const getProfitReport = ({ frame, period } = {}) => get(`/profit${qs({ frame, period })}`)
export const listExpenses = ({ frame, period } = {}) => get(`/expenses${qs({ frame, period })}`)
export const addExpense = (input) => post('/expenses', input)
export const deleteExpense = (id) => del(`/expenses/${enc(id)}`)

export const listSupplies = () => get('/supplies')
export const addSupply = (input) => post('/supplies', input)
export const updateSupply = (id, changes) => patch(`/supplies/${enc(id)}`, changes)
export const adjustStock = (id, input) => post(`/supplies/${enc(id)}/stock`, input)
export const deleteSupply = (id) => del(`/supplies/${enc(id)}`)
export const listSupplyLog = (id) => get(`/supplies/${enc(id)}/log`)
export const listMachines = () => get('/machines')
export const addMachine = (input) => post('/machines', input)
export const updateMachine = (id, changes) => patch(`/machines/${enc(id)}`, changes)
export const setMachineStatus = (id, input) => post(`/machines/${enc(id)}/status`, input)
export const deleteMachine = (id) => del(`/machines/${enc(id)}`)
export const listMachineLog = (id) => get(`/machines/${enc(id)}/log`)
export const getInventorySummary = () => get('/inventory/summary')


// ── rider app ────────────────────────────────────────────────────────

export const getRiderDay = () => get('/rider/day')
export const getRiderTrip = (id) => get(`/rider/trips/${enc(id)}`)
export const logRiderCall = (id) => post(`/rider/trips/${enc(id)}/call`)
export const completePickup = (id, { bags, note = '' } = {}) => post(`/rider/trips/${enc(id)}/pickup`, { bags, note })
export const dropOffAtShop = (ids) => post('/rider/dropoff', { ids })
export const pinCustomerLocation = (id, { lat, lng, accuracy = null }) => put(`/rider/trips/${enc(id)}/pin`, { lat, lng, accuracy })
export const pinLocationByTrackingCode = (code, { lat, lng, accuracy = null }) => put(`/track/${enc(code)}/pin`, { lat, lng, accuracy })
export const setCustomerPin = (id, body) => put(`/customers/${enc(id)}/pin`, body)
export const completeDelivery = (id, { cashCollected = false } = {}) => post(`/rider/trips/${enc(id)}/delivered`, { cashCollected })
export const reportTripProblem = (id, { reason, nextStep = 'shop_will_call', note = '' }) => post(`/rider/trips/${enc(id)}/problem`, { reason, nextStep, note })
