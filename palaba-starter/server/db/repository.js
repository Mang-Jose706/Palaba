// Reads and writes the shop's data in MySQL.
//
// loadAll()            → the whole shop, in the shape src/api works on
// saveChanges(a, b)    → writes only the records that differ between a and b,
//                        in ONE transaction (all or nothing)

import mysql from 'mysql2/promise'
import {
  TABLE_COLUMNS,
  customerToRow,
  orderToRows,
  rowToTurnover,
  turnoverToRow,
  rowToCustomer,
  rowToUser,
  rowsToOrder,
  rowsToSettings,
  sameRecord,
  settingsToRows,
  userToRow,
} from './mapping.js'

export function dbConfig(env = process.env) {
  return {
    host: env.DB_HOST ?? '127.0.0.1',
    port: Number(env.DB_PORT ?? 3306),
    user: env.DB_USER ?? 'root',
    password: env.DB_PASSWORD ?? '',
    database: env.DB_NAME ?? 'palaba',
  }
}

let pool = null

export function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      ...dbConfig(),
      connectionLimit: 10,
      timezone: 'Z', // store and read every time in UTC
      dateStrings: true,
      decimalNumbers: true,
    })
  }
  return pool
}

export async function closePool() {
  await pool?.end()
  pool = null
}

const ORDER_CHILD_TABLES = ['payments', 'order_status_history', 'order_items', 'order_texts', 'trip_issues', 'rider_calls', 'rider_locations']

// ── load ─────────────────────────────────────────────────────────────

export async function loadAll(db = getPool()) {
  const q = async (sql) => (await db.query(sql))[0]
  const [settingsRows, priceRows, userRows, customerRows, orderRows, turnoverRows] = await Promise.all([
    q('SELECT * FROM settings WHERE id = 1'),
    q('SELECT * FROM service_prices ORDER BY service_id'),
    q('SELECT * FROM users ORDER BY created_at, id'),
    q('SELECT * FROM customers ORDER BY created_at, id'),
    q('SELECT * FROM orders ORDER BY created_at, id'),
    q('SELECT * FROM cash_turnovers ORDER BY at, id'),
  ])
  const children = {}
  await Promise.all(
    ORDER_CHILD_TABLES.map(async (table) => {
      const rows = await q(`SELECT * FROM ${table} ORDER BY ${table === 'rider_locations' ? 'order_id' : 'id'}`)
      for (const r of rows) ((children[r.order_id] ??= {})[table] ??= []).push(r)
    }),
  )
  const users = userRows.map(rowToUser)
  const orders = orderRows.map((r) => rowsToOrder(r, children[r.id]))
  // Which orders each turnover covered comes from payments.turnover_id.
  const turnovers = turnoverRows.map((r) => {
    const t = rowToTurnover(r)
    t.orderIds = orders.filter((o) => o.payment?.turnoverId === t.id).map((o) => o.id)
    return t
  })
  return {
    settings: rowsToSettings(settingsRows[0], priceRows),
    staff: users.filter((u) => u.role !== 'rider'),
    riders: users.filter((u) => u.role === 'rider'),
    customers: customerRows.map(rowToCustomer),
    orders,
    turnovers,
  }
}

// ── save ─────────────────────────────────────────────────────────────

function upsertSql(table, row) {
  const cols = TABLE_COLUMNS[table].filter((c) => c in row)
  const updates = cols.map((c) => `\`${c}\` = VALUES(\`${c}\`)`).join(', ')
  return {
    sql: `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${updates}`,
    values: cols.map((c) => row[c]),
  }
}

async function upsert(conn, table, row) {
  const { sql, values } = upsertSql(table, row)
  await conn.query(sql, values)
}

async function insertMany(conn, table, rows) {
  if (!rows.length) return
  const cols = TABLE_COLUMNS[table]
  await conn.query(
    `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES ?`,
    [rows.map((r) => cols.map((c) => r[c] ?? null))],
  )
}

/** Records in `after` that are new or changed compared with `before`, and ids that were removed. */
export function diffById(before = [], after = []) {
  const old = new Map(before.map((x) => [x.id, x]))
  const now = new Set(after.map((x) => x.id))
  return {
    changed: after.filter((x) => !old.has(x.id) || !sameRecord(old.get(x.id), x)),
    removed: before.filter((x) => !now.has(x.id)).map((x) => x.id),
  }
}

/** True when nothing differs (no database work needed). */
export function nothingChanged(before, after) {
  return JSON.stringify(before) === JSON.stringify(after)
}

async function writeOrder(conn, order) {
  const { order: row, children } = orderToRows(order)
  await upsert(conn, 'orders', row)
  for (const table of ORDER_CHILD_TABLES) {
    await conn.query(`DELETE FROM \`${table}\` WHERE order_id = ?`, [order.id])
    await insertMany(conn, table, children[table])
  }
}

export async function saveChanges(before, after, db = getPool()) {
  if (nothingChanged(before, after)) return
  const conn = await db.getConnection()
  try {
    await conn.beginTransaction()

    if (!sameRecord(before.settings, after.settings)) {
      const { settings, prices } = settingsToRows(after.settings)
      await upsert(conn, 'settings', settings)
      await conn.query('DELETE FROM service_prices')
      for (const p of prices) await upsert(conn, 'service_prices', p)
    }

    const users = diffById([...before.staff, ...before.riders], [...after.staff, ...after.riders])
    for (const u of users.changed) await upsert(conn, 'users', userToRow(u))

    const customers = diffById(before.customers, after.customers)
    for (const c of customers.changed) await upsert(conn, 'customers', customerToRow(c))

    // Turnovers before orders: payments point at them.
    const turnovers = diffById(before.turnovers ?? [], after.turnovers ?? [])
    for (const t of turnovers.changed) await upsert(conn, 'cash_turnovers', turnoverToRow(t))

    const orders = diffById(before.orders, after.orders)
    for (const o of orders.changed) await writeOrder(conn, o)
    if (orders.removed.length) await conn.query('DELETE FROM orders WHERE id IN (?)', [orders.removed])

    // Removed last: orders that point at them are gone by now.
    if (customers.removed.length) await conn.query('DELETE FROM customers WHERE id IN (?)', [customers.removed])
    if (users.removed.length) await conn.query('DELETE FROM users WHERE id IN (?)', [users.removed])

    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

// ── upgrades for databases made by an older schema.sql ──────────────
// Safe to run every time: each step checks first. Returns notes for the log.

export async function migrate(db = getPool()) {
  const notes = []
  const q = async (sql, values) => (await db.query(sql, values))[0]
  const [col] = await q(
    "SELECT CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'reset_code'",
  )
  if (col && col.len < 100) {
    await q('ALTER TABLE users MODIFY reset_code VARCHAR(100) NULL')
    notes.push('users.reset_code widened for hashed reset codes')
  }
  const unique = await q(
    "SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mobile' AND NON_UNIQUE = 0",
  )
  if (!unique.length) {
    const dupes = await q('SELECT mobile, GROUP_CONCAT(username) AS who FROM users GROUP BY mobile HAVING COUNT(*) > 1')
    if (dupes.length) {
      notes.push(`WARNING: these accounts share a mobile number, so it can't be made unique yet: ${dupes.map((d) => `${d.mobile} (${d.who})`).join('; ')}. Give each a different number in Settings.`)
    } else {
      await q('ALTER TABLE users ADD UNIQUE INDEX uq_users_mobile (mobile)')
      notes.push('users.mobile is now unique (one account per number)')
    }
  }
  // Payment checks (cash turnover, e-wallet verification).
  await q(
    "CREATE TABLE IF NOT EXISTS cash_turnovers (id VARCHAR(40) NOT NULL PRIMARY KEY, rider_id VARCHAR(40) NOT NULL, at DATETIME(3) NOT NULL, by_user VARCHAR(40) NULL, expected DECIMAL(10,2) NOT NULL, received DECIMAL(10,2) NOT NULL, note VARCHAR(255) NULL, extra JSON NULL, INDEX idx_turnovers_rider (rider_id, at))",
  )
  const have = new Set(
    (await q("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments'")).map((r) => r.c),
  )
  const add = [
    ['turnover_id', 'VARCHAR(40) NULL'],
    ['verified_at', 'DATETIME(3) NULL'],
    ['verified_by', 'VARCHAR(40) NULL'],
    ['problem_note', 'VARCHAR(255) NULL'],
    ['problem_at', 'DATETIME(3) NULL'],
    ['problem_by', 'VARCHAR(40) NULL'],
  ].filter(([c]) => !have.has(c))
  for (const [c, type] of add) await q(`ALTER TABLE payments ADD COLUMN ${c} ${type} AFTER removed_by`)
  if (add.length) {
    await q('ALTER TABLE payments ADD CONSTRAINT fk_payments_turnover FOREIGN KEY (turnover_id) REFERENCES cash_turnovers(id)')
    notes.push('payments: cash turnover and e-wallet check columns added')
  }
  return notes
}
