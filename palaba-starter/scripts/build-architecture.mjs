// Draws the Phase 2 system architecture for Slide 5 (16:9) as
// docs/sia101/diagrams/architecture-phase2.svg (+ PNG export, see the end).
// Usage: node scripts/build-architecture.mjs
import { writeFileSync } from 'node:fs'

const OUT = 'docs/sia101/diagrams/architecture-phase2.svg'
const W = 1600, H = 900
const NAVY = '#232F5C', ACC = '#3D7BEA', MUTED = '#5B6785', LINE = '#7A86A8', TINT = '#EEF3FD', SOFT = '#F6F8FC'
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const parts = []

function text(x, y, str, { size = 17, weight = 400, fill = NAVY, anchor = 'start', italic = false } = {}) {
  parts.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${italic ? ' font-style="italic"' : ''}>${esc(str)}</text>`)
}

/** Box with a bold title and body lines. `accent` = blue border + tint. */
function box(x, y, w, h, title, lines = [], { accent = false, fill = '#fff', center = false, titleSize = 19, lineSize = 15 } = {}) {
  parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${accent ? TINT : fill}" stroke="${accent ? ACC : NAVY}" stroke-width="${accent ? 2.5 : 1.8}"/>`)
  const tx = center ? x + w / 2 : x + 18
  const anchor = center ? 'middle' : 'start'
  text(tx, y + 32, title, { size: titleSize, weight: 700, anchor })
  lines.forEach((l, i) => text(tx, y + 58 + i * 22, l, { size: lineSize, fill: MUTED, anchor }))
  return { x, y, w, h, r: x + w, b: y + h, cx: x + w / 2, cy: y + h / 2 }
}

function arrow(pts, { both = false, dashed = false, color = LINE } = {}) {
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ')
  parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2"${dashed ? ' stroke-dasharray="7 5"' : ''} marker-end="url(#a)"${both ? ' marker-start="url(#a)"' : ''}/>`)
}

// ── title ────────────────────────────────────────────────────────────
text(40, 52, 'Palaba system architecture', { size: 34, weight: 700 })
text(40, 84, 'Three tiers: every request goes through the Express API, which checks the login and role before anything reaches MySQL.', { size: 18, fill: MUTED })

// ── column 1: users and devices ──────────────────────────────────────
text(40, 132, 'USERS & DEVICES', { size: 14, weight: 700, fill: MUTED })
const owner = box(40, 148, 270, 120, 'Owner & staff', ['Laptop at the counter', 'orders, payments, settings'])
const rider = box(40, 287, 270, 120, 'Rider', ['Own phone, on the road', 'trips, pins the customer spot'])
const cust = box(40, 426, 270, 120, 'Customer', ['Own phone, no login', 'QR, Track page, pins location'])

// ── column 2: React app ──────────────────────────────────────────────
text(390, 132, 'PRESENTATION TIER', { size: 14, weight: 700, fill: MUTED })
const react = box(390, 148, 330, 398, 'React web app (Vite)', [
  'One app, works on laptop and phone',
  '',
  'One /login for every role',
  '→ owner / staff: Dashboard',
  '→ rider: Today’s trips',
  '→ customer: /track, /t/<code>',
  '',
  'src/api/http.js sends every call',
  'to /api with the login token',
  '',
  'Changes from other devices',
  'show within 10 seconds',
])
for (const c of [owner, rider, cust]) arrow([[c.r, c.cy], [react.x, c.cy]])

// ── column 3: Express API ────────────────────────────────────────────
text(820, 132, 'APPLICATION TIER', { size: 14, weight: 700, fill: MUTED })
parts.push(`<rect x="820" y="148" width="420" height="398" rx="14" fill="${TINT}" stroke="${ACC}" stroke-width="2.5"/>`)
text(840, 182, 'Express REST API (Node.js)', { size: 20, weight: 700 })
text(840, 206, 'about 50 routes under /api', { size: 15, fill: MUTED })
const s1 = box(840, 222, 380, 96, '1  Login and roles', ['token → user · owner / staff / rider check', 'bcrypt passwords · 10 wrong tries → 15 min block'], { titleSize: 17, lineSize: 14 })
const s2 = box(840, 330, 380, 96, '2  Business rules (src/api, src/utils)', ['prices, statuses, payments, slots, texts', 'the same code the 211 tests check'], { titleSize: 17, lineSize: 14 })
const s3 = box(840, 438, 380, 96, '3  Save engine', ['one change at a time, only changed records', 'one transaction: all or nothing'], { titleSize: 17, lineSize: 14 })
arrow([[s1.cx, s1.b], [s2.cx, s2.y]])
arrow([[s2.cx, s2.b], [s3.cx, s3.y]])
arrow([[react.r, 347], [820, 347]], { both: true })
text(770, 323, 'HTTPS', { size: 15, weight: 700, anchor: 'middle' })
text(770, 375, 'REST + JSON', { size: 14, fill: MUTED, anchor: 'middle' })

// ── column 4: MySQL ──────────────────────────────────────────────────
text(1320, 132, 'DATA TIER', { size: 14, weight: 700, fill: MUTED })
{
  const x = 1320, y = 160, w = 240, h = 386, ry = 22
  parts.push(
    `<path d="M${x},${y + ry} a${w / 2},${ry} 0 0 1 ${w},0 v${h - 2 * ry} a${w / 2},${ry} 0 0 1 ${-w},0 z" fill="#fff" stroke="${NAVY}" stroke-width="1.8"/>`,
    `<path d="M${x},${y + ry} a${w / 2},${ry} 0 0 0 ${w},0" fill="none" stroke="${NAVY}" stroke-width="1.8"/>`,
  )
  text(x + w / 2, y + 100, 'MySQL', { size: 22, weight: 700, anchor: 'middle' })
  text(x + w / 2, y + 126, '(XAMPP MariaDB)', { size: 15, fill: MUTED, anchor: 'middle' })
  ;['database palaba', '14 tables', '', 'users, sessions,', 'customers (+ pin),', 'orders, payments,', 'texts, trips, settings'].forEach((l, i) =>
    text(x + w / 2, y + 170 + i * 22, l, { size: 15, fill: MUTED, anchor: 'middle' }),
  )
}
arrow([[1240, s3.cy], [1320, s3.cy]], { both: true })
text(1280, s3.cy - 30, 'SQL', { size: 15, weight: 700, anchor: 'middle' })
text(1280, s3.cy + 30, '1 transaction', { size: 13, fill: MUTED, anchor: 'middle' })

// ── outside services ─────────────────────────────────────────────────
text(390, 594, 'OUTSIDE SERVICES', { size: 14, weight: 700, fill: MUTED })
const maps = box(390, 606, 330, 96, 'Maps', ['OpenStreetMap: customer pin map', 'Google Maps directions to the pin'], { fill: SOFT })
const sms = box(820, 606, 205, 96, 'SMS texts', ['Semaphore (production)', 'Android phone (demo)'], { fill: SOFT, lineSize: 14 })
const pay = box(1035, 606, 205, 96, 'Online pay', ['PayMongo: GCash,', 'Maya, card (demo: sim)'], { fill: SOFT, lineSize: 14 })
arrow([[react.cx, react.b], [react.cx, maps.y]], { dashed: true })
arrow([[sms.cx, 546], [sms.cx, sms.y]], { dashed: true })
arrow([[pay.cx, 546], [pay.cx, pay.y]], { dashed: true })

// ── deployment ───────────────────────────────────────────────────────
text(40, 744, 'DEPLOYMENT', { size: 14, weight: 700, fill: MUTED })
box(40, 758, 740, 108, 'Demo (defense)', [
  'Laptop runs API + MySQL; Cloudflare tunnel gives a public HTTPS link',
  'Texts through an Android phone (no links) · backup: npm run lan',
])
box(820, 758, 740, 108, 'Production', [
  'Cloud hosting, single-tenant per shop: HTTPS domain, managed MySQL,',
  'daily backups · Semaphore texts with links · later: multi-tenant SaaS',
], { accent: true })

// ── legend ───────────────────────────────────────────────────────────
parts.push(`<line x1="1320" y1="630" x2="1370" y2="630" stroke="${LINE}" stroke-width="2.2" marker-end="url(#a)"/>`)
text(1382, 635, 'request / data', { size: 14, fill: MUTED })
parts.push(`<line x1="1320" y1="660" x2="1370" y2="660" stroke="${LINE}" stroke-width="2.2" stroke-dasharray="7 5" marker-end="url(#a)"/>`)
text(1382, 665, 'outside service', { size: 14, fill: MUTED })
parts.push(`<rect x="1320" y="682" width="50" height="22" rx="5" fill="${TINT}" stroke="${ACC}" stroke-width="2"/>`)
text(1382, 698, 'where security is enforced', { size: 14, fill: MUTED })

const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">` +
  `<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${LINE}"/></marker></defs>` +
  `<rect width="100%" height="100%" fill="#fff"/>${parts.join('')}</svg>`
writeFileSync(OUT, svg)
console.log('wrote', OUT, W, 'x', H)

// PNG (2x): chrome --headless --screenshot=architecture-phase2.png --window-size=1600,900 --force-device-scale-factor=2 file:///…/architecture-phase2.svg
