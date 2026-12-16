**PALABA**

**Phase 2 Defense: Slide Content**

SIA 101 – System Integration and Architecture 1

| | |
|---|---|
| System | Palaba: Laundry Shop Order Tracker |
| Group | [__] |
| Members | [NAME 1], [NAME 2], [NAME 3], [NAME 4] |
| Instructor | [__] |
| Date | [__] |

\newpage

## How to Use This Document

This document holds the content of the 15 Phase 2 slides. For each slide it gives the **visual** to show, the **on-slide text**, the **speaker notes** to say, and the **action item**: what the group must prepare before the defense. All figures are in `docs/sia101/diagrams/` and `docs/sia101/wireframes/`.

The speaker notes have about 1,300 words, which is about 10 minutes at a normal pace (130 words a minute), plus the live demo (about 4 minutes). [TO CONFIRM: is the limit 15 minutes for the group or per member?]

\widths 12,38,25,25

| Part | Slides | Speaker | Topic |
|---|---|---|---|
| 1 | 1–4 | [Member 1] | Problem, users, business process |
| 2 | 5–8 | [Member 2] | Architecture, database, data flow, integration |
| 3 | 9 | [Member 3] | Live demo |
| 4 | 10–15 | [Member 4] | Quality, testing, UAT, conclusion |

## Slide 1: Title

**Visual:** Palaba logo and a screenshot of the Dashboard (`wireframes/02-dashboard.png`).

**On-slide text:**

- Palaba: Laundry Shop Order Tracker
- One system for orders, pricing, riders, customer tracking, and texts
- [Group name] · SIA 101 · [Date]

**Speaker notes:** Good morning. We are [group], and this is Palaba, a laundry order tracker for small laundry shops. The name comes from the Filipino word *laba*, to wash. In Phase 1 we showed the design. Today we show the working system: a React app, an Express API, and a MySQL database, with texts, online payment, and location pins.

**Action item:** Fill in the group name, members, and date.

## Slide 2: The Problem & Business Scenario

**Visual:** Before and after: a notebook and chat messages on the left, the Palaba dashboard on the right.

**On-slide text:**

- Orders kept in notebooks and chats
- Customers call to ask if their laundry is ready
- Prices computed by hand; laundry released unpaid
- Riders can't find the customer's house

**Speaker notes:** A small laundry shop takes drop-offs at the counter and home pickups by chat. Orders are written in a notebook, so the owner can't see what is due today. Customers keep calling to ask if their laundry is ready. Prices are computed by hand, mistakes happen, and laundry sometimes leaves unpaid. Riders also lose time finding a house from a typed address. Palaba keeps one record per order, computes the price, blocks unpaid releases, texts customers only when they must act, and lets customers pin their exact location.

**Action item:** Pick or take one photo of a paper order notebook for the "before" side.

## Slide 3: Target Users & Subsystems

**Visual:** Four user icons around the five subsystems and the central database.

**On-slide text:**

\widths 25,75

| User | What they do in Palaba |
|---|---|
| Owner | Everything staff do, plus prices, slots, accounts, reports |
| Staff | Create, weigh, start, release orders; record payments |
| Rider | Pickups and deliveries on a phone; pins the customer's spot |
| Customer | No login: tracks the order, pins location, pays online |

Subsystems: Order Management · Pricing & Payment · Rider Pickup & Delivery · Customer Tracking · SMS Notification · one MySQL database.

**Speaker notes:** Palaba has four users. The owner runs the shop and sets prices, washing slots, and accounts. Staff handle the counter. Riders use their phones for pickups and deliveries. Customers never log in: they scan the QR code on the claim slip or type their order number and mobile number. Five subsystems share one database through one API: order management, pricing and payment, rider trips, customer tracking, and SMS notifications.

**Action item:** None; the table is final.

## Slide 4: Business Process Management (BPM)

**Visual:** The four order combinations as a 2 × 2 grid, with the home pickup flow (`diagrams/flow-pickup.png`).

**On-slide text:**

\widths 20,20,30,30

| To the shop | Back to the customer | Fees | When they pay |
|---|---|---|---|
| Drop-off | Claim at shop | none | Now, or at pickup |
| Drop-off | Delivery | delivery fee | Now, or to the rider |
| Home pickup | Claim at shop | pickup fee | After weighing |
| Home pickup | Delivery | both fees | After weighing, or to the rider |

Statuses: Pickup scheduled → Received → In progress → Ready → Out for delivery → Claimed or Delivered (or Cancelled before washing).

**Speaker notes:** Every order is one of four combinations: how the laundry reaches the shop and how it goes back. The combination decides the fees and when the customer can pay. Staff always weigh at the shop, so a home pickup is priced only after weighing, and the customer is texted the amount. Two rules hold for all four: full payment only, and laundry is never handed over unpaid. A rider who collects cash marks it, and staff record the payment when the cash is handed in.

**Action item:** Draw the 2 × 2 grid on the slide; use `flow-pickup.png` beside it.

## Slide 5: System Architecture Diagram

**Visual:** `diagrams/architecture-phase2.png` (16:9, full slide).

**On-slide text:**

- Three tiers: React app → Express REST API → MySQL
- Every request: login and role check → business rules → one transaction
- Outside services: SMS (Semaphore / Android phone), PayMongo, maps

**Speaker notes:** Palaba has three tiers. Owners, staff, riders, and customers use one React web app on a laptop or phone. Every call goes to one Express REST API. The API checks the login and the role, applies the business rules, and saves the change to MySQL as one transaction: all of it or nothing. Outside services are behind the API: texts go out through Semaphore in production or an Android phone for the demo, online payment goes through PayMongo, and maps come from OpenStreetMap. For the demo, a secure Cloudflare tunnel gives the laptop a public HTTPS address; in production each shop gets its own cloud hosting.

**Action item:** None; redraw with `node scripts/build-architecture.mjs` if anything changes.

## Slide 6: Database Design & ERD

**Visual:** `diagrams/erd-slide.png` (key columns; the full ERD is `diagrams/erd.png`).

**On-slide text:**

- MySQL, 14 tables, `orders` at the center
- People: users, sessions, customers (with location pin)
- Order details: payments, status history, clothes, bulky items, texts
- Shop configuration: settings, service prices, bulky items

**Speaker notes:** The database has 14 tables. Orders sit in the center. Each order belongs to one customer and may have a rider. Around it are its payments, its status history, its clothes list, its bulky items like comforters, and every text sent about it, with its delivery status. Prices are copied into each order when it is made, so changing a price never changes an old order. A payment removed by mistake stays on record. The customer table holds the location pin, so every later order goes straight to the right house.

**Action item:** None; redraw with `node scripts/build-erd.mjs` after a schema change.

### Normalization (two slides right after the ERD)

**UNF → 1NF:** the paper order slip holds everything, with four repeating groups (clothes, bulky items, payments, status changes). 1NF gives each repeating group its own table, keyed by `order_id` plus what makes the row unique: ORDER, ORDER_ITEM, ORDER_BULKY, PAYMENT, STATUS_HISTORY.

**2NF:** in ORDER_BULKY (`order_id`, `bulky_item`) the label depends on the item alone, so the item list moves to `bulky_items`; child tables get their own `id`.

**3NF:** on an order, the customer's details depend on `customer_id` (to `customers`), the rider's on `rider_id` (to `users`), the service price on `service` (to `service_prices`), the shop fees to `settings`, and the staff name on a payment to `users`.

**Result:** the 14 tables in the ERD, all in 3NF. Kept on purpose: the price and label on the day of the order (`orders.rate_*`, `order_bulky_items.label/price`) are facts about that order, so later price changes never change an old bill.

**Speaker notes:** We normalized the data starting from the paper order slip. First normal form removes the repeating groups; second normal form moves the bulky item list out, because its label depends on only part of the key; third normal form moves the customer, rider, service price and shop fees to their own tables, so the order keeps only their ids. That gives our 14 tables. The price copied into each order is kept on purpose: it records what the customer was charged that day.

## Slide 7: Data Flow & Process Flow

**Visual:** `diagrams/dfd-level1-clear.png` (Level 1 DFD), with `diagrams/flow-notification.png` as a second visual.

**On-slide text:**

- 4 external users + the SMS provider, 6 processes, 6 data stores
- A status change → SMS Notification decides if the customer must act
- Each text is followed until it is delivered or fails

**Speaker notes:** This is the Level 1 data flow diagram. Staff send a new order to Manage Orders, which saves the customer and the order and asks Pricing for the total. When a status changes, Send Notifications decides whether the customer must act. If so, it sends the text to the SMS provider and follows it every 10 seconds until it is delivered. A failed text appears in Needs attention, where staff can call the customer or send it again. The customer can check the same status any time through Track Order.

**Action item:** Decide whether the notification flow gets its own slide or stays as the second visual.

## Slide 8: Integration Patterns & API Endpoints

**Visual:** Two tables: patterns and sample endpoints.

**On-slide text:**

\widths 25,75

| Pattern | Where |
|---|---|
| Request-Response | App ↔ REST API (POST /api/orders) |
| Hub-and-Spoke | One API in front of the database, SMS, PayMongo |
| Event-driven texts | A status change triggers the SMS module |
| Polling | The server asks the SMS provider for each text's status |
| Webhook | PayMongo calls the API when a customer pays online (signed) |

Sample endpoints: POST /api/auth/login · POST /api/orders · POST /api/orders/{id}/status · POST /api/orders/{id}/payment · POST /api/track/find · GET /api/track/{code}

**Speaker notes:** We use five integration patterns. Request-response: the app asks and gets an answer right away. Hub-and-spoke: one API handles every request, so the rules live in one place. Event-driven texts: a status change triggers the SMS module, which applies one rule. Polling: the server asks the SMS provider about each text until it is delivered. Webhook: PayMongo calls our API when a customer pays, and the API checks the signature before recording the payment. The API has about 50 endpoints; these six cover a whole order.

**Action item:** None.

## Slide 9: LIVE DEMO

**Visual:** The app, live, through the `npm run demo` HTTPS link; a phone as the customer.

**On-slide text:**

- Book a home pickup → customer gets a text
- Customer tracks the order and pins their location
- Weigh → amount text → pay online
- Mark ready / send out → text; record payment → receipt

**Speaker notes (demo script, about 4 minutes):**

1. Log in as staff. Create a home pickup for a volunteer's phone number. Their phone gets the "Pickup set" text.
2. On the phone, open the Track page, enter the order number and mobile number, and pin the location.
3. Log in as the rider on a second phone: Navigate goes straight to the pin. Mark it picked up.
4. Back on the laptop, weigh the order. The customer gets the amount. Pay online with the payment simulator.
5. Mark it ready, or send it out for delivery: another text. Show the order's texts marked Delivered.
6. Show a rule: try to release an unpaid order and see it refused.

**Action item:** Rehearse twice. Before presenting: XAMPP MySQL on, `npm run demo`, SMS phone charging with the app open, `npm run sms:test` to your own number. Backup if the internet fails: `npm run lan`.

## Slide 10: Scalability & Performance

**Visual:** One shop = one server + one database; many shops = one copy each (single-tenant).

**On-slide text:**

- Single-tenant: each shop gets its own server and database
- Data kept in memory for fast reads; only changed records are written
- Washing slots (default 30 a day) stop overbooking
- Next step: multi-tenant hosting for many shops

**Speaker notes:** Palaba is built for one shop per server. The server keeps the shop's data in memory, so pages load fast, and each change writes only the records that changed, in one transaction. Changes are handled one at a time, so two staff never overwrite each other. Washing slots limit how many loads the shop accepts a day, and each comforter takes its own slot. To serve many shops, each shop gets its own copy in the cloud; a shared, multi-tenant version is the next step. The API layer is already separate, so that change stays in the server.

**Action item:** [TO CONFIRM] Optional: time the Dashboard load on the demo laptop and add the number.

## Slide 11: Security & Governance

**Visual:** A lock icon over the three tiers: what the server checks on every request.

**On-slide text:**

- Passwords stored as bcrypt hashes; 10 wrong tries → 15-minute block
- Login tokens valid 7 days; every route checks the role
- No public sign-up: the owner creates and resets accounts
- Tracking page shows no phone numbers, staff names, or pin coordinates
- Every status change records who and when (audit trail)

**Speaker notes:** The server checks every request, not just the screens. Passwords are hashed with bcrypt, and ten wrong tries block that username for 15 minutes. Each login gets a token that lasts seven days, and every route checks the role: a rider can open only their own trips. Only the owner creates accounts and sets passwords. The public tracking page hides phone numbers, staff names, and the customer's coordinates, and finding an order needs both the order number and the mobile number. Every status change is logged with who did it and when.

**Action item:** None.

## Slide 12: Error Handling & Monitoring

**Visual:** The Needs attention panel (bell) and an order's texts with "Delivered" and "Not sent" labels.

**On-slide text:**

- A failed rule or a database error undoes the whole change
- Users see plain messages; server details stay in the log
- Request log: method, path, status, time
- Needs attention: overdue, failed trips, unclaimed, cash with rider, texts not sent
- Online payment problems are flagged, never recorded

**Speaker notes:** If a business rule fails or MySQL fails in the middle of a change, the server undoes the whole change, so data is never half-saved, and the user sees a clear message without internal details. The server logs every request with its status and time. For daily monitoring, the Needs attention bell lists what staff must act on: overdue orders, failed pickups, unclaimed laundry, cash still with a rider, and texts that failed or got stuck on the SMS phone. An online payment with the wrong amount, or a double payment, is flagged instead of recorded.

**Action item:** Take a screenshot of the Needs attention panel with at least one item.

## Slide 13: System Testing & Mocking

**Visual:** Test results screen (`npm test`: 211 passed) and the three-layer table.

**On-slide text:**

\widths 25,15,60

| Layer | Tests | What is mocked |
|---|---|---|
| Business rules | 190 | A sample shop in memory |
| API | 13 | Database and sessions: fakes in memory |
| Database mapping | 8 | Nothing: pure functions |

Mocks for outside services: a fake SMS phone in tests, the PayMongo payment simulator in the demo.

**Speaker notes:** All 211 automated tests pass, in three layers. The business rule tests check pricing, statuses, payments, slots, rider trips, texts, location pins, and password reset against a sample shop in memory. The API tests check logins, roles, limits, and that a failed change saves nothing, using an in-memory database. The mapping tests check that every field survives MySQL unchanged. Outside services are mocked: a fake SMS phone in the tests, and a payment simulator that sends the same signed webhook as PayMongo. We also tested on real phones and found that networks drop texts with links from a regular SIM, so demo texts carry no link.

**Action item:** Run `npm test` before the defense and take a screenshot of the result.

## Slide 14: User Acceptance Testing (UAT) Results

**Visual:** Results table and one quote from each tester.

**On-slide text:** [TO FILL after UAT; results must come from real testers]

\widths 22,28,15,35

| Tester (role) | Tasks | Score (1–5) | Comment |
|---|---|---|---|
| [Name] (owner) | Set prices; add a staff account; read reports | [ ] | [ ] |
| [Name] (staff) | Create a drop-off; weigh; record payment; release | [ ] | [ ] |
| [Name] (rider) | Open today's trips; navigate to the pin; mark delivered | [ ] | [ ] |
| [Name] (customer) | Find the order on the Track page; pin location | [ ] | [ ] |

**Speaker notes:** [TO FILL: who tested, how many tasks they finished, the average score, and the main feedback, with what was changed because of it.]

**Action item:** Run UAT with at least one person per role, using the tasks above. Record scores and comments as they happen. Do not fill this slide with made-up results.

## Slide 15: Conclusion & Recommendations

**Visual:** Checklist of the Phase 1 recommendations, each marked done.

**On-slide text:**

\widths 45,55

| Phase 1 recommendation | In Palaba now |
|---|---|
| Tracking for pickup and delivery | Customer location pins; riders navigate to the pin |
| Laundry slots | Daily washing capacity, set by the owner |
| Rush laundry | Rush fee, earlier promise, top of the queue |
| Tracking number details | Who weighed, when payment is due, on the tracking page |
| Rebook | One tap copies the customer, service, and address |
| List of clothes | Optional clothes list per order |

Next: Semaphore with the shop's sender name · services and load size in Settings · multi-tenant hosting.

**Speaker notes:** In summary, Palaba is a working three-tier system: React, Express, and MySQL, with texts, online payment, and location pins. We applied every Phase 1 recommendation: tracking for pickups through customer location pins, washing slots, rush laundry, tracking details, rebook, and the clothes list. We set aside the separate customer mobile app, since the tracking page works on any phone. Our next steps are Semaphore with the shop's registered sender name, moving services and the load size into Settings, and multi-tenant hosting. [TO CONFIRM: the group's own challenges and lessons.] Thank you; we are ready for your questions.

**Action item:** Add the group's own lessons in one sentence.
