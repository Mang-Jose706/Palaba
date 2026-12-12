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
  const [settingsRows, priceRows, userRows, customerRows, orderRows] = await Promise.all([
    q('SELECT * FROM settings WHERE id = 1'),
    q('SELECT * FROM service_prices ORDER BY service_id'),
    q('SELECT * FROM users ORDER BY created_at, id'),
    q('SELECT * FROM customers ORDER BY created_at, id'),
    q('SELECT * FROM orders ORDER BY created_at, id'),
  ])
  const children = {}
  await Promise.all(
    ORDER_CHILD_TABLES.map(async (table) => {
      const rows = await q(`SELECT * FROM ${table} ORDER BY ${table === 'rider_locations' ? 'order_id' : 'id'}`)
      for (const r of rows) ((children[r.order_id] ??= {})[table] ??= []).push(r)
    }),
  )
  const users = userRows.map(rowToUser)
  return {
    settings: rowsToSettings(settingsRows[0], priceRows),
    staff: users.filter((u) => u.role !== 'rider'),
    riders: users.filter((u) => u.role === 'rider'),
    customers: customerRows.map(rowToCustomer),
    orders: orderRows.map((r) => rowsToOrder(r, children[r.id])),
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
