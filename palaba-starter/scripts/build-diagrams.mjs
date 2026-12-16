// Draws the Deliverable 2 diagrams as SVG files in docs/sia101/diagrams/.
// Usage (from the project folder): node scripts/build-diagrams.mjs
// The SVG files are the diagram sources. Each one is exported to PNG (white background, 2x).
import { writeFileSync } from 'node:fs'
// Figures 1 (architecture) and 2 (DFD) are now drawn by build-architecture.mjs and
// build-clear-diagrams.mjs; pass --old to also write the Phase 1 versions.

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
  if (process.argv.includes('--old')) d.save('architecture.svg') // replaced: see the file header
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
  d.box('r', 60, 368, 340, 52, 'Mark ready (Ready;\ntext sent)')
  d.box('p', 90, 444, 280, 84, 'Paid in full?', { kind: 'diamond' })
  d.box('q', 500, 452, 180, 68, 'Staff record the\nfull payment (rider\ncash handed in)')
  d.box('l', 60, 552, 340, 52, 'Release at the shop (Claimed), or\nthe rider delivers it (Delivered)')
  d.box('e2', 100, 628, 260, 34, 'End: Claimed or Delivered', { kind: 'oval' })
  const B = d.b
  d.arrow([[230, 40], [230, 64]]); d.arrow([[230, 116], [230, 140]]); d.arrow([[230, 176], [230, 200]])
  d.arrow([[370, 242], [500, 242]], 'Yes, before\nwashing starts', 435, 214)
  d.arrow([[590, 276], [590, 308]])
  d.arrow([[230, 284], [230, 308]], 'No', 250, 296)
  d.arrow([[230, 344], [230, 368]]); d.arrow([[230, 420], [230, 444]])
  d.arrow([[370, 486], [500, 486]], 'No', 435, 474)
  d.arrow([[230, 528], [230, 552]], 'Yes', 254, 540)
  d.arrow([[590, 520], [590, 578], [400, 578]])
  d.arrow([[230, 604], [230, 628]])
  d.save('flow-dropoff.svg')
}

// ───────── Figure 4: home pickup flow (top to bottom) ─────────
// Pickup scheduled → Picked up (in the rider's vehicle) → Received (dropped off at the shop).
{
  const d = new Diagram(700, 776, 17, 16)
  d.box('s', 220, 6, 260, 34, 'Start: home pickup asked', { kind: 'oval' })
  d.box('a', 40, 62, 620, 52, 'Staff books the pickup (date, address, rider). The customer\ngets a Pickup scheduled text. The order starts as Unpaid.')
  d.box('b', 100, 138, 500, 52, 'The rider picks up the laundry (Picked up), never\nweighs it; pins the home if it has no pin')
  d.box('d', 100, 214, 500, 52, 'The rider drops it off at the shop (Received);\nseveral orders can be dropped off at once')
  d.box('c', 40, 290, 620, 52, 'Staff weigh it at the shop and set the price. The customer\ngets the amount text with the shop e-wallet details.')
  d.box('r', 100, 366, 500, 52, 'Laundry washed (In progress, then Ready)')
  d.box('h', 210, 442, 280, 76, 'Home delivery?', { kind: 'diamond' })
  d.box('e0', 530, 450, 160, 60, 'End: Claimed at\nshop (Figure 3)', { kind: 'oval' })
  d.box('o', 100, 542, 500, 52, 'Staff sends it out (Out for delivery);\ntext sent to the customer')
  d.box('p', 210, 618, 280, 76, 'Paid in full?', { kind: 'diamond' })
  d.box('q', 530, 616, 160, 80, 'Rider collects the\nfull amount in cash;\nstaff record it later')
  d.box('v', 210, 718, 280, 36, 'Rider marks Delivered')
  d.arrow([[350, 40], [350, 62]])
  d.arrow([[350, 114], [350, 138]])
  d.arrow([[350, 190], [350, 214]])
  d.arrow([[350, 266], [350, 290]])
  d.arrow([[350, 342], [350, 366]])
  d.arrow([[350, 418], [350, 442]])
  d.arrow([[490, 480], [530, 480]], 'No', 510, 468)
  d.arrow([[350, 518], [350, 542]], 'Yes', 374, 530)
  d.arrow([[350, 594], [350, 618]])
  d.arrow([[490, 656], [530, 656]], 'No', 510, 644)
  d.arrow([[350, 694], [350, 718]], 'Yes', 374, 706)
  d.arrow([[610, 696], [610, 736], [490, 736]])
  d.save('flow-pickup.svg')
}

// ───────── Figure 5: notification flow (top to bottom) ─────────
// As built: rule 5 decides; the text goes to the SMS provider (Semaphore in
// production, an Android phone for the demo); the server follows its status;
// a failed or stuck text shows in Needs attention and staff can send it again.
{
  const d = new Diagram(700, 800, 17, 16)
  d.box('s', 100, 6, 260, 34, 'Start: order status changes', { kind: 'oval' })
  d.box('b', 70, 64, 320, 90, 'Does the customer\nneed to act?', { kind: 'diamond' })
  d.box('n', 480, 75, 190, 68, 'End: no text sent', { kind: 'oval' })
  d.box('c', 80, 178, 300, 88, 'Has the customer a\nmobile number?', { kind: 'diamond' })
  d.box('d', 40, 290, 380, 52, 'Write the text: order no. and amount\n(tracking link only with Semaphore)')
  d.box('e', 40, 366, 380, 52, 'Send it to the SMS provider\n(Semaphore, or an Android phone)')
  d.box('f', 110, 442, 240, 76, 'Accepted?', { kind: 'diamond' })
  d.box('x', 470, 442, 220, 76, 'Mark it "Not sent"\nwith the reason; show\nin Needs attention')
  d.box('y', 470, 360, 220, 56, 'Staff call the customer,\nor press Send again')
  d.box('g', 40, 542, 380, 52, 'Save the text (D6) and ask the\nprovider for its status every 10 s')
  d.box('i', 80, 618, 300, 90, 'Delivered within 2 min?\n(Semaphore: Sent)', { kind: 'diamond' })
  d.box('e1', 120, 732, 220, 40, 'End: text delivered', { kind: 'oval' })
  d.arrow([[230, 40], [230, 64]])
  d.arrow([[390, 109], [480, 109]], 'No', 435, 97)
  d.arrow([[230, 154], [230, 178]], 'Yes', 254, 166)
  d.arrow([[380, 222], [575, 222], [575, 143]], 'No', 470, 210)
  d.arrow([[230, 266], [230, 290]], 'Yes', 254, 278)
  d.arrow([[230, 342], [230, 366]])
  d.arrow([[230, 418], [230, 442]])
  d.arrow([[350, 480], [470, 480]], 'No', 410, 468)
  d.arrow([[230, 518], [230, 542]], 'Yes', 254, 530)
  d.arrow([[230, 594], [230, 618]])
  d.arrow([[230, 708], [230, 732]], 'Yes', 254, 720)
  d.arrow([[380, 663], [580, 663], [580, 518]], 'No', 470, 651)
  d.arrow([[580, 442], [580, 416]])
  d.arrow([[470, 392], [420, 392]])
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
  A([[190, 82], [400, 62]], 'login, prices, fees,\ne-wallet details', 0.5)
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
  A([[190, 570], [400, 560]], 'bags, trip\nresult, payment', 0.5)
  A([[400, 612], [190, 626]], 'trips for today', 0.5)
  A([[650, 540], [790, 250]], 'payment', 0.45)
  A([[650, 575], [1170, 425]], 'trip status', 0.42, true)
  A([[650, 612], [790, 622]], 'status\nevent', 0.5)
  A([[620, 378], [860, 570]], 'status event', 0.5)
  A([[1040, 632], [1170, 632]], 'SMS job', 0.5)
  A([[1040, 650], [1300, 722]], 'message\n(number, text)', 0.35)
  A([[1300, 775], [1040, 700]], 'delivery result', 0.62)
  A([[190, 825], [790, 825]], 'tracking code', 0.5)
  A([[790, 858], [190, 858]], 'order progress (public view)', 0.5)
  A([[1170, 440], [1140, 440], [1140, 850], [1040, 850]], 'order status', 0.8)
  if (process.argv.includes('--old')) d.save('dfd-level1.svg') // replaced: see the file header
}
