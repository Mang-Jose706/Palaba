// Draws the Deliverable 2 diagrams as SVG files in docs/sia101/diagrams/.
// Usage (from the project folder): node scripts/build-diagrams.mjs
// The SVG files are the diagram sources. Each one is exported to PNG (white background, 2x).
import { writeFileSync } from 'node:fs'

const OUT = 'docs/sia101/diagrams/'
const NAVY = '#232F5C'
const ACC = '#3D7BEA'
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

class Diagram {
  constructor(w, h, fs = 17, ls = fs - 2) {
    this.ls = ls; this.w = w; this.h = h; this.fs = fs; this.b = {}; this.parts = []; this.labels = []; this.back = []
  }
  text(cx, cy, str, { size = this.fs, weight = 400, fill = NAVY, anchor = 'middle' } = {}) {
    const lines = str.split('\n'), lh = size * 1.22, y0 = cy - ((lines.length - 1) * lh) / 2
    return `<text x="${cx}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}">` +
      lines.map((l, i) => `<tspan x="${cx}" y="${(y0 + i * lh + size * 0.35).toFixed(1)}">${esc(l)}</tspan>`).join('') + '</text>'
  }
  box(id, x, y, w, h, str, { kind = 'rect', dashed = false, weight = 400, size, top } = {}) {
    const b = { x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: x + w, b: y + h }
    this.b[id] = b
    const stroke = dashed ? ACC : NAVY
    const dash = dashed ? ' stroke-dasharray="8 5"' : ''
    const st = `fill="${dashed ? '#F4F7FF' : '#fff'}" stroke="${stroke}" stroke-width="2"${dash}`
    let s
    if (kind === 'oval') s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" ${st}/>`
    else if (kind === 'round') s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" ${st}/>`
    else if (kind === 'diamond') s = `<polygon points="${b.cx},${y} ${b.r},${b.cy} ${b.cx},${b.b} ${x},${b.cy}" ${st}/>`
    else if (kind === 'cyl') {
      s = `<path d="M${x},${y + 12} a${w / 2},12 0 0 1 ${w},0 v${h - 24} a${w / 2},12 0 0 1 ${-w},0 z" ${st}/>` +
        `<path d="M${x},${y + 12} a${w / 2},12 0 0 0 ${w},0" fill="none" stroke="${stroke}" stroke-width="2"${dash}/>`
    } else if (kind === 'store') {
      // data store: open rectangle (no right side) with an ID cell
      const lw = this.fs * 2.4
      const [id1, ...rest] = str.split('|')
      this.parts.push(
        `<rect x="${x}" y="${y}" width="${lw}" height="${h}" fill="#fff" stroke="${NAVY}" stroke-width="2"${dash}/>`,
        `<line x1="${x + lw}" y1="${y}" x2="${x + w}" y2="${y}" stroke="${NAVY}" stroke-width="2"${dash}/>`,
        `<line x1="${x + lw}" y1="${b.b}" x2="${x + w}" y2="${b.b}" stroke="${NAVY}" stroke-width="2"${dash}/>`,
        this.text(x + lw / 2, b.cy, id1, { weight: 700 }),
        this.text(x + lw + (w - lw) / 2, b.cy, rest.join('|'), { weight, size }),
      )
      return b
    } else if (kind === 'process') {
      // numbered process: rounded rectangle with the number in a top band
      const [num, ...rest] = str.split('|')
      this.parts.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" ${st}/>`,
        `<line x1="${x}" y1="${y + this.fs * 1.5}" x2="${b.r}" y2="${y + this.fs * 1.5}" stroke="${stroke}" stroke-width="1.5"${dash}/>`,
        this.text(b.cx, y + this.fs * 0.75, num, { weight: 700 }),
        this.text(b.cx, y + this.fs * 1.5 + (h - this.fs * 1.5) / 2, rest.join('|'), { weight, size }),
      )
      return b
    } else s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${st}/>`
    this.parts.push(s, this.text(b.cx, b.cy + (kind === "cyl" ? 14 : 0) + (top ? 0 : 0), str, { weight, size }))
    return b
  }
  group(x, y, w, h, title, pos = 'top') {
    this.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#FAFBFD" stroke="#9AA5C4" stroke-width="1.5"/>` +
      pos === 'topright' ? this.text(x + w - 10, y + 16, title, { size: this.fs - 1, weight: 700, anchor: 'end' }) : this.text(x + 12, pos === 'top' ? y + 16 : y + h - 12, title, { size: this.fs - 1, weight: 700, anchor: 'start' }))
  }
  arrow(pts, label, lx, ly, { dashed = false, both = false, t = 0.5 } = {}) {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ')
    this.parts.push(`<path d="${d}" fill="none" stroke="${NAVY}" stroke-width="1.8"${dashed ? ' stroke-dasharray="3 4"' : ''} marker-end="url(#a)"${both ? ' marker-start="url(#as)"' : ''}/>`)
    if (label && lx == null) {
      // put the label on the line: point at fraction t of the path length
      const segs = pts.slice(1).map((q, i) => [pts[i], q, Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1])])
      let rest = segs.reduce((a, x) => a + x[2], 0) * t
      for (const [a, q, len] of segs) {
        if (rest <= len) { lx = a[0] + ((q[0] - a[0]) * rest) / len; ly = a[1] + ((q[1] - a[1]) * rest) / len; break }
        rest -= len
      }
    }
    if (label) this.labels.push({ label, lx, ly })
  }
  line(x1, y1, x2, y2) {
    this.parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${NAVY}" stroke-width="1.8"/>`)
  }
  note(x, y, str, opts = {}) { this.parts.push(this.text(x, y, str, opts)) }
  svg() {
    const labs = this.labels.map(({ label, lx, ly }) => {
      const lines = label.split('\n'), s = this.ls
      const w = Math.max(...lines.map((l) => l.length)) * s * 0.53 + 8, lh = s * 1.22, h = lines.length * lh + 2
      return `<rect x="${lx - w / 2}" y="${ly - h / 2}" width="${w}" height="${h}" fill="#fff" opacity="0.93"/>` + this.text(lx, ly, label, { size: s })
    })
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}" width="${this.w}" height="${this.h}" font-family="Arial, Helvetica, sans-serif">` +
      `<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${NAVY}"/></marker>` +
      `<marker id="as" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M10,0 L0,5 L10,10 z" fill="${NAVY}"/></marker></defs>` +
      `<rect width="100%" height="100%" fill="#fff"/>${this.back.join('')}${this.parts.join('')}${labs.join('')}</svg>`
  }
  save(name) { writeFileSync(OUT + name, this.svg()); console.log('wrote', name, this.w, 'x', this.h) }
}


// ───────── Figure 1: architecture (printed 6.27 in wide: 17 px = 10 pt, 15.5 px = 9.2 pt) ─────────
{
  const d = new Diagram(760, 590, 17, 15.5)
  d.group(8, 4, 744, 94, 'Clients (React web app, built)')
  d.box('c1', 30, 40, 200, 48, 'Owner / Staff\nweb app')
  d.box('c2', 280, 40, 200, 48, 'Rider\nmobile web')
  d.box('c3', 530, 40, 200, 48, 'Customer\ntracking page')
  d.box('hub', 190, 124, 380, 70, 'REST API hub: auth, routing\n(planned: Node.js + Express)\ntoday: src/api mock', { kind: 'round', dashed: true })
  for (const [id, x] of [['c1', 300], ['c2', 380], ['c3', 460]]) d.arrow([[d.b[id].cx, 88], [d.b[id].cx, 108], [x, 108], [x, 124]])
  d.labels.push({ label: 'HTTPS REST', lx: 380, ly: 112 })
  d.group(8, 214, 744, 100, 'Service modules (built as mock API functions)', 'topright')
  const sv = [['pp', 'Pricing &\nPayment'], ['ct', 'Customer\nTracking'], ['om', 'Order\nManagement'], ['rd', 'Rider Pickup\n& Delivery'], ['sn', 'SMS\nNotification']]
  sv.forEach(([id, t], i) => d.box(id, 16 + i * 146, 244, 136, 48, t))
  for (const [id, x] of [['pp', 255], ['ct', 335], ['om', 425], ['rd', 505]]) d.arrow([[x, 194], [x, 214], [d.b[id].cx, 214], [d.b[id].cx, 244]])
  d.box('bus', 250, 340, 350, 40, 'Event bus: publish-subscribe (planned)', { kind: 'round', dashed: true })
  d.arrow([[d.b.om.cx, 292], [d.b.om.cx, 340]], 'publish', d.b.om.cx + 8, 316)
  d.arrow([[d.b.rd.cx, 292], [d.b.rd.cx, 340]], 'publish', d.b.rd.cx + 8, 316)
  d.arrow([[600, 360], [640, 360], [640, 292]], 'subscribe', 640, 328)
  d.box('ob', 550, 410, 200, 52, 'SMS outbox queue\nwith retry (planned)', { kind: 'round', dashed: true })
  d.arrow([[700, 292], [700, 410]], 'add job', 700, 392)
  d.box('sms', 550, 520, 200, 52, 'Semaphore SMS API\n(external, planned)', { dashed: true })
  d.arrow([[600, 462], [600, 520]], 'send,\nretry', 600, 491)
  d.arrow([[710, 520], [710, 462]], 'result', 710, 491, { dashed: true })
  d.box('db', 50, 380, 220, 96, 'MySQL (planned)\ntoday: browser\nlocalStorage', { kind: 'cyl', dashed: true })
  d.arrow([[160, 314], [160, 380]], 'read / write', 160, 348)
  d.arrow([[550, 436], [270, 436]], 'jobs stored', 410, 420)
  d.note(16, 506, 'Legend', { size: 15.5, weight: 700, anchor: 'start' })
  d.box('l1', 16, 518, 170, 40, 'Built (prototype)')
  d.box('l2', 206, 518, 110, 40, 'Planned', { dashed: true })
  d.save('architecture.svg')
}

// Print size note for the flows: 700 px canvas shown 5.4 in wide -> 17 px = 9.4 pt, 16 px = 8.9 pt.
// ───────── Figure 3: drop-off flow (top to bottom) ─────────
{
  const d = new Diagram(700, 680, 17, 16)
  d.box('s', 100, 6, 260, 34, 'Start: laundry dropped off', { kind: 'oval' })
  d.box('a', 60, 64, 340, 52, 'Staff creates the order and weighs\nit (status: Received)')
  d.box('b', 60, 140, 340, 36, 'System computes the price')
  d.box('c', 90, 200, 280, 84, 'Cancel requested?', { kind: 'diamond' })
  d.box('x', 500, 208, 180, 68, 'Cancel order\n(return payment\nif paid)')
  d.box('e1', 510, 308, 170, 36, 'End: Cancelled', { kind: 'oval' })
  d.box('d', 60, 308, 340, 36, 'Start washing (In progress)')
  d.box('r', 60, 368, 340, 52, 'Mark ready (Ready;\ntext if switched on)')
  d.box('p', 90, 444, 280, 84, 'Paid in full?', { kind: 'diamond' })
  d.box('q', 500, 460, 180, 52, 'Staff records\nfull payment')
  d.box('l', 60, 552, 340, 52, 'Release laundry\n(status: Claimed)')
  d.box('e2', 100, 628, 260, 34, 'End: Claimed', { kind: 'oval' })
  const B = d.b
  d.arrow([[230, 40], [230, 64]]); d.arrow([[230, 116], [230, 140]]); d.arrow([[230, 176], [230, 200]])
  d.arrow([[370, 242], [500, 242]], 'Yes, before\nwashing starts', 435, 214)
  d.arrow([[590, 276], [590, 308]])
  d.arrow([[230, 284], [230, 308]], 'No', 250, 296)
  d.arrow([[230, 344], [230, 368]]); d.arrow([[230, 420], [230, 444]])
  d.arrow([[370, 486], [500, 486]], 'No', 435, 474)
  d.arrow([[230, 528], [230, 552]], 'Yes', 254, 540)
  d.arrow([[590, 512], [590, 578], [400, 578]])
  d.arrow([[230, 604], [230, 628]])
  d.save('flow-dropoff.svg')
}

// ───────── Figure 4: home pickup flow (top to bottom) ─────────
{
  const d = new Diagram(700, 796, 17, 16)
  d.box('s', 220, 6, 260, 34, 'Start: home pickup asked', { kind: 'oval' })
  d.box('a', 40, 62, 620, 52, 'Staff books the pickup (date, window, address, rider). The customer\ngets a Pickup scheduled text. The rider goes to the door.')
  d.box('d', 190, 138, 320, 76, 'Payment option?', { kind: 'diamond' })
  d.box('d1', 8, 276, 216, 76, 'Rider weighs at the door\n(final weight) and takes\nfull payment')
  d.box('d2', 242, 276, 216, 76, 'Rider picks up only;\nstaff weigh at the shop;\ncustomer pays later')
  d.box('d3', 476, 276, 216, 76, 'Rider may weigh at the\ndoor; customer pays\non delivery')
  d.box('r', 100, 394, 500, 52, 'Laundry received at the shop, then washed\n(In progress, then Ready)')
  d.box('h', 210, 470, 280, 76, 'Home delivery?', { kind: 'diamond' })
  d.box('e0', 530, 478, 160, 60, 'End: Claimed at\nshop (Figure 3)', { kind: 'oval' })
  d.box('o', 100, 570, 500, 52, 'Staff sends it out (Out for delivery);\ntext sent to the customer')
  d.box('p', 210, 646, 280, 76, 'Paid in full?', { kind: 'diamond' })
  d.box('q', 530, 658, 160, 52, 'Rider records\nfull payment')
  d.box('v', 210, 746, 280, 36, 'Rider marks Delivered')
  const B = d.b
  d.arrow([[350, 40], [350, 62]])
  d.arrow([[350, 114], [350, 138]])
  d.line(350, 214, 350, 238)
  d.line(116, 238, 584, 238)
  d.arrow([[116, 238], [116, 276]]); d.note(124, 258, 'At the door', { size: 16, anchor: 'start' })
  d.arrow([[350, 238], [350, 276]]); d.note(358, 258, 'After weighing', { size: 16, anchor: 'start' })
  d.arrow([[584, 238], [584, 276]]); d.note(592, 258, 'On delivery', { size: 16, anchor: 'start' })
  for (const k of ['d1', 'd2', 'd3']) d.line(B[k].cx, B[k].b, B[k].cx, 372)
  d.line(116, 372, 584, 372)
  d.arrow([[350, 372], [350, 394]])
  d.arrow([[350, 446], [350, 470]])
  d.arrow([[490, 508], [530, 508]], 'No', 510, 496)
  d.arrow([[350, 546], [350, 570]], 'Yes', 374, 558)
  d.arrow([[350, 622], [350, 646]])
  d.arrow([[490, 684], [530, 684]], 'No', 510, 672)
  d.arrow([[350, 722], [350, 746]], 'Yes', 374, 734)
  d.arrow([[610, 710], [610, 764], [490, 764]])
  d.save('flow-pickup.svg')
}

// ───────── Figure 5: notification flow (top to bottom) ─────────
{
  const d = new Diagram(700, 820, 17, 16)
  d.box('s', 100, 6, 260, 34, 'Start: order status changes', { kind: 'oval' })
  d.box('a', 40, 64, 380, 64, 'Order Management publishes an\norder.status_changed event (planned)', { dashed: true })
  d.box('b', 80, 152, 300, 84, 'Does this event\nneed a text?', { kind: 'diamond' })
  d.box('n', 480, 160, 190, 68, 'End: no text sent', { kind: 'oval' })
  d.box('c', 80, 260, 300, 92, 'Is this text switched\non in Settings?', { kind: 'diamond' })
  d.box('d', 40, 376, 380, 52, 'SMS Notification adds a job to\nthe SMS outbox (planned)', { dashed: true })
  d.box('e', 40, 452, 380, 36, 'Send the job to Semaphore (planned)', { dashed: true })
  d.box('f', 110, 512, 240, 76, 'Sent OK?', { kind: 'diamond' })
  d.box('g', 440, 520, 240, 60, 'End: job sent (kept in\nthe order text log)', { kind: 'oval' })
  d.box('h', 110, 612, 240, 76, 'Retries left?', { kind: 'diamond' })
  d.box('w', 440, 618, 240, 64, 'Wait, then try again\n(count and delay:\nTO CONFIRM)')
  d.box('i', 90, 712, 280, 36, 'Mark job failed')
  d.box('e1', 150, 770, 160, 34, 'End', { kind: 'oval' })
  d.arrow([[230, 40], [230, 64]]); d.arrow([[230, 128], [230, 152]])
  d.arrow([[380, 194], [480, 194]], 'No', 430, 182)
  d.arrow([[230, 236], [230, 260]], 'Yes', 254, 248)
  d.arrow([[380, 306], [575, 306], [575, 228]], 'No', 470, 294)
  d.arrow([[230, 352], [230, 376]], 'Yes', 254, 364)
  d.arrow([[230, 428], [230, 452]])
  d.arrow([[230, 488], [230, 512]])
  d.arrow([[350, 550], [440, 550]], 'Yes', 395, 538)
  d.arrow([[230, 588], [230, 612]], 'No', 254, 600)
  d.arrow([[350, 650], [440, 650]], 'Yes', 395, 638)
  d.arrow([[680, 650], [692, 650], [692, 470], [420, 470]], 'retry', 640, 458)
  d.arrow([[230, 688], [230, 712]], 'No', 254, 700)
  d.arrow([[230, 748], [230, 770]])
  d.save('flow-notification.svg')
}

// ───────── Figure 2: Level 1 data flow diagram (landscape, 9.4 in wide: 21 px = 9.9 pt, 19.5 px = 9.2 pt) ─────────
{
  const d = new Diagram(1500, 900, 21, 19.5)
  const ext = (id, y, t) => d.box(id, 15, y, 175, 64, t)
  ext('owner', 50, 'Owner'); ext('staff', 290, 'Staff'); ext('rider', 540, 'Rider'); ext('cust', 800, 'Customer')
  const P = (id, x, y, t) => d.box(id, x, y, 250, 108, t, { kind: 'process' })
  P('p6', 400, 24, '6.0|Manage Settings\n& Accounts')
  P('p1', 400, 270, '1.0|Manage Orders')
  P('p2', 790, 150, '2.0|Compute Price &\nRecord Payment')
  P('p3', 400, 520, '3.0|Handle Pickup\n& Delivery')
  P('p5', 790, 570, '5.0|Send\nNotifications')
  P('p4', 790, 780, '4.0|Track Order')
  const S = (id, y, t, dashed) => d.box(id, 1170, y, 315, 56, t, { kind: 'store', dashed })
  S('d5', 36, 'D5|Settings'); S('d4', 120, 'D4|Users (staff, riders)'); S('d3', 210, 'D3|Payments'); S('d2', 300, 'D2|Customers')
  S('d1', 385, 'D1|Orders'); S('d6', 600, 'D6|SMS Outbox (planned)', true)
  d.box('sem', 1300, 715, 185, 72, 'Semaphore\n(external, planned)', { dashed: true })
  const A = (pts, label, t = 0.5, both = false) => d.arrow(pts, label, null, null, { t, both })
  A([[190, 82], [400, 62]], 'login, prices, fees,\ntext switches', 0.5)
  A([[190, 305], [400, 110]], 'login', 0.68)
  d.arrow([[15, 580], [5, 580], [5, 10], [380, 10], [380, 112], [400, 112]], 'login', 190, 10)
  A([[650, 50], [1170, 50]], 'settings', 0.6)
  A([[650, 100], [1170, 146]], 'accounts (read / write)', 0.4, true)
  d.arrow([[190, 308], [400, 292]], 'new order, status,\npayment', 295, 262)
  d.arrow([[400, 352], [190, 348]], 'order list,\nclaim slip', 295, 385)
  A([[650, 310], [1170, 328]], 'customers (read / write)', 0.62, true)
  A([[650, 340], [1170, 408]], 'orders (read / write)', 0.72, true)
  A([[630, 270], [790, 215]], '→ weight, service, payment\n← price total, paid or not', 0.38, true)
  A([[1040, 200], [1170, 236]], 'payment', 0.5)
  A([[1170, 76], [1040, 170]], 'prices, fees', 0.62)
  A([[190, 570], [400, 560]], 'door weight, trip\nresult, payment', 0.5)
  A([[400, 612], [190, 626]], 'trips for today', 0.5)
  A([[650, 540], [790, 250]], 'weight,\npayment', 0.45)
  A([[650, 575], [1170, 425]], 'trip status, weight', 0.42, true)
  A([[650, 612], [790, 622]], 'status\nevent', 0.5)
  A([[620, 378], [860, 570]], 'status event', 0.5)
  A([[1170, 100], [1110, 100], [1110, 600], [1040, 600]], 'text switches', 0.85)
  A([[1040, 632], [1170, 632]], 'SMS job', 0.5)
  A([[1040, 650], [1300, 722]], 'message\n(number, text)', 0.35)
  A([[1300, 775], [1040, 700]], 'delivery result', 0.62)
  A([[190, 825], [790, 825]], 'tracking code', 0.5)
  A([[790, 858], [190, 858]], 'order progress (public view)', 0.5)
  A([[1170, 440], [1140, 440], [1140, 850], [1040, 850]], 'order status', 0.8)
  d.save('dfd-level1.svg')
}
