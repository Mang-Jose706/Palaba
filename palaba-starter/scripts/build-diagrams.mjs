// Draws the Deliverable 2 diagrams as SVG files in docs/sia101/diagrams/.
// Usage (from the project folder): node scripts/build-diagrams.mjs
// The SVG files are the diagram sources. Each one is exported to PNG (white background, 2x).
import { writeFileSync } from 'node:fs'

const OUT = 'docs/sia101/diagrams/'
const NAVY = '#232F5C'
const ACC = '#3D7BEA'
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

class Diagram {
  constructor(w, h, fs = 17) {
    this.w = w; this.h = h; this.fs = fs; this.b = {}; this.parts = []; this.labels = []; this.back = []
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
      const lw = 46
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
        `<line x1="${x}" y1="${y + 26}" x2="${b.r}" y2="${y + 26}" stroke="${stroke}" stroke-width="1.5"${dash}/>`,
        this.text(b.cx, y + 13, num, { weight: 700 }),
        this.text(b.cx, y + 26 + (h - 26) / 2, rest.join('|'), { weight, size }),
      )
      return b
    } else s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${st}/>`
    this.parts.push(s, this.text(b.cx, b.cy + (kind === "cyl" ? 14 : 0) + (top ? 0 : 0), str, { weight, size }))
    return b
  }
  group(x, y, w, h, title, pos = 'top') {
    this.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#FAFBFD" stroke="#9AA5C4" stroke-width="1.5"/>` +
      this.text(x + 12, pos === 'top' ? y + 16 : y + h - 12, title, { size: this.fs - 1, weight: 700, anchor: 'start' }))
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
      const lines = label.split('\n'), s = this.fs - 2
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

// ───────── Figure 1: architecture ─────────
{
  const d = new Diagram(1000, 660)
  d.group(15, 8, 970, 100, 'Clients (React web app, built)')
  d.box('c1', 60, 40, 250, 56, 'Owner / Staff\nweb app')
  d.box('c2', 375, 40, 250, 56, 'Rider\nmobile web')
  d.box('c3', 690, 40, 250, 56, 'Customer\ntracking page')
  d.box('hub', 330, 150, 340, 74, 'REST API hub: auth, routing\n(planned: Node.js + Express)\ntoday: src/api mock', { kind: 'round', dashed: true })
  for (const [id, x] of [['c1', 400], ['c2', 500], ['c3', 600]]) d.arrow([[d.b[id].cx, 96], [d.b[id].cx, 128], [x, 128], [x, 150]])
  d.labels.push({ label: 'HTTPS REST', lx: 500, ly: 120 })
  d.group(15, 262, 970, 116, 'Service modules (built as functions of the mock API)', 'bottom')
  const sv = [['pp', 'Pricing &\nPayment'], ['ct', 'Customer\nTracking'], ['om', 'Order\nManagement'], ['rd', 'Rider Pickup\n& Delivery'], ['sn', 'SMS\nNotification']]
  sv.forEach(([id, t], i) => d.box(id, 47 + i * 185, 292, 165, 56, t))
  for (const [id, x] of [['pp', 385], ['ct', 450], ['om', 550], ['rd', 615]]) d.arrow([[x, 224], [x, 252], [d.b[id].cx, 252], [d.b[id].cx, 292]])
  d.box('bus', 400, 395, 390, 46, 'Event bus: publish-subscribe (planned)', { kind: 'round', dashed: true })
  d.arrow([[d.b.om.cx, 348], [d.b.om.cx, 395]], 'publish', d.b.om.cx + 36, 372)
  d.arrow([[d.b.rd.cx, 348], [d.b.rd.cx, 395]], 'publish', d.b.rd.cx + 36, 372)
  d.arrow([[790, 418], [d.b.sn.cx - 25, 418], [d.b.sn.cx - 25, 348]], 'subscribe', d.b.sn.cx - 25 - 34, 395)
  d.box('ob', 770, 480, 215, 58, 'SMS outbox queue\nwith retry (planned)', { kind: 'round', dashed: true })
  d.arrow([[d.b.sn.cx + 30, 348], [d.b.sn.cx + 30, 480]], 'add job', d.b.sn.cx + 30 + 0, 440)
  d.box('sms', 770, 585, 215, 58, 'Semaphore SMS API\n(external, planned)', { dashed: true })
  d.arrow([[830, 538], [830, 585]], 'send, retry', 785, 562)
  d.arrow([[925, 585], [925, 538]], 'result', 955, 562, { dashed: true })
  d.box('db', 130, 470, 230, 88, 'MySQL (planned)\ntoday: browser\nlocalStorage', { kind: 'cyl', dashed: true })
  d.arrow([[245, 378], [245, 470]], 'read / write', 245, 424)
  d.arrow([[770, 525], [360, 525]], 'jobs stored', 565, 508)
  d.note(30, 588, 'Legend', { size: 15, weight: 700, anchor: 'start' })
  d.box('l1', 30, 600, 170, 40, 'Built (prototype)')
  d.box('l2', 230, 600, 170, 40, 'Planned', { dashed: true })
  d.save('architecture.svg')
}

// ───────── Figure 3: drop-off flow ─────────
{
  const d = new Diagram(1000, 490)
  const y1 = 80, y2 = 255, y3 = 430
  d.box('s', 20, y1 - 30, 150, 60, 'Start: laundry\ndropped off', { kind: 'oval' })
  d.box('a', 205, y1 - 36, 180, 72, 'Staff creates order\nand weighs it\n(Received)')
  d.box('b', 420, y1 - 36, 160, 72, 'System computes\nprice')
  d.box('c', 615, y1 - 55, 200, 110, 'Cancel\nrequested?', { kind: 'diamond' })
  d.box('x', 860, y1 - 36, 125, 72, 'Cancel order\n(return the\npayment if paid)')
  d.box('e1', 850, y2 - 30, 135, 60, 'End:\nCancelled', { kind: 'oval' })
  d.box('d', 635, y2 - 36, 160, 72, 'Start washing\n(In progress)')
  d.box('r', 420, y2 - 36, 160, 72, 'Mark ready\n(Ready; text\nif switched on)')
  d.box('p', 190, y2 - 55, 190, 110, 'Paid in\nfull?', { kind: 'diamond' })
  d.box('q', 20, y2 - 36, 130, 72, 'Staff records\nfull payment')
  d.box('l', 205, y3 - 36, 160, 72, 'Release laundry\n(Claimed)')
  d.box('e2', 420, y3 - 30, 150, 60, 'End: Claimed', { kind: 'oval' })
  const B = d.b
  d.arrow([[170, y1], [205, y1]]); d.arrow([[385, y1], [420, y1]]); d.arrow([[580, y1], [615, y1]])
  d.arrow([[815, y1], [860, y1]], 'Yes', 837, y1 - 14)
  d.note(838, y1 + 62, '(only before\nwashing starts)', { size: 14 })
  d.arrow([[B.x.cx, B.x.b], [B.x.cx, B.e1.y]])
  d.arrow([[B.c.cx, B.c.b], [B.d.cx, B.d.y]], 'No', B.c.cx + 18, y1 + 80)
  d.arrow([[635, y2], [580, y2]]); d.arrow([[420, y2], [380, y2]])
  d.arrow([[190, y2], [150, y2]], 'No', 170, y2 - 14)
  d.arrow([[B.p.cx, B.p.b], [B.l.cx, B.l.y]], 'Yes', B.p.cx + 20, y2 + 70)
  d.arrow([[85, y2 + 36], [85, y3], [205, y3]])
  d.arrow([[365, y3], [420, y3]])
  d.save('flow-dropoff.svg')
}

// ───────── Figure 4: home pickup flow ─────────
{
  const d = new Diagram(1000, 710)
  d.box('s', 20, 30, 140, 60, 'Start: home\npickup asked', { kind: 'oval' })
  d.box('a', 190, 22, 205, 76, 'Staff books pickup: date,\ntime window, address,\nrider (Pickup scheduled)')
  d.box('t', 425, 30, 130, 60, 'Text sent:\nPickup\nscheduled')
  d.box('b', 585, 30, 135, 60, 'Rider goes\nto the door')
  d.box('d', 760, 8, 225, 104, 'Payment\noption?', { kind: 'diamond' })
  d.box('d1', 290, 195, 215, 92, 'At the door: rider\nweighs (final weight)\nand takes full payment')
  d.box('d2', 530, 195, 215, 92, 'After weighing: staff\nweigh at the shop,\ncustomer pays later')
  d.box('d3', 770, 195, 215, 92, 'On delivery: rider may\nweigh at the door,\ncustomer pays later')
  d.box('r', 360, 330, 290, 62, 'Laundry received at shop, then\nwashed (In progress, Ready)')
  d.box('h', 190, 320, 140, 82, 'Home\ndelivery?', { kind: 'diamond' })
  d.box('e0', 20, 331, 120, 60, 'End: Claimed\nat shop', { kind: 'oval' })
  d.box('o', 175, 470, 170, 72, 'Staff sends out\n(Out for delivery;\ntext sent)')
  d.box('p', 410, 465, 200, 82, 'Paid in\nfull?', { kind: 'diamond' })
  d.box('v', 700, 470, 140, 72, 'Rider marks\nDelivered')
  d.box('e', 865, 480, 120, 52, 'End', { kind: 'oval' })
  d.box('q', 410, 610, 200, 72, 'Rider records full\npayment at the door')
  const B = d.b
  d.arrow([[160, 60], [190, 60]]); d.arrow([[395, 60], [425, 60]]); d.arrow([[555, 60], [585, 60]]); d.arrow([[720, 60], [760, 60]])
  d.arrow([[872, 112], [872, 155], [397, 155], [397, 195]])
  d.arrow([[637, 155], [637, 195]])
  d.arrow([[872, 155], [872, 195]])
  d.note(470, 143, 'At the door', { size: 15 }); d.note(710, 143, 'After weighing', { size: 15 }); d.note(925, 175, 'On delivery', { size: 15 })
  for (const k of ['d1', 'd2', 'd3']) d.line(B[k].cx, B[k].b, B[k].cx, 310)
  d.line(397, 310, 877, 310)
  d.arrow([[505, 310], [505, 330]])
  d.arrow([[360, 361], [330, 361]])
  d.arrow([[190, 361], [140, 361]], 'No', 165, 349)
  d.arrow([[260, 402], [260, 470]], 'Yes', 280, 436)
  d.note(150, 440, '(customer collects:\nsee Figure 3)', { size: 13 })
  d.arrow([[345, 506], [410, 506]])
  d.arrow([[610, 506], [700, 506]], 'Yes', 655, 492)
  d.arrow([[840, 506], [865, 506]])
  d.arrow([[510, 547], [510, 610]], 'No', 528, 579)
  d.arrow([[610, 646], [770, 646], [770, 542]])
  d.save('flow-pickup.svg')
}

// ───────── Figure 5: notification flow ─────────
{
  const d = new Diagram(1000, 640)
  d.box('n', 530, 12, 340, 52, 'End: no text sent', { kind: 'oval' })
  d.box('s', 20, 130, 140, 60, 'Start: order\nstatus changes', { kind: 'oval' })
  d.box('a', 190, 122, 235, 76, 'Order Management publishes\norder.status_changed\nevent (planned)', { dashed: true })
  d.box('b', 455, 105, 200, 110, 'Does this\nevent need\na text?', { kind: 'diamond' })
  d.box('c', 710, 105, 200, 110, 'Is this text\nswitched on in\nSettings?', { kind: 'diamond' })
  d.box('d', 690, 290, 240, 76, 'SMS Notification adds a\njob to the SMS outbox\n(planned)', { dashed: true })
  d.box('e', 430, 292, 200, 72, 'Send job to\nSemaphore\n(planned)', { dashed: true })
  d.box('f', 190, 280, 190, 96, 'Sent OK?', { kind: 'diamond' })
  d.box('g', 20, 294, 125, 68, 'Mark job sent;\nkeep text log')
  d.box('h', 190, 450, 190, 96, 'Retries\nleft?', { kind: 'diamond' })
  d.box('w', 430, 456, 200, 84, 'Wait, then try again\n(count and delay:\nTO CONFIRM)')
  d.box('i', 190, 585, 190, 48, 'Mark job failed')
  d.box('e1', 430, 585, 100, 48, 'End', { kind: 'oval' })
  d.box('e2', 20, 400, 125, 48, 'End', { kind: 'oval' })
  const B = d.b
  d.arrow([[160, 160], [190, 160]]); d.arrow([[425, 160], [455, 160]])
  d.arrow([[655, 160], [710, 160]], 'Yes', 683, 146)
  d.arrow([[555, 105], [555, 64]], 'No', 575, 85)
  d.arrow([[810, 105], [810, 64]], 'No', 835, 85)
  d.arrow([[810, 215], [810, 290]], 'Yes', 830, 252)
  d.arrow([[690, 328], [630, 328]]); d.arrow([[430, 328], [380, 328]])
  d.arrow([[190, 328], [145, 328]], 'Yes', 168, 314)
  d.arrow([[285, 376], [285, 450]], 'No', 305, 413)
  d.arrow([[85, 362], [85, 400]])
  d.arrow([[380, 498], [430, 498]], 'Yes', 405, 484)
  d.arrow([[530, 456], [530, 364]], 'retry', 556, 410)
  d.arrow([[285, 546], [285, 585]], 'No', 305, 566)
  d.arrow([[380, 609], [430, 609]])
  d.save('flow-notification.svg')
}

// ───────── Figure 2: Level 1 data flow diagram ─────────
{
  const d = new Diagram(1500, 900, 18)
  const ext = (id, y, t) => d.box(id, 25, y, 160, 62, t)
  ext('owner', 60, 'Owner'); ext('staff', 300, 'Staff'); ext('rider', 540, 'Rider'); ext('cust', 790, 'Customer')
  const P = (id, x, y, t) => d.box(id, x, y, 230, 96, t, { kind: 'process' })
  P('p6', 400, 30, '6.0|Manage Settings\n& Accounts')
  P('p1', 400, 270, '1.0|Manage Orders')
  P('p2', 780, 150, '2.0|Compute Price &\nRecord Payment')
  P('p3', 400, 520, '3.0|Handle Pickup\n& Delivery')
  P('p5', 780, 570, '5.0|Send\nNotifications')
  P('p4', 780, 770, '4.0|Track Order')
  const S = (id, y, t, dashed) => d.box(id, 1230, y, 245, 52, t, { kind: 'store', dashed })
  S('d5', 40, 'D5|Settings'); S('d4', 120, 'D4|Users (staff, riders)'); S('d3', 210, 'D3|Payments'); S('d2', 300, 'D2|Customers')
  S('d1', 385, 'D1|Orders'); S('d6', 600, 'D6|SMS Outbox (planned)', true)
  d.box('sem', 1300, 700, 175, 62, 'Semaphore\n(external, planned)', { dashed: true })
  const A = (pts, label, t = 0.5, both = false) => d.arrow(pts, label, null, null, { t, both })
  // logins and settings
  A([[185, 91], [400, 70]], 'login, prices, fees,\ntext switches, approvals', 0.45)
  A([[185, 322], [400, 105]], 'login', 0.3)
  d.arrow([[25, 575], [8, 575], [8, 12], [380, 12], [380, 112], [400, 112]], 'login', 200, 12)
  A([[630, 50], [1230, 50]], 'settings', 0.6)
  A([[630, 95], [1230, 142]], 'accounts, approvals (read / write)', 0.5, true)
  // staff and orders
  A([[185, 325], [400, 300]], 'new order, status\nchange, payment')
  A([[400, 355], [185, 378]], 'order list,\nclaim slip')
  A([[630, 300], [1230, 322]], 'customers (read / write)', 0.62, true)
  A([[630, 335], [1230, 400]], 'orders (read / write)', 0.7, true)
  A([[600, 270], [780, 190]], 'weight, service,\npayment details', 0.4)
  A([[780, 246], [630, 335]], 'price total,\npaid or not', 0.5)
  A([[1010, 200], [1230, 236]], 'payment record')
  A([[1230, 70], [1010, 170]], 'prices, fees', 0.45)
  // rider
  A([[185, 565], [400, 558]], 'door weight, trip result,\ndoor payment')
  A([[400, 605], [185, 630]], 'trips for today')
  A([[630, 540], [780, 235]], 'weight,\npayment', 0.45)
  A([[630, 565], [1230, 418]], 'trip status, weight', 0.42, true)
  // notifications
  A([[630, 600], [780, 612]], 'status event')
  A([[600, 366], [830, 570]], 'status event')
  A([[1230, 84], [1110, 84], [1110, 590], [1010, 590]], 'text switches', 0.8)
  A([[1010, 626], [1230, 626]], 'SMS job')
  A([[1010, 640], [1300, 708]], 'message\n(number, text)', 0.4)
  A([[1300, 752], [1010, 676]], 'delivery result', 0.62)
  // tracking
  A([[185, 818], [780, 818]], 'tracking code')
  A([[780, 842], [185, 842]], 'order progress (public view)')
  A([[1230, 432], [1190, 432], [1190, 830], [1010, 830]], 'order status', 0.3)
  d.save('dfd-level1.svg')
}
