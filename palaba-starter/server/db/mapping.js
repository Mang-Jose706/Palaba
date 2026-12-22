// Converts between the app's data shape (the same object the business-rule
// code in src/api works on) and MySQL table rows. Pure functions only, so the
// round trip can be tested without a database (server/db/mapping.test.js).

// ── value conversions ────────────────────────────────────────────────

/** ISO "2026-12-12T08:30:00.000Z" → MySQL DATETIME(3) "2026-12-12 08:30:00.000" (UTC). */
function toDateTime(iso) {
  if (iso == null || iso === '') return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString().replace('T', ' ').replace('Z', '')
}

/** MySQL DATETIME string (UTC) → ISO string. */
function fromDateTime(value) {
  if (value == null) return null
  if (value instanceof Date) return value.toISOString()
  return new Date(`${String(value).replace(' ', 'T')}Z`).toISOString()
}

function fromDate(value) {
  if (value == null) return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

const CONVERT = {
  text: { out: (v) => (v == null ? null : String(v)), in: (v) => v },
  number: { out: (v) => (v == null || v === '' ? null : Number(v)), in: (v) => (v == null ? null : Number(v)) },
  bool: { out: (v) => (v == null ? null : v ? 1 : 0), in: (v) => (v == null ? null : Boolean(Number(v))) },
  datetime: { out: toDateTime, in: fromDateTime },
  date: { out: (v) => (v == null || v === '' ? null : String(v).slice(0, 10)), in: fromDate },
}

// ── generic object ⇄ row with an `extra` JSON column ─────────────────

const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)

function setPath(obj, path, value) {
  const keys = path.split('.')
  let o = obj
  keys.slice(0, -1).forEach((k) => {
    if (o[k] == null || typeof o[k] !== 'object') o[k] = {}
    o = o[k]
  })
  o[keys.at(-1)] = value
}

function deletePath(obj, path) {
  const keys = path.split('.')
  const parents = [obj]
  for (const k of keys.slice(0, -1)) {
    const next = parents.at(-1)?.[k]
    if (next == null || typeof next !== 'object') return
    parents.push(next)
  }
  delete parents.at(-1)[keys.at(-1)]
  // Drop containers left empty ({ pickup: {} } → {}).
  for (let i = keys.length - 2; i >= 0; i--) {
    const parent = parents[i]
    const child = parent[keys[i]]
    if (child && typeof child === 'object' && !Array.isArray(child) && Object.keys(child).length === 0) delete parent[keys[i]]
  }
}

/** Remove null/undefined values and empty lists (deep), so they are not stored in `extra`. */
function compact(value) {
  if (Array.isArray(value)) return value.map(compact)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      if (v == null) continue
      const c = compact(v)
      if (Array.isArray(c) && c.length === 0) continue // no list = empty list
      if (c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).length === 0) continue
      out[k] = c
    }
    return out
  }
  return value
}

function deepMerge(target, source) {
  for (const [k, v] of Object.entries(source ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') deepMerge(target[k], v)
    else target[k] = v
  }
  return target
}

function parseJson(value) {
  if (value == null || value === '') return null
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/**
 * @param {[string, string, keyof CONVERT][]} fields  [object path, column, type]
 * @param {string[]} [skip]  object paths handled elsewhere (child tables), never put in `extra`
 */
function codec(fields, skip = []) {
  return {
    columns: [...fields.map(([, col]) => col), 'extra'],
    toRow(obj, base = {}) {
      const row = { ...base }
      const rest = structuredClone(obj ?? {})
      for (const [path, col, type] of fields) {
        row[col] = CONVERT[type].out(getPath(obj, path))
        deletePath(rest, path)
      }
      skip.forEach((p) => deletePath(rest, p))
      const extra = compact(rest)
      row.extra = Object.keys(extra).length ? JSON.stringify(extra) : null
      return row
    },
    fromRow(row) {
      const obj = {}
      for (const [path, col, type] of fields) {
        const v = CONVERT[type].in(row[col])
        if (v != null) setPath(obj, path, v)
      }
      return deepMerge(obj, parseJson(row.extra))
    },
  }
}

// ── table codecs ─────────────────────────────────────────────────────

const settingsCodec = codec(
  [
    ['shopName', 'shop_name', 'text'],
    ['shopPhone', 'shop_phone', 'text'],
    ['shopAddress', 'shop_address', 'text'],
    ['ebankInfo', 'ebank_info', 'text'],
    ['pickupFee', 'pickup_fee', 'number'],
    ['deliveryFee', 'delivery_fee', 'number'],
    ['rushFee', 'rush_fee', 'number'],
    ['dailySessions', 'daily_sessions', 'number'],
    ['tempSlots', 'temp_slots', 'number'],
    ['unclaimedAfterDays', 'unclaimed_after_days', 'number'],
  ],
  ['prices', 'bulkyItems'],
)

const userCodec = codec([
  ['id', 'id', 'text'],
  ['role', 'role', 'text'],
  ['name', 'name', 'text'],
  ['mobile', 'mobile', 'text'],
  ['username', 'username', 'text'],
  ['password', 'password_hash', 'text'],
  ['active', 'active', 'bool'],
  ['pending', 'pending', 'bool'],
  ['reset.code', 'reset_code', 'text'],
  ['reset.expiresAt', 'reset_expires_at', 'datetime'],
  ['reset.tries', 'reset_tries', 'number'],
  ['createdAt', 'created_at', 'datetime'],
])

const customerCodec = codec([
  ['id', 'id', 'text'],
  ['name', 'name', 'text'],
  ['mobile', 'mobile', 'text'],
  ['address', 'address', 'text'],
  ['landmark', 'landmark', 'text'],
  ['notes', 'notes', 'text'],
  ['createdAt', 'created_at', 'datetime'],
  // Location pin: set once (customer, rider or staff), used by every later trip.
  ['pinLat', 'pin_lat', 'number'],
  ['pinLng', 'pin_lng', 'number'],
  ['pinAccuracy', 'pin_accuracy', 'number'],
  ['pinnedAt', 'pinned_at', 'datetime'],
  ['pinnedBy', 'pinned_by', 'text'],
])

// Inventory: supplies, machines and their history.
const supplyCodec = codec([
  ['id', 'id', 'text'],
  ['name', 'name', 'text'],
  ['category', 'category', 'text'],
  ['unit', 'unit', 'text'],
  ['qty', 'qty', 'number'],
  ['lowAt', 'low_at', 'number'],
  ['perSession', 'per_session', 'number'],
  ['createdAt', 'created_at', 'datetime'],
  ['updatedAt', 'updated_at', 'datetime'],
])

const supplyLogCodec = codec([
  ['id', 'id', 'text'],
  ['supplyId', 'supply_id', 'text'],
  ['kind', 'kind', 'text'],
  ['change', 'change_qty', 'number'],
  ['qtyAfter', 'qty_after', 'number'],
  ['orderId', 'order_id', 'text'],
  ['note', 'note', 'text'],
  ['by', 'by_user', 'text'],
  ['at', 'at', 'datetime'],
])

const machineCodec = codec([
  ['id', 'id', 'text'],
  ['name', 'name', 'text'],
  ['kind', 'kind', 'text'],
  ['status', 'status', 'text'],
  ['note', 'note', 'text'],
  ['lastServicedAt', 'last_serviced_at', 'datetime'],
  ['createdAt', 'created_at', 'datetime'],
  ['updatedAt', 'updated_at', 'datetime'],
])

const machineLogCodec = codec([
  ['id', 'id', 'text'],
  ['machineId', 'machine_id', 'text'],
  ['status', 'status', 'text'],
  ['note', 'note', 'text'],
  ['by', 'by_user', 'text'],
  ['at', 'at', 'datetime'],
])

// Money the shop spent (supplies, repairs, rent…), for the profit report.
const expenseCodec = codec([
  ['id', 'id', 'text'],
  ['date', 'spent_on', 'date'],
  ['category', 'category', 'text'],
  ['amount', 'amount', 'number'],
  ['note', 'note', 'text'],
  ['by', 'by_user', 'text'],
  ['source', 'source', 'text'],
  ['refId', 'ref_id', 'text'],
  ['createdAt', 'created_at', 'datetime'],
])

const ORDER_CHILDREN = ['payment', 'removedPayments', 'history', 'items', 'bulky', 'texts', 'tripIssues', 'calls']

const orderCodec = codec(
  [
    ['id', 'id', 'text'],
    ['trackingCode', 'tracking_code', 'text'],
    ['customerId', 'customer_id', 'text'],
    ['type', 'type', 'text'],
    ['returnMethod', 'return_method', 'text'],
    ['service', 'service', 'text'],
    ['status', 'status', 'text'],
    ['kg', 'kg', 'number'],
    ['bags', 'bags', 'number'],
    ['rush', 'rush', 'bool'],
    ['paymentOption', 'payment_option', 'text'],
    ['rates.sessionPrice', 'rate_session_price', 'number'],
    ['rates.pickupFee', 'rate_pickup_fee', 'number'],
    ['rates.deliveryFee', 'rate_delivery_fee', 'number'],
    ['rates.rushFee', 'rate_rush_fee', 'number'],
    ['washDate', 'wash_date', 'date'],
    ['overflow', 'overflow_slots', 'number'],
    ['promisedAt', 'promised_at', 'datetime'],
    ['riderId', 'rider_id', 'text'],
    ['weighedBy', 'weighed_by', 'text'],
    ['weighedById', 'weighed_by_id', 'text'],
    ['weighedAt', 'weighed_at', 'datetime'],
    ['pickup.date', 'pickup_date', 'date'],
    ['pickup.address', 'pickup_address', 'text'],
    ['pickup.landmark', 'pickup_landmark', 'text'],
    ['deliveryTo.address', 'delivery_address', 'text'],
    ['deliveryTo.landmark', 'delivery_landmark', 'text'],
    ['notes', 'notes', 'text'],
    ['cancelReason', 'cancel_reason', 'text'],
    ['cancelNote', 'cancel_note', 'text'],
    ['createdAt', 'created_at', 'datetime'],
    ['pickedUpAt', 'picked_up_at', 'datetime'],
    ['startedAt', 'started_at', 'datetime'],
    ['readyAt', 'ready_at', 'datetime'],
    ['closedAt', 'closed_at', 'datetime'],
    ['riderCash.amount', 'rider_cash_amount', 'number'],
    ['riderCash.at', 'rider_cash_at', 'datetime'],
    ['riderCash.by', 'rider_cash_by', 'text'],
    ['riderCash.handedInAt', 'rider_cash_handed_in_at', 'datetime'],
  ],
  ORDER_CHILDREN,
)

const paymentCodec = codec([
  ['method', 'method', 'text'],
  ['reference', 'reference', 'text'],
  ['amount', 'amount', 'number'],
  ['paidAt', 'paid_at', 'datetime'],
  ['recordedBy', 'recorded_by', 'text'],
  ['refundedAt', 'refunded_at', 'datetime'],
  ['refundedBy', 'refunded_by', 'text'],
  ['removedAt', 'removed_at', 'datetime'],
  ['removedBy', 'removed_by', 'text'],
  ['handedInBy', 'handed_in_by', 'text'],
])

const historyCodec = codec([
  ['status', 'status', 'text'],
  ['at', 'at', 'datetime'],
  ['by', 'by_user', 'text'],
  ['undo', 'is_undo', 'bool'],
  ['undid', 'undid', 'text'],
])

const itemCodec = codec([
  ['name', 'name', 'text'],
  ['qty', 'qty', 'number'],
])

const bulkyCodec = codec([
  ['id', 'item_id', 'text'],
  ['label', 'label', 'text'],
  ['qty', 'qty', 'number'],
  ['price', 'price', 'number'],
])

const textCodec = codec([
  ['kind', 'kind', 'text'],
  ['to', 'sent_to', 'text'],
  ['at', 'at', 'datetime'],
])

const tripIssueCodec = codec([
  ['trip', 'trip', 'text'],
  ['reason', 'reason', 'text'],
  ['nextStep', 'next_step', 'text'],
  ['note', 'note', 'text'],
  ['at', 'at', 'datetime'],
  ['by', 'by_user', 'text'],
])

const callCodec = codec([
  ['at', 'at', 'datetime'],
  ['by', 'by_user', 'text'],
])

/** Child tables of an order: [table, codec, how to read the list from an order]. */
export const CHILD_TABLES = [
  ['payments', paymentCodec],
  ['order_status_history', historyCodec],
  ['order_items', itemCodec],
  ['order_bulky_items', bulkyCodec],
  ['order_texts', textCodec],
  ['trip_issues', tripIssueCodec],
  ['rider_calls', callCodec],
]

export const TABLE_COLUMNS = {
  settings: ['id', ...settingsCodec.columns],
  service_prices: ['service_id', 'price'],
  bulky_items: ['id', 'label', 'price', 'sort_order'],
  users: userCodec.columns,
  customers: customerCodec.columns,
  orders: orderCodec.columns,
  expenses: expenseCodec.columns,
  supplies: supplyCodec.columns,
  supply_log: supplyLogCodec.columns,
  machines: machineCodec.columns,
  machine_log: machineLogCodec.columns,
  payments: ['order_id', ...paymentCodec.columns],
  order_status_history: ['order_id', ...historyCodec.columns],
  order_items: ['order_id', ...itemCodec.columns],
  order_bulky_items: ['order_id', ...bulkyCodec.columns],
  order_texts: ['order_id', ...textCodec.columns],
  trip_issues: ['order_id', ...tripIssueCodec.columns],
  rider_calls: ['order_id', ...callCodec.columns],
}

// ── whole records ────────────────────────────────────────────────────

export function settingsToRows(settings) {
  return {
    settings: settingsCodec.toRow(settings, { id: 1 }),
    prices: Object.entries(settings?.prices ?? {}).map(([service_id, price]) => ({ service_id, price: Number(price) })),
    bulky: (settings?.bulkyItems ?? []).map((b, i) => ({ id: b.id, label: b.label, price: Number(b.price), sort_order: i })),
  }
}

export function rowsToSettings(row, priceRows, bulkyRows = []) {
  const s = row ? settingsCodec.fromRow(row) : {}
  s.prices = Object.fromEntries((priceRows ?? []).map((p) => [p.service_id, Number(p.price)]))
  s.bulkyItems = [...(bulkyRows ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((b) => ({ id: b.id, label: b.label, price: Number(b.price) }))
  return s
}

export const expenseToRow = (x) => expenseCodec.toRow(x)
export const rowToExpense = (r) => expenseCodec.fromRow(r)
export const supplyToRow = (x) => supplyCodec.toRow(x)
export const rowToSupply = (r) => supplyCodec.fromRow(r)
export const supplyLogToRow = (x) => supplyLogCodec.toRow(x)
export const rowToSupplyLog = (r) => supplyLogCodec.fromRow(r)
export const machineToRow = (x) => machineCodec.toRow(x)
export const rowToMachine = (r) => machineCodec.fromRow(r)
export const machineLogToRow = (x) => machineLogCodec.toRow(x)
export const rowToMachineLog = (r) => machineLogCodec.fromRow(r)

export const userToRow = (u) => userCodec.toRow(u)
export const rowToUser = (r) => userCodec.fromRow(r)
export const customerToRow = (c) => customerCodec.toRow(c)
export const rowToCustomer = (r) => customerCodec.fromRow(r)

/** One order → its `orders` row plus rows for every child table. */
export function orderToRows(order) {
  const child = (codecFn, list) => (list ?? []).filter(Boolean).map((x) => codecFn.toRow(x, { order_id: order.id }))
  const payments = [...(order.removedPayments ?? [])]
  if (order.payment) payments.push(order.payment)
  return {
    order: orderCodec.toRow(order),
    children: {
      payments: child(paymentCodec, payments),
      order_status_history: child(historyCodec, order.history),
      order_items: child(itemCodec, order.items),
      order_bulky_items: child(bulkyCodec, order.bulky),
      order_texts: child(textCodec, order.texts),
      trip_issues: child(tripIssueCodec, order.tripIssues),
      rider_calls: child(callCodec, order.calls),
    },
  }
}

/** `orders` row + its child rows (each list in insert order) → one order. */
export function rowsToOrder(row, children = {}) {
  const o = orderCodec.fromRow(row)
  const list = (table, c) => (children[table] ?? []).map((r) => c.fromRow(r))
  const payments = list('payments', paymentCodec)
  o.payment = payments.find((p) => !p.removedAt) ?? null
  const removed = payments.filter((p) => p.removedAt)
  if (removed.length) o.removedPayments = removed
  o.history = list('order_status_history', historyCodec)
  o.items = list('order_items', itemCodec)
  o.bulky = list('order_bulky_items', bulkyCodec)
  o.texts = list('order_texts', textCodec)
  const issues = list('trip_issues', tripIssueCodec)
  if (issues.length) o.tripIssues = issues
  const calls = list('rider_calls', callCodec)
  if (calls.length) o.calls = calls
  return o
}

/** For comparing an order or record before and after a change. */
export function sameRecord(a, b) {
  return JSON.stringify(compact(a)) === JSON.stringify(compact(b))
}

export { compact }
