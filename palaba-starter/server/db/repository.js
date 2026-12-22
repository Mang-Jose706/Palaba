// Reads and writes the shop's data in MySQL.
//
// loadAll()            → the whole shop, in the shape src/api works on
// saveChanges(a, b)    → writes only the records that differ between a and b,
//                        in ONE transaction (all or nothing)

import mysql from 'mysql2/promise'
import {
  TABLE_COLUMNS,
  customerToRow,
  expenseToRow,
  machineLogToRow,
  machineToRow,
  orderToRows,
  rowToCustomer,
  rowToExpense,
  rowToMachine,
  rowToMachineLog,
  rowToSupply,
  rowToSupplyLog,
  supplyLogToRow,
  supplyToRow,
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

const ORDER_CHILD_TABLES = ['payments', 'order_status_history', 'order_items', 'order_bulky_items', 'order_texts', 'trip_issues', 'rider_calls']

// ── load ─────────────────────────────────────────────────────────────

export async function loadAll(db = getPool()) {
  const q = async (sql) => (await db.query(sql))[0]
  const [settingsRows, priceRows, bulkyRows, userRows, customerRows, orderRows, supplyRows, supplyLogRows, machineRows, machineLogRows, expenseRows] = await Promise.all([
    q('SELECT * FROM settings WHERE id = 1'),
    q('SELECT * FROM service_prices ORDER BY service_id'),
    q('SELECT * FROM bulky_items ORDER BY sort_order, id'),
    q('SELECT * FROM users ORDER BY created_at, id'),
    q('SELECT * FROM customers ORDER BY created_at, id'),
    q('SELECT * FROM orders ORDER BY created_at, id'),
    q('SELECT * FROM supplies ORDER BY created_at, id'),
    q('SELECT * FROM supply_log ORDER BY at, id'),
    q('SELECT * FROM machines ORDER BY created_at, id'),
    q('SELECT * FROM machine_log ORDER BY at, id'),
    q('SELECT * FROM expenses ORDER BY spent_on, created_at, id'),
  ])
  const children = {}
  await Promise.all(
    ORDER_CHILD_TABLES.map(async (table) => {
      const rows = await q(`SELECT * FROM ${table} ORDER BY id`)
      for (const r of rows) ((children[r.order_id] ??= {})[table] ??= []).push(r)
    }),
  )
  const users = userRows.map(rowToUser)
  const orders = orderRows.map((r) => rowsToOrder(r, children[r.id]))
  return {
    settings: rowsToSettings(settingsRows[0], priceRows, bulkyRows),
    staff: users.filter((u) => u.role !== 'rider'),
    riders: users.filter((u) => u.role === 'rider'),
    customers: customerRows.map(rowToCustomer),
    orders,
    supplies: supplyRows.map(rowToSupply),
    supplyLog: supplyLogRows.map(rowToSupplyLog),
    machines: machineRows.map(rowToMachine),
    machineLog: machineLogRows.map(rowToMachineLog),
    expenses: expenseRows.map(rowToExpense),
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
      const { settings, prices, bulky } = settingsToRows(after.settings)
      await upsert(conn, 'settings', settings)
      await conn.query('DELETE FROM service_prices')
      for (const p of prices) await upsert(conn, 'service_prices', p)
      await conn.query('DELETE FROM bulky_items')
      for (const b of bulky) await upsert(conn, 'bulky_items', b)
    }

    const users = diffById([...before.staff, ...before.riders], [...after.staff, ...after.riders])
    for (const u of users.changed) await upsert(conn, 'users', userToRow(u))

    const customers = diffById(before.customers, after.customers)
    for (const c of customers.changed) await upsert(conn, 'customers', customerToRow(c))

    const orders = diffById(before.orders, after.orders)
    for (const o of orders.changed) await writeOrder(conn, o)
    if (orders.removed.length) await conn.query('DELETE FROM orders WHERE id IN (?)', [orders.removed])

    // Inventory. Parents first; a removed supply or machine takes its history with it (ON DELETE CASCADE).
    const supplies = diffById(before.supplies, after.supplies)
    for (const x of supplies.changed) await upsert(conn, 'supplies', supplyToRow(x))
    const machines = diffById(before.machines, after.machines)
    for (const x of machines.changed) await upsert(conn, 'machines', machineToRow(x))
    for (const x of diffById(before.supplyLog, after.supplyLog).changed) await upsert(conn, 'supply_log', supplyLogToRow(x))
    for (const x of diffById(before.machineLog, after.machineLog).changed) await upsert(conn, 'machine_log', machineLogToRow(x))
    if (supplies.removed.length) await conn.query('DELETE FROM supplies WHERE id IN (?)', [supplies.removed])
    if (machines.removed.length) await conn.query('DELETE FROM machines WHERE id IN (?)', [machines.removed])

    const expenses = diffById(before.expenses, after.expenses)
    for (const x of expenses.changed) await upsert(conn, 'expenses', expenseToRow(x))
    if (expenses.removed.length) await conn.query('DELETE FROM expenses WHERE id IN (?)', [expenses.removed])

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

/**
 * @param {{ hadBulkyTable?: boolean }} [known]  db:setup checks this BEFORE schema.sql creates the table
 */
export async function migrate(db = getPool(), known = {}) {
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
  // Picked up: the laundry is in the rider's vehicle on the way to the shop.
  await q("ALTER TABLE orders MODIFY status ENUM('pickup_scheduled','picked_up','received','in_progress','ready','out_for_delivery','claimed','delivered','cancelled') NOT NULL")

  // No temporary passwords: users keep the password the owner sets.
  await q('ALTER TABLE users DROP COLUMN IF EXISTS must_change_password')

  // Customer location pins replace the rider's live GPS.
  if (await q("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rider_locations'").then((r) => r.length)) {
    await q('DROP TABLE rider_locations')
    notes.push('rider live location removed (customers pin their location instead)')
  }
  for (const [col, type] of [['pin_lat', 'DOUBLE'], ['pin_lng', 'DOUBLE'], ['pin_accuracy', 'INT'], ['pinned_at', 'DATETIME(3)'], ['pinned_by', 'VARCHAR(20)']]) {
    await q(`ALTER TABLE customers ADD COLUMN IF NOT EXISTS ${col} ${type} NULL`)
  }

  // Bulky items (comforters…).
  const hadBulky = known.hadBulkyTable ?? (await q("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bulky_items'")).length > 0
  await q('CREATE TABLE IF NOT EXISTS bulky_items (id VARCHAR(40) NOT NULL PRIMARY KEY, label VARCHAR(80) NOT NULL, price DECIMAL(10,2) NOT NULL, sort_order INT NOT NULL DEFAULT 0)')
  await q(
    'CREATE TABLE IF NOT EXISTS order_bulky_items (id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, order_id VARCHAR(20) NOT NULL, item_id VARCHAR(40) NOT NULL, label VARCHAR(80) NOT NULL, qty INT NOT NULL, price DECIMAL(10,2) NOT NULL, extra JSON NULL, FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE)',
  )
  // Starting items for a shop that existed before bulky items (a brand-new shop gets them from its default settings).
  if (!hadBulky && (await q('SELECT 1 FROM settings')).length && !(await q('SELECT 1 FROM bulky_items')).length) {
    const defaults = [['comforter', 'Comforter', 150], ['blanket', 'Blanket', 100], ['curtains', 'Curtains (set)', 120]]
    for (const [i, [id, label, price]] of defaults.entries()) await q('INSERT INTO bulky_items (id, label, price, sort_order) VALUES (?, ?, ?, ?)', [id, label, price, i])
    notes.push('bulky items added: Comforter ₱150, Blanket ₱100, Curtains ₱120 (change them in Settings → Pricing)')
  }
  // The Fold only service was removed: drop its price (no order can use it any more).
  if ((await q("SELECT 1 FROM service_prices WHERE service_id = 'fold'")).length) {
    await q("DELETE FROM service_prices WHERE service_id = 'fold'")
    notes.push('Fold only service removed')
  }

  const columns = async (table) =>
    new Set((await q('SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table])).map((r) => r.c))
  const addColumns = async (table, list, after) => {
    const have = await columns(table)
    const missing = list.filter(([c]) => !have.has(c))
    for (const [c, type] of missing) await q(`ALTER TABLE ${table} ADD COLUMN ${c} ${type} AFTER ${after}`)
    return missing.length
  }
  // Temporary slot limit, set by the owner (5 to start).
  if (await addColumns('settings', [['temp_slots', 'INT NULL DEFAULT 5']], 'daily_sessions')) notes.push('settings: temporary slot limit added (5 per day; change it in Settings)')
  // Temporary slot: its own column (it was kept in `extra` at first).
  if (await addColumns('orders', [['overflow_slots', 'TINYINT NULL']], 'wash_date')) notes.push('orders: temporary slot column added')
  const moved = await q(
    "UPDATE orders SET overflow_slots = JSON_EXTRACT(extra, '$.overflow'), extra = NULLIF(JSON_REMOVE(extra, '$.overflow'), '{}') WHERE JSON_EXTRACT(extra, '$.overflow') IS NOT NULL",
  )
  if (moved.affectedRows) notes.push(`temporary slot moved to its column for ${moved.affectedRows} order(s)`)
  // No pickup schedule: an order claimed at the shop has no promised time any more.
  const cleared = await q("UPDATE orders SET promised_at = NULL WHERE return_method = 'shop_pickup' AND promised_at IS NOT NULL")
  if (cleared.affectedRows) notes.push(`pickup times cleared from ${cleared.affectedRows} order(s) claimed at the shop`)

  // Rider cash handed in to staff.
  if (
    await addColumns(
      'payments',
      [['handed_in_by', 'VARCHAR(40) NULL']],
      'removed_by',
    )
  ) notes.push('payments: hand-in column added')
  if (
    await addColumns(
      'orders',
      [['rider_cash_handed_in_at', 'DATETIME(3) NULL'], ['rider_cash_by', 'VARCHAR(40) NULL'], ['rider_cash_at', 'DATETIME(3) NULL'], ['rider_cash_amount', 'DECIMAL(10,2) NULL']],
      'closed_at',
    )
  ) notes.push('orders: rider cash columns added')
  // The earlier cash-turnover design is gone: drop its link, column and table.
  const fk = await q("SELECT CONSTRAINT_NAME AS n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND CONSTRAINT_NAME = 'fk_payments_turnover'")
  if (fk.length) await q('ALTER TABLE payments DROP FOREIGN KEY fk_payments_turnover')
  const paymentCols = await columns('payments')
  if (paymentCols.has('turnover_id')) {
    await q('ALTER TABLE payments DROP COLUMN turnover_id')
    notes.push('payments.turnover_id removed (cash turnover replaced by staff recording handed-in cash)')
  }
  // E-wallet verification was removed too.
  const old = ['verified_at', 'verified_by', 'problem_note', 'problem_at', 'problem_by'].filter((c) => paymentCols.has(c))
  for (const c of old) await q(`ALTER TABLE payments DROP COLUMN ${c}`)
  if (old.length) notes.push('payments: e-wallet verification columns removed')
  if ((await q("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cash_turnovers'")).length) {
    await q('DROP TABLE cash_turnovers')
    notes.push('cash_turnovers table removed')
  }

  // Inventory (supplies and machines).
  const hadInventory = (await q("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'supplies'")).length > 0
  for (const sql of INVENTORY_TABLES) await q(sql)
  await q(EXPENSES_TABLE)
  if (!hadInventory) notes.push('inventory tables added (supplies, machines and their history)')
  if (await addColumns('supplies', [['per_session', 'DECIMAL(10,2) NOT NULL DEFAULT 0']], 'low_at')) notes.push('supplies: amount used per washing session added')
  if (await addColumns('supply_log', [['order_id', 'VARCHAR(20) NULL']], 'qty_after')) notes.push('supply_log: order column added')
  return notes
}

/** Money spent: same table as in schema.sql, for databases made before the profit report. */
const EXPENSES_TABLE = `CREATE TABLE IF NOT EXISTS expenses (
  id VARCHAR(40) NOT NULL PRIMARY KEY, spent_on DATE NOT NULL, category VARCHAR(20) NOT NULL, amount DECIMAL(10,2) NOT NULL,
  note VARCHAR(200) NULL, by_user VARCHAR(40) NULL, source VARCHAR(10) NULL, ref_id VARCHAR(40) NULL, created_at DATETIME(3) NULL,
  extra JSON NULL, INDEX idx_expenses_date (spent_on))`

/** Same tables as in schema.sql, for databases made before inventory existed. */
const INVENTORY_TABLES = [
  `CREATE TABLE IF NOT EXISTS supplies (
    id VARCHAR(40) NOT NULL PRIMARY KEY, name VARCHAR(80) NOT NULL, category VARCHAR(20) NOT NULL DEFAULT 'other',
    unit VARCHAR(20) NOT NULL DEFAULT 'pcs', qty DECIMAL(10,2) NOT NULL DEFAULT 0, low_at DECIMAL(10,2) NOT NULL DEFAULT 0, per_session DECIMAL(10,2) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NULL, updated_at DATETIME(3) NULL, extra JSON NULL, UNIQUE INDEX uq_supplies_name (name))`,
  `CREATE TABLE IF NOT EXISTS supply_log (
    id VARCHAR(40) NOT NULL PRIMARY KEY, supply_id VARCHAR(40) NOT NULL, kind VARCHAR(10) NOT NULL,
    change_qty DECIMAL(10,2) NOT NULL, qty_after DECIMAL(10,2) NOT NULL, order_id VARCHAR(20) NULL, note VARCHAR(200) NULL, by_user VARCHAR(40) NULL,
    at DATETIME(3) NOT NULL, extra JSON NULL, INDEX idx_supply_log_supply (supply_id, at),
    FOREIGN KEY (supply_id) REFERENCES supplies(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS machines (
    id VARCHAR(40) NOT NULL PRIMARY KEY, name VARCHAR(80) NOT NULL, kind VARCHAR(10) NOT NULL DEFAULT 'washer',
    status ENUM('working','needs_repair','under_repair') NOT NULL DEFAULT 'working', note VARCHAR(300) NULL,
    last_serviced_at DATETIME(3) NULL, created_at DATETIME(3) NULL, updated_at DATETIME(3) NULL, extra JSON NULL,
    UNIQUE INDEX uq_machines_name (name))`,
  `CREATE TABLE IF NOT EXISTS machine_log (
    id VARCHAR(40) NOT NULL PRIMARY KEY, machine_id VARCHAR(40) NOT NULL,
    status ENUM('working','needs_repair','under_repair') NOT NULL, note VARCHAR(300) NULL, by_user VARCHAR(40) NULL,
    at DATETIME(3) NOT NULL, extra JSON NULL, INDEX idx_machine_log_machine (machine_id, at),
    FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE)`,
]
