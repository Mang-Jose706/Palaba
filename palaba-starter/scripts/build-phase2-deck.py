"""Builds the Phase 2 defense deck: docs/sia101/phase2-deck/Palaba-Phase2-Defense.pptx

Content follows docs/sia101/05-phase2-presentation.md (16 slides: the 15 required,
with "Data flow & process flow" split in two). Images come from docs/sia101/diagrams,
the app snapshots in docs/sia101/phase2-deck/snapshots and the icons in .../icons.

Usage: python scripts/build-phase2-deck.py
"""
from pathlib import Path

from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / 'docs' / 'sia101'
DECK = DOCS / 'phase2-deck'
DIAG = DOCS / 'diagrams'
SNAP = DECK / 'snapshots'
ICON = DECK / 'icons'
OUT = DECK / 'Palaba-Phase2-Defense.pptx'

# Palaba's own colors (the app's navy, blue and aqua)
NAVY = RGBColor(0x23, 0x2F, 0x5C)
NAVY_DEEP = RGBColor(0x1A, 0x23, 0x47)
BLUE = RGBColor(0x3D, 0x7B, 0xEA)
AQUA = RGBColor(0x22, 0xC3, 0xE6)
TINT = RGBColor(0xEE, 0xF3, 0xFD)
BG = RGBColor(0xF4, 0xF7, 0xFC)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
MUTED = RGBColor(0x5B, 0x67, 0x85)
LINE = RGBColor(0xDD, 0xE4, 0xF0)
RED = RGBColor(0xC2, 0x41, 0x3A)
GREEN = RGBColor(0x1E, 0x8E, 0x5A)
ICE = RGBColor(0xC9, 0xD8, 0xF6)

HEAD = 'Arial'
BODY = 'Calibri'

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
TITLE_ONLY = prs.slide_layouts[5]
SW, SH = 13.333, 7.5


# ── helpers ──────────────────────────────────────────────────────────
def alpha(shape, pct):
    """Make a shape's solid fill see-through (pct = opacity 0-100)."""
    clr = shape.fill._xPr.find(qn('a:solidFill'))[0]
    a = etree.SubElement(clr, qn('a:alpha'))
    a.set('val', str(int(pct * 1000)))


def no_shadow(shape):
    sp_pr = shape._element.spPr
    eff = sp_pr.find(qn('a:effectLst'))
    if eff is None:
        etree.SubElement(sp_pr, qn('a:effectLst'))


def box(slide, x, y, w, h, fill=WHITE, line=None, radius=0.08, shape=MSO_SHAPE.ROUNDED_RECTANGLE, name=None):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = radius
    s.fill.solid()
    s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line
        s.line.width = Pt(1)
    no_shadow(s)
    if name:
        s.name = name
    s.text_frame.text = ''
    return s


def text(slide, x, y, w, h, paras, size=16, color=NAVY, bold=False, font=BODY, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, space_after=6, name=None):
    """paras: a string, or a list of paragraphs; each paragraph a string or a list of
    (text, {size, color, bold, font, italic}) runs."""
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        tb.name = name
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    if isinstance(paras, str):
        paras = [paras]
    for i, p in enumerate(paras):
        para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        para.alignment = align
        para.space_after = Pt(space_after)
        runs = [(p, {})] if isinstance(p, str) else p
        for t, o in runs:
            r = para.add_run()
            r.text = t
            f = r.font
            f.size = Pt(o.get('size', size))
            f.bold = o.get('bold', bold)
            f.italic = o.get('italic', False)
            f.name = o.get('font', font)
            f.color.rgb = o.get('color', color)
    return tb


def bullets(slide, x, y, w, h, items, size=16, color=NAVY, space_after=8):
    tb = text(slide, x, y, w, h, items, size=size, color=color, space_after=space_after)
    for p in tb.text_frame.paragraphs:
        pPr = p._p.get_or_add_pPr()
        pPr.set('marL', str(Emu(Inches(0.28))))
        pPr.set('indent', str(-Emu(Inches(0.28))))
        bu = etree.SubElement(pPr, qn('a:buChar'))
        bu.set('char', '•')
    return tb


def icon(slide, x, y, d, name, fill=BLUE):
    c = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
    c.fill.solid()
    c.fill.fore_color.rgb = fill
    c.line.fill.background()
    no_shadow(c)
    c.name = f'icon-{name}'
    pad = d * 0.24
    slide.shapes.add_picture(str(ICON / f'{name}.png'), Inches(x + pad), Inches(y + pad), Inches(d - 2 * pad), Inches(d - 2 * pad))


def picture(slide, path, x, y, w=None, h=None, border=True, alt=''):
    """Place an image inside the (x, y, w, h) box, keeping its proportions, centred."""
    iw, ih = Image.open(path).size
    if w and h:
        scale = min(w / iw, h / ih)
        pw, ph = iw * scale, ih * scale
        px, py = x + (w - pw) / 2, y + (h - ph) / 2
    elif w:
        pw, ph, px, py = w, w * ih / iw, x, y
    else:
        pw, ph, px, py = h * iw / ih, h, x, y
    pic = slide.shapes.add_picture(str(path), Inches(px), Inches(py), Inches(pw), Inches(ph))
    if border:
        pic.line.color.rgb = LINE
        pic.line.width = Pt(1)
    if alt:
        pic._element.nvPicPr.cNvPr.set('descr', alt)
    return pic


def crop(name, box_css):
    """A part of a 2x snapshot (box in CSS pixels), saved next to it as <name>-crop.png."""
    im = Image.open(SNAP / f'{name}.png')
    out = SNAP / f'{name}-crop.png'
    im.crop(tuple(v * 2 for v in box_css)).save(out)
    return out


def bubbles(slide, spots):
    """The soap-bubble motif (as on the app's log in page)."""
    for x, y, d, op in spots:
        b = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
        b.fill.solid()
        b.fill.fore_color.rgb = AQUA
        alpha(b, op)
        b.line.color.rgb = ICE
        b.line.width = Pt(0.75)
        no_shadow(b)
        b.name = 'bubble'


def new_slide(title, dark=False, notes=''):
    s = prs.slides.add_slide(TITLE_ONLY)
    bg = s.background.fill
    bg.solid()
    bg.fore_color.rgb = NAVY if dark else BG
    t = s.shapes.title
    t.left, t.top, t.width, t.height = Inches(0.6), Inches(0.42), Inches(12.1), Inches(0.85)
    tf = t.text_frame
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf.text = title
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.LEFT
    f = p.runs[0].font
    f.size, f.bold, f.name = Pt(34), True, HEAD
    f.color.rgb = WHITE if dark else NAVY
    if notes:
        s.notes_slide.notes_text_frame.text = notes
    return s


def kicker(slide, label, dark=False):
    """Small section label above the title (e.g. 'PART 2 · ARCHITECTURE')."""
    text(slide, 0.6, 0.18, 8, 0.3, label.upper(), size=11, bold=True, color=AQUA if dark else BLUE, font=HEAD)


def card(slide, x, y, w, h, title, body, ic=None, fill=WHITE, ic_fill=BLUE, title_size=17, body_size=14, title_lines=1):
    box(slide, x, y, w, h, fill=fill, line=LINE)
    tx = x + 0.3
    if ic:
        icon(slide, x + 0.3, y + 0.3, 0.62, ic, ic_fill)
        tx = x + 1.12
    text(slide, tx, y + 0.3, x + w - tx - 0.25, 0.4 * title_lines, title, size=title_size, bold=True, font=HEAD, space_after=0)
    by = y + 0.42 + 0.3 * title_lines + 0.05
    text(slide, tx, by, x + w - tx - 0.25, y + h - by - 0.15, body, size=body_size, color=MUTED, space_after=4)


# ── 1 · Title ────────────────────────────────────────────────────────
s = new_slide('Palaba', dark=True, notes=(
    "Good morning. We are [group], and this is Palaba, a laundry order tracker for small laundry shops. "
    "The name comes from the Filipino word laba, to wash. In Phase 1 we showed the design. Today we show the "
    "working system: a React app, an Express API, and a MySQL database, with texts, online payment, and location pins."))
bubbles(s, [(10.9, -0.6, 2.6, 18), (12.2, 1.6, 0.9, 25), (-0.5, 5.9, 2.0, 14), (5.7, 6.6, 0.6, 30), (4.6, 0.3, 0.35, 35)])
t = s.shapes.title
t.top, t.height = Inches(1.65), Inches(1.3)
t.text_frame.paragraphs[0].runs[0].font.size = Pt(66)
text(s, 0.6, 2.95, 6.2, 0.6, 'Laundry Shop Order Tracker', size=28, color=ICE, font=HEAD, bold=True)
text(s, 0.6, 3.75, 6.0, 1.0, 'One system for orders, pricing, riders, customer tracking and texts', size=18, color=WHITE)
text(s, 0.6, 5.55, 6.2, 0.9, [[('SIA 101 · System Integration and Architecture 1', {'bold': True})], '[Group name] · [Members] · [Date]'], size=15, color=ICE, space_after=4)
picture(s, SNAP / 'dashboard.png', 6.95, 1.55, w=5.8, alt='Palaba dashboard')

# ── 2 · Problem & business scenario ──────────────────────────────────
s = new_slide('The problem and the business scenario', notes=(
    "A small laundry shop takes drop-offs at the counter and home pickups by chat. Orders are written in a notebook, "
    "so the owner can't see what is due today. Customers keep calling to ask if their laundry is ready. Prices are "
    "computed by hand, mistakes happen, and laundry sometimes leaves unpaid. Riders also lose time finding a house from "
    "a typed address. Palaba keeps one record per order, computes the price, blocks unpaid releases, texts customers "
    "only when they must act, and lets customers pin their exact location."))
kicker(s, 'Part 1 · The shop today')
problems = [
    ('notebook', 'Orders in notebooks and chats', 'The owner can’t see what is due today.'),
    ('phone', 'Customers keep calling', '"Is my laundry ready yet?"'),
    ('calc', 'Prices worked out by hand', 'Mistakes, and laundry leaves unpaid.'),
    ('pin', 'Riders can’t find the house', 'A typed address is not enough.'),
]
for i, (ic, ttl, body) in enumerate(problems):
    x = 0.6 + (i % 2) * 3.95
    y = 1.6 + (i // 2) * 2.55
    card(s, x, y, 3.75, 2.3, ttl, body, ic=ic, ic_fill=RED, title_lines=2)
box(s, 8.75, 1.6, 4.0, 4.85, fill=NAVY)
text(s, 9.1, 1.9, 3.4, 0.5, 'Palaba’s answer', size=20, bold=True, color=WHITE, font=HEAD)
bullets(s, 9.1, 2.55, 3.4, 3.8, [
    'One record and one status per order',
    'Price computed from weight and service',
    'Unpaid laundry is never released',
    'Texts only when the customer must act',
    'Customers pin their exact location',
], size=16, color=WHITE, space_after=10)

# ── 3 · Users & subsystems ───────────────────────────────────────────
s = new_slide('Four users, five subsystems, one database', notes=(
    "Palaba has four users. The owner runs the shop and sets prices, washing slots and accounts. Staff handle the "
    "counter. Riders use their phones for pickups and deliveries. Customers never log in: they scan the QR code on the "
    "claim slip or type their order number and mobile number. Five subsystems share one database through one API: "
    "order management, pricing and payment, rider trips, customer tracking, and SMS notifications."))
kicker(s, 'Part 1 · Target users and subsystems')
users = [
    ('owner', 'Owner', 'Prices, slots, accounts, reports, plus all staff tasks'),
    ('staff', 'Staff', 'Create, weigh, start and release orders; record payments'),
    ('rider', 'Rider', 'Pickups and deliveries on a phone; pins the customer’s spot'),
    ('customer', 'Customer', 'No login: tracks the order, pins location, pays online'),
]
for i, (ic, ttl, body) in enumerate(users):
    card(s, 0.6 + i * 3.08, 1.55, 2.88, 2.35, ttl, body, ic=ic)
text(s, 0.6, 4.25, 8, 0.4, 'SUBSYSTEMS, ALL BEHIND ONE REST API', size=12, bold=True, color=MUTED, font=HEAD)
subs = [('orders', 'Order\nManagement'), ('pay', 'Pricing &\nPayment'), ('trips', 'Rider Pickup\n& Delivery'), ('track', 'Customer\nTracking'), ('sms', 'SMS\nNotification')]
for i, (ic, ttl) in enumerate(subs):
    x = 0.6 + i * 2.13
    box(s, x, 4.7, 1.98, 1.75, fill=TINT)
    icon(s, x + 0.69, 4.88, 0.6, ic, BLUE)
    text(s, x + 0.1, 5.58, 1.78, 0.8, ttl.split('\n'), size=14, bold=True, align=PP_ALIGN.CENTER, space_after=0)
box(s, 11.3, 4.7, 1.43, 1.75, fill=NAVY)
icon(s, 11.71, 4.88, 0.6, 'db', AQUA)
text(s, 11.35, 5.58, 1.33, 0.8, ['MySQL', '14 tables'], size=14, bold=True, color=WHITE, align=PP_ALIGN.CENTER, space_after=0)

# ── 4 · BPM ──────────────────────────────────────────────────────────
s = new_slide('Every order is one of four combinations', notes=(
    "Every order is one of four combinations: how the laundry reaches the shop, and how it goes back. The combination "
    "decides the fees and when the customer can pay. Staff always weigh at the shop, so a home pickup is priced only "
    "after weighing, and the customer is texted the amount. Two rules hold for all four: full payment only, and laundry "
    "is never handed over unpaid. A rider who collects cash marks it, and staff record the payment when the cash is handed in."))
kicker(s, 'Part 1 · Business process (BPM)')
text(s, 2.45, 1.45, 2.9, 0.35, 'BACK: CLAIM AT SHOP', size=12, bold=True, color=MUTED, font=HEAD, align=PP_ALIGN.CENTER)
text(s, 5.45, 1.45, 2.9, 0.35, 'BACK: DELIVERY', size=12, bold=True, color=MUTED, font=HEAD, align=PP_ALIGN.CENTER)
rows = [('IN: DROP-OFF', [('No fees', 'Pay now or at pickup'), ('Delivery fee', 'Pay now or to the rider')]),
        ('IN: HOME PICKUP', [('Pickup fee', 'Pay after weighing'), ('Both fees', 'After weighing, or to the rider')])]
for r, (label, cells) in enumerate(rows):
    y = 1.85 + r * 1.95
    text(s, 0.6, y + 0.55, 1.75, 0.8, label, size=12, bold=True, color=MUTED, font=HEAD)
    for c, (fee, pay) in enumerate(cells):
        x = 2.45 + c * 3.0
        box(s, x, y, 2.85, 1.8, fill=WHITE if (r + c) % 2 else TINT, line=LINE)
        text(s, x + 0.25, y + 0.35, 2.4, 0.5, fee, size=18, bold=True, font=HEAD)
        text(s, x + 0.25, y + 0.9, 2.4, 0.8, pay, size=15, color=MUTED)
text(s, 0.6, 5.95, 7.8, 0.9, [[('Rules for all four: ', {'bold': True}), ('full payment only, and laundry is never handed over unpaid. Riders only collect cash; staff record every payment.', {})]], size=15)
box(s, 8.85, 1.45, 3.9, 5.4, fill=WHITE, line=LINE)
text(s, 9.15, 1.7, 3.4, 0.4, 'Order statuses', size=17, bold=True, font=HEAD)
steps = ['Pickup scheduled', 'Picked up (on the way)', 'Received (weighed)', 'In progress', 'Ready', 'Out for delivery', 'Claimed or Delivered']
for i, st in enumerate(steps):
    y = 2.25 + i * 0.58
    c = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(9.2), Inches(y), Inches(0.38), Inches(0.38))
    c.fill.solid()
    c.fill.fore_color.rgb = BLUE if i < len(steps) - 1 else GREEN
    c.line.fill.background()
    no_shadow(c)
    text(s, 9.2, y + 0.05, 0.38, 0.3, str(i + 1), size=12, bold=True, color=WHITE, align=PP_ALIGN.CENTER, font=HEAD)
    text(s, 9.8, y + 0.04, 2.8, 0.35, st, size=15)
text(s, 9.15, 6.38, 3.4, 0.4, 'Cancel only before washing starts', size=12, color=MUTED)

# ── 5 · Architecture ─────────────────────────────────────────────────
s = new_slide('Three tiers, one API in front of everything', notes=(
    "Palaba has three tiers. Owners, staff, riders and customers use one React web app on a laptop or phone. Every call "
    "goes to one Express REST API. The API checks the login and the role, applies the business rules, and saves the change "
    "to MySQL as one transaction: all of it or nothing. Outside services are behind the API: texts go out through Semaphore "
    "in production or an Android phone for the demo, online payment goes through PayMongo, and maps come from OpenStreetMap. "
    "For the demo, a secure Cloudflare tunnel gives the laptop a public HTTPS address; in production each shop gets its own "
    "cloud hosting."))
kicker(s, 'Part 2 · System architecture')
picture(s, DIAG / 'architecture-phase2.png', 0.6, 1.4, w=12.13, h=5.9, alt='Palaba system architecture diagram')

# ── 6 · ERD ──────────────────────────────────────────────────────────
s = new_slide('Database design: 14 tables around orders', notes=(
    "The database has 14 tables. Orders sit in the center. Each order belongs to one customer and may have a rider. Around "
    "it are its payments, its status history, its clothes list, its bulky items like comforters, and every text sent about "
    "it, with its delivery status. Prices are copied into each order when it is made, so changing a price never changes an "
    "old order. A payment removed by mistake stays on record. The customer table holds the location pin, so every later "
    "order goes straight to the right house."))
kicker(s, 'Part 2 · Database design and ERD')
picture(s, DIAG / 'erd-slide.png', 0.6, 1.4, w=8.7, h=5.85, alt='Entity relationship diagram')
box(s, 9.6, 1.4, 3.13, 5.85, fill=WHITE, line=LINE)
text(s, 9.9, 1.65, 2.6, 0.4, 'Design choices', size=17, bold=True, font=HEAD)
bullets(s, 9.9, 2.2, 2.6, 4.9, [
    'Prices copied into each order: old orders never change',
    'Removed payments stay on record',
    'Each text saved with its delivery status',
    'The customer’s location pin is reused on every order',
    'An extra JSON column on every table for later fields',
], size=14, space_after=9)

# ── 7 · Data flow (DFD) ──────────────────────────────────────────────
s = new_slide('Data flow: who sends what to whom', notes=(
    "This is the Level 1 data flow diagram: four users and the SMS provider outside, six processes, six data stores. Staff "
    "send a new order to Manage Orders, which saves the customer and the order and asks Pricing for the total. When a "
    "status changes, Send Notifications decides whether the customer must act, sends the text, and records it in the Texts "
    "store with its delivery status. The customer checks the same status any time through Track Order."))
kicker(s, 'Part 2 · Data flow')
picture(s, DIAG / 'dfd-level1-clear.png', 0.6, 1.4, w=9.0, h=5.9, alt='Level 1 data flow diagram')
box(s, 9.85, 1.4, 2.88, 5.9, fill=NAVY)
stats = [('4 + 1', 'users and the SMS provider'), ('6', 'processes'), ('6', 'data stores')]
for i, (big, small) in enumerate(stats):
    y = 1.75 + i * 1.75
    text(s, 10.15, y, 2.4, 0.8, big, size=40, bold=True, color=WHITE, font=HEAD)
    text(s, 10.15, y + 0.85, 2.4, 0.6, small, size=14, color=ICE)

# ── 8 · Process flow ─────────────────────────────────────────────────
s = new_slide('Process flow: a home pickup and its texts', notes=(
    "Two process flows. On the left, a home pickup: staff book it, the rider only picks up and never weighs, staff weigh "
    "it at the shop and the customer is texted the amount; a delivered order is paid before or at the door. On the right, "
    "the notification flow: a text goes out only when the customer must act. Each text is followed every 10 seconds until "
    "it is delivered. A failed text, or one still waiting after two minutes, appears in Needs attention, where staff can "
    "call the customer or send it again."))
kicker(s, 'Part 2 · Process flow')
for i, (img, cap) in enumerate([('flow-pickup.png', 'Home pickup and delivery'), ('flow-notification.png', 'Notification: only when the customer must act')]):
    x = 0.6 + i * 6.17
    box(s, x, 1.4, 5.96, 5.9, fill=WHITE, line=LINE)
    text(s, x + 0.3, 1.58, 5.4, 0.4, cap, size=15, bold=True, font=HEAD)
    picture(s, DIAG / img, x + 0.3, 2.05, w=5.36, h=5.05, border=False, alt=cap)

# ── 9 · Integration patterns & API ───────────────────────────────────
s = new_slide('Integration patterns and API endpoints', notes=(
    "We use five integration patterns. Request-response: the app asks and gets an answer right away. Hub-and-spoke: one API "
    "handles every request, so the rules live in one place. Event-driven texts: a status change triggers the SMS module, "
    "which applies one rule. Polling: the server asks the SMS provider about each text until it is delivered. Webhook: "
    "PayMongo calls our API when a customer pays, and the API checks the signature before recording the payment. The API "
    "has about 50 endpoints; these six cover a whole order."))
kicker(s, 'Part 2 · Integration')
patterns = [
    ('Request-Response', 'App ↔ REST API, e.g. creating an order'),
    ('Hub-and-Spoke', 'One API in front of the database, SMS and PayMongo'),
    ('Event-driven texts', 'A status change triggers the SMS module'),
    ('Polling', 'The server asks the SMS provider for each text’s status'),
    ('Webhook', 'PayMongo calls the API when a customer pays (signed)'),
]
for i, (p, where) in enumerate(patterns):
    y = 1.45 + i * 1.07
    box(s, 0.6, y, 6.6, 0.92, fill=WHITE, line=LINE)
    text(s, 0.85, y + 0.12, 0.5, 0.7, str(i + 1), size=26, bold=True, color=BLUE, font=HEAD, anchor=MSO_ANCHOR.MIDDLE)
    text(s, 1.45, y + 0.13, 5.6, 0.35, p, size=16, bold=True, font=HEAD)
    text(s, 1.45, y + 0.48, 5.6, 0.35, where, size=14, color=MUTED)
box(s, 7.5, 1.45, 5.23, 5.2, fill=NAVY)
text(s, 7.8, 1.7, 4.7, 0.4, 'Sample endpoints (about 50 in all)', size=16, bold=True, color=WHITE, font=HEAD)
eps = [('POST', '/api/auth/login'), ('POST', '/api/orders'), ('POST', '/api/orders/{id}/status'), ('POST', '/api/orders/{id}/payment'), ('POST', '/api/track/find'), ('GET', '/api/track/{code}')]
for i, (m, path) in enumerate(eps):
    y = 2.35 + i * 0.68
    text(s, 7.8, y, 0.9, 0.4, m, size=14, bold=True, color=AQUA, font='Consolas')
    text(s, 8.7, y, 3.9, 0.4, path, size=14, color=WHITE, font='Consolas')

# ── 10 · Live demo ───────────────────────────────────────────────────
s = new_slide('Live demo', dark=True, notes=(
    "Demo script, about 4 minutes. 1) Log in as staff. Create a home pickup for a volunteer's phone number; their phone "
    "gets the Pickup set text. 2) On the phone, open the Track page, enter the order number and mobile number, and pin the "
    "location. 3) Log in as the rider on a second phone: Navigate goes straight to the pin; mark it picked up, then drop it off at the shop under To drop off. 4) Back on "
    "the laptop, weigh the order; the customer gets the amount; pay online with the payment simulator. 5) Mark it ready or "
    "send it out: another text; show the order's texts marked Delivered. 6) Try to release an unpaid order and see it refused. "
    "Before presenting: XAMPP MySQL on, npm run demo, SMS phone charging with the app open, one test text. Backup: npm run lan."))
kicker(s, 'Part 3 · Live demo', dark=True)
bubbles(s, [(11.9, -0.5, 1.8, 16), (-0.4, 6.4, 1.3, 18)])
demo = [
    'Book a home pickup: the customer gets a text',
    'Customer finds the order on the Track page and pins the location',
    'Rider navigates to the pin, picks it up and drops it off at the shop',
    'Staff weigh it: the amount is texted; pay online',
    'Mark ready or send out: another text, marked Delivered',
    'Try to release an unpaid order: refused',
]
for i, d in enumerate(demo):
    y = 1.5 + i * 0.86
    c = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(0.6), Inches(y), Inches(0.55), Inches(0.55))
    c.fill.solid()
    c.fill.fore_color.rgb = AQUA
    c.line.fill.background()
    no_shadow(c)
    text(s, 0.6, y + 0.1, 0.55, 0.4, str(i + 1), size=17, bold=True, color=NAVY, align=PP_ALIGN.CENTER, font=HEAD)
    text(s, 1.4, y + 0.1, 5.3, 0.7, d, size=17, color=WHITE)
for i, (img, cap) in enumerate([('track-find.png', 'Track page'), ('tracking.png', 'Customer tracking'), ('rider-trip.png', 'Rider trip')]):
    x = 7.0 + i * 1.95
    picture(s, SNAP / img, x, 1.5, w=1.8, alt=cap)
    text(s, x, 5.3, 1.8, 0.3, cap, size=12, color=ICE, align=PP_ALIGN.CENTER)

# ── 11 · Scalability & performance ───────────────────────────────────
s = new_slide('Scalability and performance', notes=(
    "Palaba is built for one shop per server. The server keeps the shop's data in memory, so pages load fast, and each change "
    "writes only the records that changed, in one transaction. Changes are handled one at a time, so two staff never overwrite "
    "each other. Washing slots limit how many loads the shop accepts a day, and each comforter takes its own slot; the dashboard "
    "shows the slots left for the whole week. To serve many shops, each shop gets its own copy in the cloud; a shared, "
    "multi-tenant version is the next step. The API layer is already separate, so that change stays in the server."))
kicker(s, 'Part 4 · Quality')
items = [
    ('server', 'One shop, one server', 'Single-tenant hosting: each shop gets its own server and database.'),
    ('gauge', 'Fast reads, small writes', 'Data kept in memory; only changed records are saved, one change at a time.'),
    ('calendar', 'Washing slots', 'Daily capacity (default 30) stops overbooking; comforters take a slot each.'),
    ('layers', 'Next: many shops', 'Multi-tenant hosting; the API layer is already separate.'),
]
for i, (ic, ttl, body) in enumerate(items):
    card(s, 0.6, 1.45 + i * 1.38, 6.2, 1.26, ttl, body, ic=ic, title_size=16, body_size=14)
picture(s, crop('dashboard-week', (250, 20, 760, 250)), 7.1, 1.45, w=5.63, alt='Dashboard: slots left this week')
text(s, 7.1, 4.15, 5.63, 0.6, 'Hover the slots box: slots left for the next 7 days', size=12, color=MUTED)

# ── 12 · Security & governance ───────────────────────────────────────
s = new_slide('Security and governance', notes=(
    "The server checks every request, not just the screens. Passwords are hashed with bcrypt, and ten wrong tries block that "
    "username for 15 minutes. Each login gets a token that lasts seven days, and every route checks the role: a rider can open "
    "only their own trips. Only the owner creates accounts and sets passwords. The public tracking page hides phone numbers, "
    "staff names and the customer's coordinates, and finding an order needs both the order number and the mobile number. "
    "Every status change is logged with who did it and when."))
kicker(s, 'Part 4 · Quality')
sec = [
    ('lock', 'Passwords hashed with bcrypt', 'Never stored as plain text'),
    ('key', 'Login tokens and role checks', 'Every route checks owner, staff or rider; riders see only their trips'),
    ('users', 'No public sign-up', 'Only the owner creates accounts and sets passwords'),
    ('eyeoff', 'Private tracking page', 'No phone numbers, staff names or pin coordinates; lookups need order no. + mobile'),
    ('history', 'Audit trail', 'Every status change records who and when, undos too'),
]
for i, (ic, ttl, body) in enumerate(sec):
    y = 1.45 + i * 1.07
    icon(s, 0.6, y + 0.1, 0.7, ic, NAVY)
    text(s, 1.55, y + 0.1, 6.3, 0.38, ttl, size=17, bold=True, font=HEAD)
    text(s, 1.55, y + 0.5, 6.3, 0.45, body, size=14, color=MUTED)
for i, (big, small) in enumerate([('10', 'wrong tries, then a 15-minute block'), ('7 days', 'login token life'), ('10 / 15 min', 'order lookups per visitor')]):
    y = 1.45 + i * 1.8
    box(s, 8.6, y, 4.13, 1.6, fill=TINT)
    text(s, 8.9, y + 0.2, 3.6, 0.75, big, size=36, bold=True, color=BLUE, font=HEAD)
    text(s, 8.9, y + 0.98, 3.6, 0.5, small, size=14, color=NAVY)

# ── 13 · Error handling & monitoring ─────────────────────────────────
s = new_slide('Error handling and monitoring', notes=(
    "If a business rule fails or MySQL fails in the middle of a change, the server undoes the whole change, so data is never "
    "half-saved, and the user sees a clear message without internal details. The server logs every request with its status and "
    "time. For daily monitoring, the Needs attention bell lists what staff must act on: overdue orders, failed pickups, pickups "
    "whose date passed, unclaimed laundry, cash still with a rider, and texts that failed or got stuck on the SMS phone. An "
    "online payment with the wrong amount, or a double payment, is flagged instead of recorded."))
kicker(s, 'Part 4 · Quality')
err = [
    ('undo', 'All or nothing', 'A failed rule or database error undoes the whole change.'),
    ('log', 'Plain messages, full logs', 'Users see a clear message; details stay in the server log.'),
    ('bell', 'Needs attention', 'Overdue, failed trips, missed pickups, unclaimed, cash with rider, texts not sent.'),
    ('flag', 'Payments checked', 'A wrong amount or double payment is flagged, never recorded.'),
]
for i, (ic, ttl, body) in enumerate(err):
    card(s, 0.6, 1.45 + i * 1.38, 6.2, 1.26, ttl, body, ic=ic, title_size=16, body_size=14)
picture(s, crop('attention', (680, 20, 1260, 270)), 7.1, 1.45, w=5.63, alt='Needs attention panel')
text(s, 7.1, 4.0, 5.63, 0.6, 'The bell lists what staff must act on today', size=12, color=MUTED)

# ── 14 · Testing & mocking ───────────────────────────────────────────
s = new_slide('System testing and mocking', notes=(
    "All 211 automated tests pass, in three layers. The business rule tests check pricing, statuses, payments, slots, rider "
    "trips, texts, location pins and password reset against a sample shop in memory. The API tests check logins, roles, limits, "
    "and that a failed change saves nothing, using an in-memory database. The mapping tests check that every field survives "
    "MySQL unchanged. Outside services are mocked: a fake SMS phone in the tests, and a payment simulator that sends the same "
    "signed webhook as PayMongo. We also tested on real phones and found that networks drop texts with links from a regular "
    "SIM, so demo texts carry no link."))
kicker(s, 'Part 4 · Quality')
box(s, 0.6, 1.45, 3.6, 2.6, fill=NAVY)
text(s, 0.9, 1.65, 3.0, 1.2, '211', size=72, bold=True, color=WHITE, font=HEAD)
text(s, 0.9, 2.95, 3.0, 0.9, ['automated tests', 'all passing (Vitest)'], size=16, color=ICE, space_after=2)
cd = CategoryChartData()
cd.categories = ['Business rules', 'API', 'Database mapping']
cd.add_series('Tests', (190, 13, 8))
gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Inches(4.5), Inches(1.45), Inches(8.23), Inches(2.6), cd)
ch = gf.chart
ch.has_legend = False
ch.has_title = True
ch.chart_title.text_frame.text = 'Tests per layer'
tr = ch.chart_title.text_frame.paragraphs[0].runs[0].font
tr.size, tr.bold, tr.color.rgb, tr.name = Pt(14), True, NAVY, BODY
plot = ch.plots[0]
plot.gap_width = 60
plot.has_data_labels = True
dl = plot.data_labels
dl.font.size, dl.font.color.rgb, dl.font.name = Pt(13), NAVY, BODY
dl.position = XL_LABEL_POSITION.OUTSIDE_END
plot.series[0].format.fill.solid()
plot.series[0].format.fill.fore_color.rgb = BLUE
ca = ch.category_axis
ca.reverse_order = True
ca.tick_labels.font.size, ca.tick_labels.font.color.rgb, ca.tick_labels.font.name = Pt(13), NAVY, BODY
ca.format.line.color.rgb = LINE
va = ch.value_axis
va.visible = False
va.has_major_gridlines = False
mocks = [
    ('Data store', 'A sample shop in memory'),
    ('Database and sessions', 'In-memory fakes: tests run without XAMPP'),
    ('SMS', 'A fake phone in tests; checked by hand on a real phone'),
    ('PayMongo', 'A simulator that sends the same signed webhook'),
]
text(s, 0.6, 4.35, 6, 0.35, 'WHAT IS MOCKED', size=12, bold=True, color=MUTED, font=HEAD)
for i, (a, b) in enumerate(mocks):
    x = 0.6 + (i % 2) * 6.17
    y = 4.75 + (i // 2) * 1.05
    box(s, x, y, 5.96, 0.9, fill=WHITE, line=LINE)
    text(s, x + 0.3, y + 0.14, 5.4, 0.35, a, size=15, bold=True, font=HEAD)
    text(s, x + 0.3, y + 0.5, 5.4, 0.35, b, size=14, color=MUTED)

# ── 15 · UAT ─────────────────────────────────────────────────────────
s = new_slide('User acceptance testing (UAT) results', notes=(
    "[TO FILL after UAT: who tested, how many tasks they finished, the average score, the main feedback, and what was changed "
    "because of it. The results must come from real testers.]"))
kicker(s, 'Part 4 · Quality')
rows = [('Tester (role)', 'Tasks', 'Score (1–5)', 'Comment'),
        ('[Name] (owner)', 'Set prices; add a staff account; read reports', '', ''),
        ('[Name] (staff)', 'Create a drop-off; weigh; record payment; release', '', ''),
        ('[Name] (rider)', 'Open today’s trips; navigate to the pin; mark delivered', '', ''),
        ('[Name] (customer)', 'Find the order on the Track page; pin location', '', '')]
tbl = s.shapes.add_table(len(rows), 4, Inches(0.6), Inches(1.45), Inches(12.13), Inches(4.4)).table
for c, w in enumerate([2.4, 5.0, 1.6, 3.13]):
    tbl.columns[c].width = Inches(w)
for r, row in enumerate(rows):
    for c, val in enumerate(row):
        cell = tbl.cell(r, c)
        cell.fill.solid()
        cell.fill.fore_color.rgb = NAVY if r == 0 else (WHITE if r % 2 else TINT)
        cell.margin_left = cell.margin_right = Inches(0.15)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame
        tf.text = val
        f = tf.paragraphs[0].runs[0].font if val else tf.paragraphs[0].font
        f.size = Pt(15 if r == 0 else 14)
        f.bold = r == 0
        f.name = BODY
        f.color.rgb = WHITE if r == 0 else NAVY
box(s, 0.6, 6.1, 12.13, 0.75, fill=TINT)
text(s, 0.9, 6.25, 11.5, 0.5, [[('To fill after UAT: ', {'bold': True}), ('at least one tester per role, scored as they work. Results come from real testers only.', {})]], size=14, anchor=MSO_ANCHOR.MIDDLE)

# ── 16 · Conclusion & recommendations ────────────────────────────────
s = new_slide('Conclusion and recommendations', dark=True, notes=(
    "In summary, Palaba is a working three-tier system: React, Express and MySQL, with texts, online payment and location pins. "
    "We applied every Phase 1 recommendation: tracking for pickups through customer location pins, washing slots, rush laundry, "
    "tracking details, rebook, and the clothes list. We set aside the separate customer mobile app, since the tracking page works "
    "on any phone. Our next steps are Semaphore with the shop's registered sender name, moving services and the load size into "
    "Settings, and multi-tenant hosting. [TO CONFIRM: the group's own challenges and lessons.] Thank you; we are ready for your questions."))
kicker(s, 'Part 4 · Conclusion', dark=True)
bubbles(s, [(11.9, 6.1, 1.6, 15), (12.5, 0.2, 0.6, 28)])
text(s, 0.6, 1.4, 7, 0.4, 'PHASE 1 RECOMMENDATIONS, APPLIED', size=12, bold=True, color=AQUA, font=HEAD)
recs = [
    ('Tracking for pickup and delivery', 'Customer location pins; riders navigate to the pin'),
    ('Laundry slots', 'Daily washing capacity, with a week view'),
    ('Rush laundry', 'Rush fee, earlier promise, top of the queue'),
    ('Tracking number details', 'Who weighed and when payment is due'),
    ('Rebook', 'One tap copies the customer, service and address'),
    ('List of clothes', 'Optional clothes list per order'),
]
for i, (r, how) in enumerate(recs):
    y = 1.9 + i * 0.78
    s.shapes.add_picture(str(ICON / 'check.png'), Inches(0.6), Inches(y + 0.02), Inches(0.4), Inches(0.4))
    text(s, 1.2, y, 6.6, 0.75, [[(r + ': ', {'bold': True, 'color': WHITE}), (how, {'color': ICE})]], size=15)
box(s, 8.45, 1.4, 4.28, 3.05, fill=NAVY_DEEP)
text(s, 8.75, 1.65, 3.7, 0.4, 'Next steps', size=18, bold=True, color=WHITE, font=HEAD)
bullets(s, 8.75, 2.2, 3.7, 2.1, [
    'Semaphore with the shop’s registered sender name: links back in texts',
    'Services and load size in Settings',
    'Multi-tenant hosting for many shops',
], size=15, color=WHITE, space_after=12)
text(s, 0.6, 6.65, 12, 0.45, 'Thank you. Questions?', size=20, bold=True, color=WHITE, font=HEAD)

prs.core_properties.title = 'Palaba: Phase 2 Defense'
prs.core_properties.subject = 'SIA 101 Mini-Capstone, Phase 2'
OUT.parent.mkdir(parents=True, exist_ok=True)
prs.save(OUT)
print('wrote', OUT, len(prs.slides), 'slides')
