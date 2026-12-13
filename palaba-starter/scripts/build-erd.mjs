// Draws the Palaba ERD (crow's foot notation) from the MySQL schema in
// server/db/schema.sql, as SVG in docs/sia101/diagrams/:
//   erd.svg        every column (for the document)
//   erd-slide.svg  keys and main columns only (for the slide)
// Usage: node scripts/build-erd.mjs   (then export PNG, see the end of this file)
import { writeFileSync } from 'node:fs'

const OUT = 'docs/sia101/diagrams/'
const NAVY = '#232F5C'
const ACC = '#3D7BEA'
const MUTED = '#5B6785'
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// [column, type, key?, inSlide?]  key: PK | FK | UQ | PK,FK
const T = {
  customers: [['id', 'VARCHAR(40)', 'PK', 1], ['name', 'VARCHAR(120)', '', 1], ['mobile', 'VARCHAR(20)', '', 1], ['address', 'VARCHAR(255)'], ['landmark', 'VARCHAR(255)'], ['notes', 'TEXT'], ['created_at', 'DATETIME(3)']],
  users: [
    ['id', 'VARCHAR(40)', 'PK', 1], ['role', "ENUM(owner,staff,rider)", '', 1], ['name', 'VARCHAR(120)', '', 1], ['mobile', 'VARCHAR(20)', 'UQ', 1],
    ['username', 'VARCHAR(60)', 'UQ', 1], ['password_hash', 'VARCHAR(100)', '', 1], ['active', 'TINYINT(1)'], ['pending', 'TINYINT(1)'],
    ['must_change_password', 'TINYINT(1)'], ['reset_code', 'VARCHAR(100)'], ['reset_expires_at', 'DATETIME(3)'], ['reset_tries', 'INT'], ['created_at', 'DATETIME(3)'],
  ],
  sessions: [['token', 'CHAR(64)', 'PK', 1], ['user_id', 'VARCHAR(40)', 'FK', 1], ['app', 'ENUM(staff,rider)', '', 1], ['created_at', 'DATETIME(3)'], ['expires_at', 'DATETIME(3)', '', 1]],
  orders: [
    ['id', 'VARCHAR(20)', 'PK', 1], ['tracking_code', 'VARCHAR(12)', 'UQ', 1], ['customer_id', 'VARCHAR(40)', 'FK', 1], ['type', 'ENUM(drop_off,home_pickup)', '', 1],
    ['return_method', 'ENUM(shop_pickup,…)', '', 1], ['service', 'VARCHAR(40)', '', 1], ['status', 'ENUM(8 statuses)', '', 1], ['kg', 'DECIMAL(8,3)', '', 1],
    ['bags', 'INT'], ['rush', 'TINYINT(1)', '', 1], ['payment_option', 'VARCHAR(30)', '', 1], ['rate_session_price', 'DECIMAL(10,2)'], ['rate_pickup_fee', 'DECIMAL(10,2)'],
    ['rate_delivery_fee', 'DECIMAL(10,2)'], ['rate_rush_fee', 'DECIMAL(10,2)'], ['wash_date', 'DATE', '', 1], ['promised_at', 'DATETIME(3)'], ['rider_id', 'VARCHAR(40)', 'FK*', 1],
    ['weighed_by', 'VARCHAR(10)'], ['weighed_by_id', 'VARCHAR(40)'], ['weighed_at', 'DATETIME(3)'], ['pickup_date', 'DATE'], ['pickup_address', 'VARCHAR(255)'],
    ['pickup_landmark', 'VARCHAR(255)'], ['delivery_address', 'VARCHAR(255)'], ['delivery_landmark', 'VARCHAR(255)'], ['notes', 'TEXT'], ['cancel_reason', 'VARCHAR(255)'],
    ['cancel_note', 'VARCHAR(255)'], ['created_at', 'DATETIME(3)', '', 1], ['picked_up_at', 'DATETIME(3)'], ['started_at', 'DATETIME(3)'], ['ready_at', 'DATETIME(3)'], ['closed_at', 'DATETIME(3)'],
  ],
  payments: [
    ['id', 'INT AUTO_INCREMENT', 'PK', 1], ['order_id', 'VARCHAR(20)', 'FK', 1], ['method', 'VARCHAR(20)', '', 1], ['reference', 'VARCHAR(60)'], ['amount', 'DECIMAL(10,2)', '', 1],
    ['paid_at', 'DATETIME(3)', '', 1], ['recorded_by', 'VARCHAR(40)'], ['refunded_at', 'DATETIME(3)'], ['refunded_by', 'VARCHAR(40)'], ['removed_at', 'DATETIME(3)', '', 1], ['removed_by', 'VARCHAR(40)'],
    ['turnover_id', 'VARCHAR(40)', 'FK', 1], ['verified_at', 'DATETIME(3)', '', 1], ['verified_by', 'VARCHAR(40)'],
    ['problem_note', 'VARCHAR(255)'], ['problem_at', 'DATETIME(3)'], ['problem_by', 'VARCHAR(40)'],
  ],
  cash_turnovers: [
    ['id', 'VARCHAR(40)', 'PK', 1], ['rider_id', 'VARCHAR(40)', 'FK*', 1], ['at', 'DATETIME(3)', '', 1], ['by_user', 'VARCHAR(40)', '', 1],
    ['expected', 'DECIMAL(10,2)', '', 1], ['received', 'DECIMAL(10,2)', '', 1], ['note', 'VARCHAR(255)'],
  ],
  order_status_history: [['id', 'INT AUTO_INCREMENT', 'PK', 1], ['order_id', 'VARCHAR(20)', 'FK', 1], ['status', 'VARCHAR(30)', '', 1], ['at', 'DATETIME(3)', '', 1], ['by_user', 'VARCHAR(40)', '', 1], ['is_undo', 'TINYINT(1)'], ['undid', 'VARCHAR(30)']],
  order_items: [['id', 'INT AUTO_INCREMENT', 'PK', 1], ['order_id', 'VARCHAR(20)', 'FK', 1], ['name', 'VARCHAR(120)', '', 1], ['qty', 'INT', '', 1]],
  order_texts: [['id', 'INT AUTO_INCREMENT', 'PK', 1], ['order_id', 'VARCHAR(20)', 'FK', 1], ['kind', 'VARCHAR(40)', '', 1], ['sent_to', 'VARCHAR(20)'], ['at', 'DATETIME(3)', '', 1]],
  trip_issues: [['id', 'INT AUTO_INCREMENT', 'PK', 1], ['order_id', 'VARCHAR(20)', 'FK', 1], ['trip', 'ENUM(pickup,delivery)', '', 1], ['reason', 'VARCHAR(255)', '', 1], ['next_step', 'VARCHAR(30)'], ['note', 'VARCHAR(255)'], ['at', 'DATETIME(3)', '', 1], ['by_user', 'VARCHAR(40)']],
  rider_calls: [['id', 'INT AUTO_INCREMENT', 'PK', 1], ['order_id', 'VARCHAR(20)', 'FK', 1], ['at', 'DATETIME(3)', '', 1], ['by_user', 'VARCHAR(40)']],
  rider_locations: [['order_id', 'VARCHAR(20)', 'PK,FK', 1], ['lat', 'DOUBLE', '', 1], ['lng', 'DOUBLE', '', 1], ['accuracy', 'INT'], ['at', 'DATETIME(3)', '', 1]],
  settings: [
    ['id', 'TINYINT (always 1)', 'PK', 1], ['shop_name', 'VARCHAR(120)', '', 1], ['shop_phone', 'VARCHAR(20)'], ['shop_address', 'VARCHAR(255)'], ['ebank_info', 'VARCHAR(255)'],
    ['pickup_fee', 'DECIMAL(10,2)', '', 1], ['delivery_fee', 'DECIMAL(10,2)', '', 1], ['rush_fee', 'DECIMAL(10,2)', '', 1], ['daily_sessions', 'INT', '', 1], ['unclaimed_after_days', 'INT', '', 1],
  ],
  service_prices: [['service_id', 'VARCHAR(40)', 'PK', 1], ['price', 'DECIMAL(10,2)', '', 1]],
}

function build({ slide }) {
  const ROW = slide ? 22 : 19
  const HEAD = slide ? 34 : 30
  const FS = slide ? 14 : 12.5
  const W = slide ? 290 : 300
  const cols = (name) => T[name].filter((c) => !slide || c[3])
  const heightOf = (name) => HEAD + cols(name).length * ROW + 6
  const parts = []
  const box = {}

  function entity(name, x, y, { config = false, w: Wd = W } = {}) {
    const W = Wd
    const rows = cols(name)
    const h = heightOf(name)
    box[name] = { x, y, w: W, h, r: x + W, b: y + h, cx: x + W / 2, rowY: (col) => y + HEAD + rows.findIndex((c) => c[0] === col) * ROW + ROW / 2 + 3 }
    parts.push(
      `<rect x="${x}" y="${y}" width="${W}" height="${h}" rx="6" fill="#fff" stroke="${NAVY}" stroke-width="1.6"/>`,
      `<path d="M${x},${y + HEAD} V${y + 6} a6,6 0 0 1 6,-6 H${x + W - 6} a6,6 0 0 1 6,6 V${y + HEAD} z" fill="${config ? '#5B6785' : NAVY}"/>`,
      `<text x="${x + W / 2}" y="${y + HEAD / 2 + FS * 0.38}" text-anchor="middle" font-size="${FS + 1.5}" font-weight="700" fill="#fff">${esc(name)}</text>`,
    )
    rows.forEach(([col, type, key = ''], i) => {
      const ry = y + HEAD + 3 + i * ROW
      const ty = ry + ROW / 2 + FS * 0.36
      if (key.includes('PK')) parts.push(`<rect x="${x + 1}" y="${ry}" width="${W - 2}" height="${ROW}" fill="#EEF3FD"/>`)
      if (key) {
        const color = key.includes('PK') ? ACC : key.startsWith('FK') ? '#B7791F' : MUTED
        parts.push(`<text x="${x + 8}" y="${ty}" font-size="${FS - 2.5}" font-weight="700" fill="${color}">${esc(key)}</text>`)
      }
      parts.push(
        `<text x="${x + 46}" y="${ty}" font-size="${FS}" fill="${NAVY}"${key.includes('PK') ? ' font-weight="700"' : ''}>${esc(col)}</text>`,
        `<text x="${x + W - 8}" y="${ty}" text-anchor="end" font-size="${FS - 2}" fill="${MUTED}">${esc(type)}</text>`,
      )
    })
    return box[name]
  }

  // Crow's foot end marks. p = the point on the entity's edge, d = unit direction INTO the entity.
  function mark(p, d, kind) {
    const n = [-d[1], d[0]]
    const at = (k, s = 0) => [p[0] - d[0] * k + n[0] * s, p[1] - d[1] * k + n[1] * s]
    const seg = (a, b) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${NAVY}" stroke-width="1.6"/>`
    const bar = (k) => seg(at(k, -7), at(k, 7))
    const circle = (k) => `<circle cx="${at(k)[0]}" cy="${at(k)[1]}" r="5" fill="#fff" stroke="${NAVY}" stroke-width="1.6"/>`
    const crow = () => seg(at(13), p) + seg(at(13), at(0, -8)) + seg(at(13), at(0, 8))
    return {
      one: bar(7) + bar(13),
      zeroOne: bar(7) + circle(18),
      oneMany: crow() + bar(18),
      zeroMany: crow() + circle(22),
    }[kind]
  }

  /** Line through `pts` (first and last on entity edges) with a mark at each end, and an optional label. */
  function rel(pts, startKind, endKind, label, { dashed = false, labelAt = 0.5, labelDy = -8, labelSeg, labelLeft = false } = {}) {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ')
    parts.push(`<path d="${d}" fill="none" stroke="${NAVY}" stroke-width="1.6"${dashed ? ' stroke-dasharray="6 4"' : ''}/>`)
    const unit = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
    }
    parts.push(mark(pts[0], unit(pts[1], pts[0]), startKind), mark(pts.at(-1), unit(pts.at(-2), pts.at(-1)), endKind))
    if (label) {
      // label on the longest segment
      let best = 0
      if (labelSeg != null) best = labelSeg < 0 ? pts.length - 1 + labelSeg : labelSeg
      else       for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) > Math.hypot(pts[best + 1][0] - pts[best][0], pts[best + 1][1] - pts[best][1])) best = i - 1
      const a = pts[best], b = pts[best + 1]
      const lx = a[0] + (b[0] - a[0]) * labelAt, ly = a[1] + (b[1] - a[1]) * labelAt
      const vertical = a[0] === b[0]
      parts.push(
        vertical
          ? `<text x="${labelLeft ? lx - 6 : lx + 6}" y="${ly}"${labelLeft ? ' text-anchor="end"' : ''} font-size="${FS - 1.5}" font-style="italic" fill="${MUTED}">${esc(label)}</text>`
          : `<text x="${lx}" y="${ly + labelDy}" text-anchor="middle" font-size="${FS - 1.5}" font-style="italic" fill="${MUTED}">${esc(label)}</text>`,
      )
    }
  }

  // ── layout ─────────────────────────────────────────────────────────
  const G = slide ? 110 : 110 // gap between columns (room for relationship labels)
  const X1 = 30, X2 = X1 + W + G, X3 = X2 + W + G, X4 = X3 + W + G
  const TOP = 70

  entity('customers', X1, TOP)
  entity('users', X1, box.customers.b + (slide ? 50 : 60))
  entity('sessions', X1, box.users.b + 60)
  entity('orders', X2, TOP)

  const RIGHT = slide ? ['payments', 'order_status_history'] : ['payments', 'order_status_history', 'order_items', 'order_texts']
  const BOTTOM = slide ? ['order_items', 'order_texts', 'trip_issues', 'rider_calls', 'rider_locations'] : ['trip_issues', 'rider_calls', 'rider_locations']
  // children of orders, right of it
  let y = TOP
  for (const name of RIGHT) {
    entity(name, X3, y)
    y = box[name].b + (slide ? 40 : 28)
  }
  // shop configuration (no links to orders: prices are copied into each order)
  entity('settings', X4, TOP, { config: true })
  entity('service_prices', X4, box.settings.b + 70, { config: true })
  entity('cash_turnovers', X4, box.service_prices.b + (slide ? 60 : 70))

  // children of orders, below it
  const belowY = Math.max(box.orders.b, box[RIGHT.at(-1)].b, box.sessions.b - (slide ? -20 : 40), box.cash_turnovers.b - 20) + 80
  if (slide) {
    const bw = 236, gap = (X4 + W - X1 - BOTTOM.length * bw) / (BOTTOM.length - 1)
    BOTTOM.forEach((name, i) => entity(name, X1 + i * (bw + gap), belowY, { w: bw }))
  } else {
    entity('trip_issues', X2, belowY)
    entity('rider_calls', X3, belowY)
    entity('rider_locations', X4, belowY)
  }

  // ── relationships ──────────────────────────────────────────────────
  const o = box.orders
  {
    const yy = box.customers.rowY('id')
    rel([[box.customers.r, yy], [o.x, yy]], 'one', 'zeroMany', 'places')
  }
  {
    const yy = box.users.y + 70
    rel([[box.users.r, yy], [o.x, yy]], 'zeroOne', 'zeroMany', 'rider assigned to', { dashed: true })
  }
  rel([[box.users.cx, box.users.b], [box.users.cx, box.sessions.y]], 'one', 'zeroMany', 'logs in with')

  const LABELS = {
    payments: ['zeroMany', 'paid by'],
    order_status_history: ['oneMany', 'status changes'],
    order_items: ['zeroMany', 'clothes'],
    order_texts: ['zeroMany', 'texts sent'],
    trip_issues: ['zeroMany', 'not-done reports'],
    rider_calls: ['zeroMany', 'rider calls'],
    rider_locations: ['zeroOne', 'live GPS'],
  }
  RIGHT.forEach((name) => {
    const [kind, label] = LABELS[name]
    const yy = box[name].y + HEAD + ROW
    if (yy <= o.b - 10) rel([[o.r, yy], [box[name].x, yy]], 'one', kind, label, { labelDy: -6 })
    else {
      const trunkX = o.r + G / 2
      rel([[o.r, o.b - 20], [trunkX, o.b - 20], [trunkX, yy], [box[name].x, yy]], 'one', kind, label)
    }
  })
  if (slide) {
    // one shared line from orders down to the row of tables below
    const busY = belowY - 40
    BOTTOM.forEach((name) => {
      const [kind, label] = LABELS[name]
      const b = box[name]
      rel([[o.cx, o.b], [o.cx, busY], [b.cx, busY], [b.cx, b.y]], 'one', kind, label, { labelSeg: -1, labelAt: 0.25 })
    })
  } else {
    rel([[o.cx, o.b], [o.cx, box.trip_issues.y]], 'one', 'zeroMany', 'not-done reports')
    // both run below the right-hand column, then down into their tables
    const callsY = box.trip_issues.y - 26
    const gpsY = box.trip_issues.y - 50
    rel([[o.r - 50, o.b], [o.r - 50, callsY], [box.rider_calls.cx, callsY], [box.rider_calls.cx, box.rider_calls.y]], 'one', 'zeroMany', 'rider calls', { labelAt: 0.75 })
    rel([[o.r - 20, o.b], [o.r - 20, gpsY], [box.rider_locations.cx, gpsY], [box.rider_locations.cx, box.rider_locations.y]], 'one', 'zeroOne', 'live GPS', { labelAt: 0.85 })
  }
  rel([[box.settings.cx, box.settings.b], [box.settings.cx, box.service_prices.y]], 'one', 'oneMany', 'price list', { dashed: true })
  {
    // rider cash counted at the end of the day: one turnover covers many cash payments
    const yy = box.cash_turnovers.y + HEAD + ROW
    const midX = box.payments.r + (box.cash_turnovers.x - box.payments.r) / 2
    const py = box.payments.rowY('turnover_id')
    rel([[box.cash_turnovers.x, yy], [midX, yy], [midX, py], [box.payments.r, py]], 'zeroOne', 'zeroMany', 'cash turnover', { labelSeg: 1, labelAt: slide ? 0.75 : (box.payments.b + 32 - py) / (yy - py), labelLeft: true })
  }

  // ── title, legend ──────────────────────────────────────────────────
  const width = X4 + W + 30
  const height = Math.max(...BOTTOM.map((n) => box[n].b), box.service_prices.b) + (slide ? 120 : 140)
  const ly = height - (slide ? 92 : 110)
  const legend = [
    `<text x="${X1}" y="40" font-size="${FS + 8}" font-weight="700" fill="${NAVY}">Palaba database (MySQL) — Entity Relationship Diagram</text>`,
    `<text x="${X1}" y="${ly}" font-size="${FS}" font-weight="700" fill="${NAVY}">Legend</text>`,
  ]
  const items = [['one', 'exactly one'], ['zeroOne', 'zero or one'], ['oneMany', 'one or many'], ['zeroMany', 'zero or many']]
  items.forEach(([kind, text], i) => {
    const lx = X1 + i * 200, yy = ly + 26
    legend.push(`<line x1="${lx}" y1="${yy}" x2="${lx + 46}" y2="${yy}" stroke="${NAVY}" stroke-width="1.6"/>`, mark([lx + 46, yy], [1, 0], kind), `<text x="${lx + 58}" y="${yy + 4}" font-size="${FS - 1}" fill="${NAVY}">${text}</text>`)
  })
  const notes = [
    'PK primary key · FK foreign key (enforced by MySQL) · UQ unique · FK* and dashed line: link checked by the app, not by MySQL (old orders keep it when a rider account is deleted).',
    `Every table also has an "extra" JSON column for fields added later.${slide ? ' Full column list: erd.svg.' : ''} Prices from settings/service_prices are copied into each order (rate_*), so later price changes don't affect old orders.`,
  ]
  notes.forEach((t, i) => legend.push(`<text x="${X1}" y="${ly + 56 + i * (FS + 6)}" font-size="${FS - 1.5}" fill="${MUTED}">${esc(t)}</text>`))
  legend.push(`<text x="${X4}" y="${TOP - 10}" font-size="${FS - 1}" font-weight="700" fill="${MUTED}">Shop configuration</text>`)
  legend.push(`<text x="${X4}" y="${box.cash_turnovers.y - 10}" font-size="${FS - 1}" font-weight="700" fill="${MUTED}">Payment checks</text>`)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${legend.join('')}${parts.join('')}</svg>`
}

for (const [file, slide] of [['erd.svg', false], ['erd-slide.svg', true]]) {
  const svg = build({ slide })
  writeFileSync(OUT + file, svg)
  console.log('wrote', file, svg.match(/viewBox="0 0 (\d+) (\d+)"/).slice(1).join(' x '))
}

// PNG (2x): open each SVG in headless Chrome, e.g.
//   chrome --headless --screenshot=erd.png --window-size=W,H --force-device-scale-factor=2 file:///…/erd.svg
