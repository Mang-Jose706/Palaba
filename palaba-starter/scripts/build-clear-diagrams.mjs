// Clearer versions of the Palaba architecture diagram and Level 1 data flow diagram.
// Run: node scripts/build-clear-diagrams.mjs   (writes SVG files; PNG/PDF are made from them)
// Output: docs/sia101/diagrams/architecture-clear.svg and dfd-level1-clear.svg
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'sia101', 'diagrams') + path.sep
const NAVY = '#1B2A5E'
const BLUE = '#2563EB'
const PURPLE = '#7C3AED'
const TEAL = '#0F766E'
const ORANGE = '#C2410C'
const GRAY = '#5B6475'
const AMBER = '#B45309'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

class Svg {
  constructor(w, h, fs = 21, pad = 0) {
    this.w = w
    this.h = h
    this.pad = pad
    this.titleText = null
    this.fs = fs
    this.back = [] // boxes, zones
    this.paths = [] // arrows (drawn with hops)
    this.front = [] // labels, pills
  }
  text(x, y, lines, { size = this.fs, weight = 400, fill = NAVY, anchor = 'middle', lh = 1.22 } = {}) {
    const ls = Array.isArray(lines) ? lines : String(lines).split('\n')
    const y0 = y - ((ls.length - 1) * size * lh) / 2
    const t = ls.map((l, i) => `<tspan x="${x}" y="${(y0 + i * size * lh + size * 0.35).toFixed(1)}">${esc(l)}</tspan>`).join('')
    return `<text text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}">${t}</text>`
  }
  zone(x, y, w, h, { fill = '#F4F7FB', stroke = '#DCE3EE', dashed = false } = {}) {
    this.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${fill}" stroke="${stroke}" stroke-width="1.5"${dashed ? ' stroke-dasharray="8 6"' : ''}/>`)
  }
  box(x, y, w, h, lines, { fill = '#FFFFFF', stroke = NAVY, dashed = false, rx = 10, size = this.fs, weight = 400, color = NAVY, titleLines = 0, subSize } = {}) {
    this.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"${dashed ? ' stroke-dasharray="10 6"' : ''}/>`)
    const ls = Array.isArray(lines) ? lines : String(lines).split('\n')
    if (titleLines && subSize) {
      const title = ls.slice(0, titleLines), sub = ls.slice(titleLines)
      const th = title.length * size * 1.22, sh = sub.length * subSize * 1.25
      const top = y + (h - (th + 6 + sh)) / 2
      this.front.push(this.text(x + w / 2, top + th / 2, title, { size, weight: 700, fill: color }))
      this.front.push(this.text(x + w / 2, top + th + 6 + sh / 2, sub, { size: subSize, fill: color === '#FFFFFF' ? '#DCE6FF' : GRAY, lh: 1.25 }))
    } else {
      this.front.push(this.text(x + w / 2, y + h / 2, ls, { size, weight, fill: color }))
    }
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: x + w, b: y + h }
  }
  pill(cx, cy, label, color, size = 17) {
    const w = label.length * size * 0.6 + 28
    this.front.push(`<rect x="${(cx - w / 2).toFixed(1)}" y="${cy - 15}" width="${w.toFixed(1)}" height="30" rx="15" fill="${color}"/>`)
    this.front.push(this.text(cx, cy, label, { size, weight: 700, fill: '#FFFFFF' }))
  }
  label(cx, cy, lines, { color = NAVY, size = 19, weight = 400 } = {}) {
    const ls = Array.isArray(lines) ? lines : String(lines).split('\n')
    const w = Math.max(...ls.map((l) => l.length)) * size * 0.5 + 16
    const h = ls.length * size * 1.2 + 8
    this.front.push(`<rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="#FFFFFF" fill-opacity="0.96"/>`)
    this.front.push(this.text(cx, cy, ls, { size, fill: color, weight, lh: 1.2 }))
  }
  arrow(pts, { color = NAVY, dashed = false, start = false, end = true, width = 2.6 } = {}) {
    this.paths.push({ pts, color, dashed, start, end, width })
  }
  dot(x, y, color = NAVY) {
    this.front.push(`<circle cx="${x}" cy="${y}" r="5.5" fill="${color}"/>`)
  }
  pathData(p, idx) {
    const R = 8
    const segs = []
    for (let i = 0; i < p.pts.length - 1; i++) segs.push([p.pts[i], p.pts[i + 1]])
    let d = `M${p.pts[0][0]} ${p.pts[0][1]}`
    segs.forEach(([a, b]) => {
      const horizontal = a[1] === b[1]
      if (!horizontal) {
        d += ` L${b[0]} ${b[1]}`
        return
      }
      const dir = Math.sign(b[0] - a[0])
      const hops = []
      this.paths.forEach((q, j) => {
        if (j === idx) return
        for (let k = 0; k < q.pts.length - 1; k++) {
          const c = q.pts[k], e = q.pts[k + 1]
          if (c[0] !== e[0]) continue // only vertical segments of the other path
          const x = c[0]
          const y1 = Math.min(c[1], e[1]), y2 = Math.max(c[1], e[1])
          const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0])
          if (x > lo + R + 6 && x < hi - R - 6 && a[1] > y1 + 4 && a[1] < y2 - 4) hops.push(x)
        }
      })
      hops.sort((m, n) => (m - n) * dir)
      hops.forEach((x) => {
        d += ` L${x - dir * R} ${a[1]} A${R} ${R} 0 0 ${dir > 0 ? 1 : 0} ${x + dir * R} ${a[1]}`
      })
      d += ` L${b[0]} ${b[1]}`
    })
    return d
  }
  svg() {
    const markers = [NAVY, PURPLE, TEAL, ORANGE, BLUE, GRAY, AMBER]
      .map((c) => `<marker id="m${c.slice(1)}" viewBox="0 0 12 12" refX="10.5" refY="6" markerUnits="userSpaceOnUse" markerWidth="15" markerHeight="15" orient="auto-start-reverse"><path d="M1,1 L11,6 L1,11 z" fill="${c}"/></marker>`)
      .join('')
    const arrows = this.paths
      .map((p, i) => {
        const id = 'm' + p.color.slice(1)
        return `<path d="${this.pathData(p, i)}" fill="none" stroke="${p.color}" stroke-width="${p.width}" stroke-linejoin="round"${p.dashed ? ' stroke-dasharray="11 7"' : ''}${p.end ? ` marker-end="url(#${id})"` : ''}${p.start ? ` marker-start="url(#${id})"` : ''}/>`
      })
      .join('\n')
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h + this.pad}" width="${this.w}" height="${this.h + this.pad}" font-family="Arial, Helvetica, sans-serif">
<defs>${markers}</defs>
<rect width="${this.w}" height="${this.h + this.pad}" fill="#FFFFFF"/>
${this.titleText ? this.text(this.w / 2, this.pad / 2 + 4, this.titleText, { size: 30, weight: 700 }) : ''}
<g transform="translate(0 ${this.pad})">
${this.back.join('\n')}
${arrows}
${this.front.join('\n')}
</g>
</svg>`
  }
  save(name) {
    writeFileSync(OUT + name, this.svg())
    console.log('wrote', name, this.w, 'x', this.h)
  }
}

// ═══════════════════════════ ARCHITECTURE ═══════════════════════════
{
  const d = new Svg(1700, 1050, 22, 50)
  d.titleText = 'Palaba architecture'
  const BAND_X = 250, BAND_W = 1420
  // zones (layers) with their names on the left
  const zones = [
    ['CLIENTS', 'React web app', 62, 140],
    ['API HUB', 'one entry point', 262, 96],
    ['SERVICES', 'five modules,\none shared database', 410, 235],
    ['DATA AND\nMESSAGING', '', 690, 320],
  ]
  zones.forEach(([t, sub, y, h]) => {
    d.zone(BAND_X, y, BAND_W, h)
    d.front.push(d.text(30, y + h / 2 - (sub ? 16 : 0), t.split('\n'), { size: 21, weight: 700, anchor: 'start' }))
    if (sub) d.front.push(d.text(30, y + h / 2 + 30, sub.split('\n'), { size: 18, fill: GRAY, anchor: 'start' }))
  })

  // clients
  const clients = [
    ['Owner / Staff web app', 'create orders, weigh,\nrecord payment, release', 500],
    ['Rider mobile web', 'pickups and deliveries,\ncollect payment', 940],
    ['Customer tracking page', 'public link on the claim slip,\nno login', 1380],
  ]
  clients.forEach(([t, s, cx]) => d.box(cx - 190, 80, 380, 105, [t, ...s.split('\n')], { fill: '#E8F0FE', stroke: BLUE, titleLines: 1, subSize: 18, weight: 700 }))
  // clients -> hub (request and response)
  ;[500, 940, 1380].forEach((x) => d.arrow([[x, 185], [x, 272]], { color: BLUE, start: true }))
  d.pill(720, 228, 'Request-Response', BLUE)
  d.label(1160, 228, 'HTTPS REST (JSON)', { color: BLUE })

  // hub
  d.box(300, 272, 1320, 76, ['REST API hub: login, business rules (price, full payment, cancel), routing', 'Now: mock API in the browser (src/api)   ·   Planned: Node.js + Express'], { fill: NAVY, stroke: NAVY, color: '#FFFFFF', titleLines: 1, subSize: 18, weight: 700 })

  // modules (inside the services zone)
  const mods = [
    ['Pricing & Payment', ['computes the price from', 'the weight, records full', 'payment (cash or e-wallet)'], 395],
    ['Customer Tracking', ['read-only order status', 'for the public link'], 675],
    ['Order Management', ['creates orders and', 'changes their status'], 955],
    ['Rider Pickup\n& Delivery', ['trips, pickups, and', 'payment on delivery'], 1235],
    ['SMS Notification', ['builds the text for', 'each status change'], 1515],
  ]
  const mb = {}
  mods.forEach(([t, s, cx]) => {
    const tl = t.split('\n')
    mb[t] = d.box(cx - 125, 466, 250, 150, [...tl, ...s], { fill: '#FFFFFF', stroke: NAVY, titleLines: tl.length, subSize: 18, weight: 700 })
  })
  // hub -> modules
  mods.forEach(([, , cx]) => d.arrow([[cx, 348], [cx, 466]], { color: TEAL }))
  d.pill(815, 408, 'Hub-and-Spoke', TEAL)
  d.label(1095, 408, 'routes each request', { color: TEAL })

  // database
  const db = (x, y, w, h) => {
    const ry = 16
    d.back.push(`<path d="M${x} ${y + ry} V${y + h - ry} A${w / 2} ${ry} 0 0 0 ${x + w} ${y + h - ry} V${y + ry} A${w / 2} ${ry} 0 0 0 ${x} ${y + ry} Z" fill="#E6F4F1" stroke="${TEAL}" stroke-width="2.5"/>`)
    d.back.push(`<path d="M${x} ${y + ry} A${w / 2} ${ry} 0 0 0 ${x + w} ${y + ry}" fill="none" stroke="${TEAL}" stroke-width="2.5"/>`)
  }
  db(290, 722, 520, 130)
  d.front.push(d.text(550, 768, 'Central database', { size: 23, weight: 700, fill: TEAL }))
  d.front.push(d.text(550, 800, 'Now: browser localStorage   ·   Planned: MySQL', { size: 18, fill: TEAL, weight: 700 }))
  d.front.push(d.text(550, 828, 'orders, customers, payments, users, settings', { size: 17, fill: GRAY }))
  d.arrow([[550, 640], [550, 722]], { color: TEAL, start: true })
  d.label(550, 685, 'read / write', { color: TEAL })

  // event bus
  d.box(900, 722, 540, 78, ['Event bus (planned)', 'Publish-Subscribe: status changes are published, SMS subscribes'], { fill: '#F1EBFF', stroke: PURPLE, dashed: true, color: PURPLE, titleLines: 1, subSize: 17, weight: 700 })
  d.arrow([[955, 616], [955, 722]], { color: PURPLE, dashed: true })
  d.label(955, 672, ['publish', 'status event'], { color: PURPLE })
  d.arrow([[1235, 616], [1235, 722]], { color: PURPLE, dashed: true })
  d.label(1235, 672, ['publish', 'status event'], { color: PURPLE })
  d.arrow([[1420, 722], [1420, 616]], { color: PURPLE, dashed: true })
  d.label(1420, 672, 'subscribe', { color: PURPLE })

  // outbox + Semaphore
  d.box(1430, 846, 230, 110, ['SMS outbox queue', '(planned)', 'Message Queuing:', 'retry if a send fails'], { fill: '#FFF0E5', stroke: ORANGE, dashed: true, color: ORANGE, titleLines: 2, subSize: 17, weight: 700, size: 20 })
  d.arrow([[1590, 616], [1590, 846]], { color: ORANGE, dashed: true })
  d.label(1590, 740, ['add', 'SMS job'], { color: ORANGE })
  d.box(900, 846, 330, 110, ['Semaphore SMS API', 'external service (planned)', 'delivers the text'], { fill: '#FFF7E0', stroke: AMBER, dashed: true, color: AMBER, titleLines: 1, subSize: 17, weight: 700 })
  d.arrow([[1430, 884], [1230, 884]], { color: ORANGE, dashed: true })
  d.label(1330, 862, 'send (HTTPS)', { color: ORANGE, size: 17 })
  d.arrow([[1230, 924], [1430, 924]], { color: ORANGE, dashed: true })
  d.label(1330, 946, 'delivery result', { color: ORANGE, size: 17 })

  // legend
  d.zone(270, 880, 580, 130, { fill: '#FFFFFF', stroke: '#C9D2E3' })
  d.front.push(d.text(290, 902, 'How to read this', { size: 18, weight: 700, anchor: 'start', fill: GRAY }))
  d.box(290, 920, 64, 30, [''], { stroke: NAVY })
  d.front.push(d.text(368, 935, 'Built in the prototype', { size: 18, anchor: 'start' }))
  d.box(590, 920, 64, 30, [''], { stroke: NAVY, dashed: true })
  d.front.push(d.text(668, 935, 'Planned, not built yet', { size: 18, anchor: 'start' }))
  d.arrow([[290, 980], [354, 980]], { color: NAVY, start: true })
  d.front.push(d.text(368, 980, 'Request and response, or read / write', { size: 18, anchor: 'start' }))
  d.save('architecture-clear.svg')
}

// ═══════════════════════════ LEVEL 1 DFD ═══════════════════════════
{
  const d = new Svg(1760, 1150, 21, 50)
  d.titleText = 'Palaba Level 1 data flow diagram'
  const ent = (x, y, w, h, t, o = {}) => d.box(x, y, w, h, t, { fill: '#EEF1F6', stroke: NAVY, rx: 4, weight: 700, ...o })
  const proc = (x, y, w, h, num, name) => {
    d.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="#E8F0FE" stroke="${NAVY}" stroke-width="2.5"/>`)
    d.back.push(`<line x1="${x}" y1="${y + 36}" x2="${x + w}" y2="${y + 36}" stroke="${NAVY}" stroke-width="2"/>`)
    d.front.push(d.text(x + w / 2, y + 19, num, { size: 22, weight: 700 }))
    d.front.push(d.text(x + w / 2, y + 36 + (h - 36) / 2, name.split('\n'), { size: 22, weight: 700 }))
    return { x, y, w, h, r: x + w, b: y + h }
  }
  const store = (x, y, w, h, id, name, planned = false) => {
    const dash = planned ? ' stroke-dasharray="10 6"' : ''
    d.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#FFF9E5" fill-opacity="0.9" stroke="none"/>`)
    d.back.push(`<line x1="${x}" y1="${y}" x2="${x + w}" y2="${y}" stroke="${NAVY}" stroke-width="2.5"${dash}/>`)
    d.back.push(`<line x1="${x}" y1="${y + h}" x2="${x + w}" y2="${y + h}" stroke="${NAVY}" stroke-width="2.5"${dash}/>`)
    d.back.push(`<line x1="${x}" y1="${y}" x2="${x}" y2="${y + h}" stroke="${NAVY}" stroke-width="2.5"${dash}/>`)
    d.back.push(`<line x1="${x + 64}" y1="${y}" x2="${x + 64}" y2="${y + h}" stroke="${NAVY}" stroke-width="2"${dash}/>`)
    d.front.push(d.text(x + 32, y + h / 2, id, { size: 22, weight: 700 }))
    d.front.push(d.text(x + 64 + (w - 64) / 2, y + h / 2, name.split('\n'), { size: 21, weight: 700 }))
  }

  // external entities
  ent(60, 68, 210, 84, 'Owner')
  ent(60, 318, 210, 84, 'Staff')
  ent(60, 578, 210, 84, 'Customer')
  ent(60, 838, 210, 84, 'Rider')
  // processes
  proc(480, 50, 280, 120, '6.0', 'Manage Settings\n& Accounts')
  proc(480, 300, 280, 120, '1.0', 'Manage Orders')
  proc(480, 560, 280, 120, '4.0', 'Track Order')
  proc(480, 820, 280, 120, '3.0', 'Handle Pickup\n& Delivery')
  proc(910, 175, 280, 120, '2.0', 'Compute Price &\nRecord Payment')
  proc(910, 950, 280, 120, '5.0', 'Send\nNotifications')
  // data stores
  store(1400, 40, 320, 70, 'D4', 'Users\n(staff, riders)')
  store(1400, 125, 320, 70, 'D5', 'Settings')
  store(1400, 275, 320, 70, 'D3', 'Payments')
  store(1400, 365, 320, 70, 'D2', 'Customers')
  store(1400, 585, 320, 70, 'D1', 'Orders')
  store(1400, 1045, 320, 70, 'D6', 'SMS Outbox\n(planned)', true)
  // Semaphore (external, planned)
  ent(1400, 925, 320, 84, ['Semaphore', 'external SMS service (planned)'], { dashed: true, stroke: AMBER, fill: '#FFF7E0', color: AMBER, titleLines: 1, subSize: 17, size: 22 })

  // ── flows ──
  const F = (pts, label, lx, ly, o = {}) => {
    d.arrow(pts, o)
    if (label) d.label(lx, ly, label, { color: o.color === PURPLE ? PURPLE : o.dashed ? AMBER : NAVY, size: 19 })
  }
  // Owner / Staff / Rider with the settings and order processes
  F([[270, 100], [480, 100]], null)
  d.label(375, 66, ['login, prices, fees,', 'e-wallet details'])
  F([[270, 350], [480, 350]], ['new order, status,', 'payment'], 375, 322)
  F([[480, 386], [270, 386]], ['order list,', 'claim slip'], 375, 418)
  F([[270, 850], [480, 850]], ['bags, trip result,', 'payment'], 375, 822)
  F([[480, 892], [270, 892]], 'trips for today', 375, 916)
  F([[270, 600], [480, 600]], 'tracking code', 375, 578)
  F([[480, 642], [270, 642]], ['order progress', '(public view)'], 375, 668)
  // login from Staff and Rider to 6.0 (left bus)
  d.arrow([[60, 340], [26, 340], [26, 24], [620, 24], [620, 50]], {})
  d.arrow([[60, 880], [26, 880], [26, 340]], { end: false })
  d.dot(26, 340)
  d.label(300, 24, 'login (Staff and Rider)', { size: 18 })

  // 6.0 with D4 and D5
  F([[760, 75], [1400, 75]], 'accounts (read / write)', 1080, 75, { start: true })
  F([[760, 145], [1400, 150]], 'settings', 1080, 145)
  // 2.0 with 1.0, D5, D3
  F([[540, 300], [540, 215], [910, 215]], ['weight, service,', 'payment'], 705, 215)
  F([[910, 262], [640, 262], [640, 300]], ['price total,', 'paid or not'], 775, 270)
  F([[1450, 195], [1450, 228], [1190, 228]], 'prices, fees', 1320, 228)
  F([[1190, 290], [1400, 290]], 'payment', 1295, 290)
  // 1.0 with D2 and D1
  F([[760, 372], [1400, 372]], 'customers (read / write)', 1240, 372, { start: true })
  F([[760, 414], [1320, 414], [1320, 600], [1400, 600]], 'orders (read / write)', 1130, 414, { start: true })
  // 4.0 reads D1
  F([[1400, 627], [760, 627]], 'order status', 1130, 627)
  // 3.0 with D1
  F([[760, 872], [1320, 872], [1320, 648], [1400, 648]], 'trip status', 1100, 872, { start: true })
  // rider payment goes to 2.0
  F([[760, 838], [875, 838], [875, 335], [1000, 335], [1000, 295]], 'payment', 875, 780)
  // status events to 5.0
  F([[580, 420], [580, 490], [815, 490], [815, 1040], [910, 1040]], 'status event', 815, 730, { color: PURPLE })
  F([[620, 940], [620, 1000], [910, 1000]], 'status event', 700, 1000, { color: PURPLE })
  // 5.0 to D6 and Semaphore
  F([[1190, 1066], [1400, 1066]], 'SMS job', 1295, 1066, { dashed: true })
  F([[1190, 960], [1400, 960]], ['message', '(number, text)'], 1295, 932, { dashed: true })
  F([[1400, 990], [1190, 990]], 'delivery result', 1295, 1014, { dashed: true })

  // legend
  d.zone(60, 975, 470, 165, { fill: '#FFFFFF', stroke: '#C9D2E3' })
  d.front.push(d.text(78, 993, 'How to read this', { size: 17, weight: 700, anchor: 'start', fill: GRAY }))
  d.box(80, 1009, 60, 24, [''], { fill: '#EEF1F6', stroke: NAVY, rx: 3 })
  d.front.push(d.text(152, 1021, 'External entity', { size: 17, anchor: 'start' }))
  d.back.push(`<rect x="80" y="1043" width="60" height="24" rx="8" fill="#E8F0FE" stroke="${NAVY}" stroke-width="2"/>`)
  d.front.push(d.text(152, 1055, 'Process', { size: 17, anchor: 'start' }))
  d.back.push(`<line x1="80" y1="1078" x2="140" y2="1078" stroke="${NAVY}" stroke-width="2.5"/><line x1="80" y1="1100" x2="140" y2="1100" stroke="${NAVY}" stroke-width="2.5"/><line x1="80" y1="1078" x2="80" y2="1100" stroke="${NAVY}" stroke-width="2.5"/>`)
  d.front.push(d.text(152, 1089, 'Data store (D1 to D6)', { size: 17, anchor: 'start' }))
  d.arrow([[340, 1089], [392, 1089]], { color: NAVY })
  d.front.push(d.text(404, 1089, 'Data flow', { size: 17, anchor: 'start' }))
  d.arrow([[340, 1055], [392, 1055]], { color: PURPLE })
  d.front.push(d.text(404, 1055, 'Status event', { size: 17, anchor: 'start' }))
  d.arrow([[340, 1021], [392, 1021]], { color: AMBER, dashed: true })
  d.front.push(d.text(404, 1021, 'Planned', { size: 17, anchor: 'start' }))
  d.front.push(d.text(78, 1124, 'A small arc: two flows cross, not connected.', { size: 16, anchor: 'start', fill: GRAY }))
  d.save('dfd-level1-clear.svg')
}
