**PALABA**

**Laundry Shop Order Tracker**

Mini-Capstone Final Project (Parts 1 & 2) – SIA 101 System Integration and Architecture 1

| | |
|---|---|
| System | Palaba: Laundry Shop Order Tracker |
| Group | [__] |
| Members | [NAME 1] (Leader), [NAME 2], [NAME 3], [NAME 4] |
| Submitted to | [Instructor Name] |
| Date | [__] |

\newpage

## Table of Contents

- Executive Summary
- Chapter 1: Business Scenario & System Concept
- Chapter 2: Integration Solution Design
- Chapter 3: Actual System Implementation
- Chapter 4: Scalability, Performance & Security
- Chapter 5: System Testing & Validation
- Chapter 6: Case Study Analysis & Conclusion
- References
- Appendix A: User Acceptance Testing (UAT) Survey Questionnaire
- Appendix B: Source Code & Setup Guide
- Appendix C: Normalization Completeness Check

\newpage

## Executive Summary

Palaba is a working web-based prototype for small laundry shops in the Philippines. It integrates five subsystems: Order Management, Pricing & Payment, Rider Pickup & Delivery, Customer Tracking, and SMS Notification, all sharing one MySQL database of 14 tables, normalized to the third normal form (3NF), through one REST API. Part 1 of the project designed the system; Part 2 built it as a React web application, an Express (Node.js) API, and a MySQL database.

The prototype secures every request with JSON Web Tokens (JWT) for authentication and role-based access control (RBAC) for owners, staff, and riders. Passwords are hashed with bcrypt, and personal data is masked in the server logs. Each change is saved as one database transaction, so a failed rule or a database error leaves no half-saved data. Customer texts are sent through an SMS provider (an Android phone gateway for the demonstration, Semaphore for production), and each text is followed until it is delivered. Online payment is integrated with PayMongo through a signed webhook, with a simulator for the demonstration.

The system was tested with 235 automated tests in 31 test files, including mocked external services (SMS provider, PayMongo, database). A User Acceptance Testing (UAT) survey was prepared for at least 15 respondents; its results are reported in Chapter 5. [TO FILL: one sentence with the UAT average scores once collected.]

\newpage

## Chapter 1: Business Scenario & System Concept

### 1.1 Introduction & Problem Definition

Many small laundry shops in the Philippines still record orders in a notebook and arrange home pickups by chat. The owner cannot see at a glance which orders are due, how much washing capacity is left, or which orders are unpaid. Customers call or return to the shop to ask whether their laundry is ready. Prices are computed by hand, which causes mistakes, and laundry is sometimes released before it is paid. Riders lose time finding a customer's house from a typed address.

### 1.2 Target Users and Purpose

**Purpose:** to integrate order management, pricing and payment, rider trips, customer tracking, and SMS notifications into one web-based system that tracks every order from booking until it is claimed or delivered.

Table 1. Target users of Palaba.

\widths 22,78

| User | How they use the system |
|---|---|
| Owner | Does every staff task, sets prices, fees, washing capacity and accounts, and reads reports. |
| Staff | Creates orders, weighs laundry, moves orders through their statuses, records payments, and releases laundry. |
| Rider | Uses a phone for pickups and deliveries, drops picked-up laundry at the shop, and pins a customer's location. |
| Customer | Has no account: tracks the order with the QR code on the claim slip or with the order number and mobile number, pins their location, and pays online. |

Table 1 shows that only the shop's own people log in; customers reach their order through a public page that shows no personal data.

### 1.3 Subsystems to Integrate

Table 2. Subsystems of Palaba.

\widths 26,74

| Subsystem | Function |
|---|---|
| Order Management | Creates drop-off and home pickup orders and moves them through their statuses (central source of truth). |
| Pricing & Payment | Computes the price from the weight, service, bulky items, and rates; records full payment (cash, e-wallet reference, or online through PayMongo). |
| Rider Pickup & Delivery | Lists each rider's trips, records pickups, drop-offs at the shop, deliveries, and cash collected at the door. |
| Customer Tracking | Gives the customer a public view of the order and lets them pin their location. |
| SMS Notification | Texts the customer only when they must act, and follows each text until it is delivered. |

All five subsystems read and write one MySQL database through one Express API (Chapter 2).

### 1.4 Business Process Management (BPM)

Table 3 compares the shop's workflow before and after integration, for a home pickup that is delivered back home.

Table 3. Workflow before and after integration (home pickup with delivery).

\widths 14,43,43

| Step | Before integration (manual) | After integration (Palaba) |
|---|---|---|
| Booking | The customer messages the shop; staff write the pickup in a notebook. | Staff book the pickup; the system checks the day's washing capacity (a full day can still take a few orders in its temporary slot) and texts the customer. |
| Pickup | The rider asks for directions by phone. | The rider opens the trip and navigates to the customer's pinned location. |
| At the shop | Bags are left at the counter with a paper note. | The rider marks the laundry dropped off; it appears in the staff's "To weigh" list. |
| Pricing | Staff weigh and compute the price by hand. | Staff enter the weight; the system computes the price and texts the amount due. |
| Payment | Cash is collected and written down, or forgotten. | Payment is recorded once, in full; online payments are recorded by PayMongo's webhook. |
| Follow-up | The customer calls to ask if the laundry is ready. | The customer checks the tracking page; the system texts when it is ready (claim at the shop any time) or on the way. |
| Delivery | The rider may hand over unpaid laundry. | The system refuses to mark an unpaid order delivered unless the rider confirms the cash. |

After integration, the customer no longer needs to call the shop, and the shop no longer keeps separate notebooks for orders, payments, and trips.

\newpage

## Chapter 2: Integration Solution Design

### 2.1 System Architecture Diagram

![Palaba system architecture](diagrams/architecture-phase2.png)

Figure 1. Palaba system architecture.

Figure 1 shows a Hub-and-Spoke, three-tier architecture. Owners, staff, riders, and customers use one React web application on a laptop or phone (presentation tier). Every request goes to one Express REST API, the hub (application tier), which checks the login and role, applies the business rules, and saves the change to MySQL as one transaction (data tier). The outside services, the SMS provider, PayMongo, and maps, are reached only through the API. For the demonstration, a Cloudflare tunnel gives the laptop a public HTTPS address; in production, each shop is hosted in the cloud.

### 2.2 Integration Patterns Used

Table 4. Integration patterns.

\widths 20,40,40

| Pattern | Where used | Why |
|---|---|---|
| Request-Response | Web app ↔ REST API, e.g. creating an order (POST /api/orders). | Staff need an answer or an error message at once. |
| Hub-and-Spoke | One Express API in front of the database, the SMS provider, and PayMongo. | The business rules live in one place, and no client touches the database or an outside service directly. |
| Event-driven messaging | A status change triggers the SMS Notification subsystem, which decides from one rule whether a text is needed. | Texts go out only when the customer must act, and the rule lives in one module. |
| Polling | The server asks the SMS provider every 10 seconds for the status of each text still on its way. | Staff see "Delivered" or "Not sent" without asking, and a failed text appears in Needs attention. |
| Webhook (callback) | PayMongo calls the API when a customer pays online; the HMAC-SHA256 signature is checked first. | A payment is recorded only when PayMongo confirms it. |

### 2.3 Data Flow Diagram (Level 1)

\landscape

![Level 1 data flow diagram](diagrams/dfd-level1-clear.png){w=8.3}

Figure 2. Level 1 data flow diagram of Palaba.

\portrait

Figure 2 shows four external users and the SMS provider, six processes, and six data stores. Staff send a new order to Manage Orders (1.0), which saves the customer and the order and asks Compute Price & Record Payment (2.0) for the total. When a status changes, Send Notifications (5.0) decides whether the customer must act, sends the message to the SMS provider, and records the text and its delivery status in D6. The customer reads the same status through Track Order (4.0) and saves a location pin there.

### 2.4 Data Flow Table

Table 5. Data flows.

\small

\widths 5,15,15,25,22,18

| # | Source | Destination | Data Type | Integration Method | Frequency |
|---|---|---|---|---|---|
| 1 | Owner, Staff, Rider | API (6.0) | Login: username or mobile number, password | REST: POST /api/auth/login, returns a JWT | Each sign-in |
| 2 | Staff | API (1.0) | New order: customer, service, kg, bulky items, payment option | REST: POST /api/orders | Each order |
| 3 | Rider | API (3.0) | Pickup result, drop-off at the shop, cash collected, location pin | REST: /api/rider/… | Each trip |
| 4 | Manage Orders (1.0) | Price & Payment (2.0) | Weight, service, bulky items, rates; returns the price | Function call inside the API | Each order or weighing |
| 5 | Staff | API (2.0) | Payment method and reference; full amount only | REST: POST /api/orders/{id}/payment | Once per order |
| 6 | Manage Orders, Rider | SMS Notification (5.0) | Status change: order id, from, to | Event inside the API | Each status change |
| 7 | SMS Notification | SMS provider | Message: number, text | HTTPS POST | Each text |
| 8 | SMS provider | SMS Notification | Text status: queued, sent, delivered, failed | HTTPS, every 10 s until final | Each text on its way |
| 9 | Customer | API (4.0) | Order number + mobile number, or tracking code | REST: POST /api/track/find, GET /api/track/{code} | On demand |
| 10 | PayMongo | API (2.0) | Payment paid event (signed) | Webhook: POST /api/payments/webhook | Each online payment |
| 11 | Owner | API (6.0) | Prices, fees, bulky items, shop details | REST: PATCH /api/settings | Occasionally |
| 12 | API (all processes) | MySQL (D1–D6) | Orders, customers, payments, users, settings, texts | SQL, one transaction per request | Every change |


Table 5 lists the main flows. Most are REST calls to the API; two are exchanges with outside services (the SMS provider and PayMongo).

### 2.5 Process Flow Diagrams

![Drop-off order flow](diagrams/flow-dropoff.png){w=5.75}

Figure 3. Drop-off order flow.

Figure 3 shows a drop-off order. Staff weigh the laundry at the counter, so the order starts as Received with a known price. The decision diamonds show the two rules: an order can be cancelled only before washing starts, and it is released or delivered only when fully paid.

![Home pickup and delivery flow](diagrams/flow-pickup.png){w=5.75}

Figure 4. Home pickup and delivery flow.

Figure 4 shows a home pickup. The rider only picks up the laundry and never weighs it; staff weigh it at the shop and the customer is texted the amount. A delivered order must be paid, or the rider confirms collecting the full amount in cash, which staff record when it is handed in.

![Notification flow](diagrams/flow-notification.png){w=5.75}

Figure 5. Notification flow.

Figure 5 shows how a status change becomes a text. A text is sent only if the customer must act, and it is followed until it is delivered. A failed text, or one still waiting after two minutes, appears in Needs attention, where staff can call the customer or send it again.

### 2.6 Database Design

\landscape

![Entity relationship diagram](diagrams/erd.png){w=7.3}

Figure 6. Entity relationship diagram of the Palaba database.

\portrait

Figure 6 shows the 14 tables in crow's foot notation. The orders table is at the center: each order belongs to one customer and may have one rider, and it has its payments, status history, clothes list, bulky items, texts, trip issues, and rider calls. The settings, service_prices, and bulky_items tables hold the shop's configuration; their prices are copied into each order, so a price change never changes an old order. Every table also has an extra JSON column, not repeated in the data dictionary, for fields added later.

### 2.7 Database Normalization

The 14 tables were obtained by normalizing the shop's data from the unnormalized form (UNF) to the third normal form (3NF) (Codd, 1970). The source data is the two records a laundry shop keeps on paper: the order slip of each order and the shop book (shop details, price lists, and the people who work there). Together they hold 131 data items; Appendix C shows where each one is stored after normalization.

**Unnormalized form (UNF).** Each record holds everything written on it, including groups that repeat (shown in braces):

```
ORDER_SLIP ( order_id, tracking_code, type, return_method,
  service, status, kg, bags, rush, payment_option, wash_date,
  overflow_slots, promised_at, pickup_date, pickup_address,
  delivery_address, notes, cancel_reason, status times,
  weighed_by, weighed_by_id, weighed_by_name,
  customer_id, customer_name, customer_mobile,
  customer_address, customer pin,
  rider_id, rider_name, rider_mobile,
  service_price, pickup_fee, delivery_fee, rush_fee,
  rider cash, online checkout,
  { item_name, qty },
  { bulky_item_id, bulky_label, qty, price },
  { method, reference, amount, paid_at, recorded_by,
    recorded_by_name, refunded, removed, handed_in_by },
  { status, changed_at, changed_by, is_undo, undid },
  { text_kind, sent_to, sent_at, state, not_sent_reason },
  { trip, reason, next_step, note, reported_at, by },
  { call_at, call_by } )

SHOP_BOOK ( shop_name, shop_phone, shop_address, ebank_info,
  pickup_fee, delivery_fee, rush_fee, daily_sessions,
  temp_slots, unclaimed_after_days,
  { service_id, price },
  { bulky_id, label, price, sort_order },
  { user_id, role, name, mobile, username, password_hash,
    active, pending, reset_code, reset_expires_at,
    reset_tries, created_at,
    { session_id, app, created_at, expires_at } } )
```

The repeating groups give a record no fixed size, and the customer's and rider's details are written again on every order.

**First normal form (1NF).** Each repeating group was moved to its own table, keyed by the record's key plus the column that makes each row unique, so every cell holds one value.

Table 6. Tables in the first normal form.

\small

\widths 24,30,46

| Table | Primary key | Main columns |
|---|---|---|
| ORDER | order_id | every single-valued item of the slip, still with customer_*, rider_*, and current prices |
| ORDER_ITEM | order_id, item_name | qty |
| ORDER_BULKY | order_id, bulky_item_id | bulky_label, qty, price |
| PAYMENT | order_id, paid_at | method, reference, amount, recorded_by, recorded_by_name, … |
| STATUS_HISTORY | order_id, changed_at | status, changed_by, is_undo, undid |
| ORDER_TEXT | order_id, text_kind, sent_at | sent_to, state, not_sent_reason |
| TRIP_ISSUE | order_id, reported_at | trip, reason, next_step, note, by |
| RIDER_CALL | order_id, call_at | call_by |
| SETTINGS | id (one shop) | shop details, fees, daily_sessions, temp_slots, unclaimed_after_days |
| SERVICE_PRICE | service_id | price |
| BULKY_ITEM | bulky_id | label, price, sort_order |
| ACCOUNT | user_id | role, name, mobile, username, password_hash, … |
| LOGIN | user_id, session_id | app, created_at, expires_at |

**Second normal form (2NF).** Every non-key column must depend on the whole key. Two partial dependencies were found and removed:

Table 7. Partial dependencies removed in the second normal form.

\small

\widths 22,42,36

| Table | Partial dependency | Fix |
|---|---|---|
| ORDER_BULKY | The item's current name and price depend on bulky_item_id alone. | They stay only in BULKY_ITEM; ORDER_BULKY keeps the label and price as charged on that order. |
| LOGIN | app, created_at, and expires_at depend on session_id alone. | The key becomes session_id; user_id stays as a foreign key. |

Each child table of ORDER was also given its own row id (AUTO_INCREMENT) as its primary key, with order_id as a foreign key, so two rows recorded in the same instant never clash.

**Third normal form (3NF).** No non-key column may depend on another non-key column. The transitive dependencies were moved out:

Table 8. Transitive dependencies removed in the third normal form.

\small

\widths 24,44,32

| Column on the order | Decides | Moved to |
|---|---|---|
| customer_id | name, mobile, address, landmark, notes, location pin | customers |
| rider_id, weighed_by_id | the person's name and mobile | users |
| service | the current price per session | service_prices |
| (shop facts) | the current pickup, delivery, and rush fees | settings |
| payment.recorded_by | the staff name | users |

After 3NF every column depends on the key of its own table, the whole key, and nothing else. The result is the 14 tables of Figure 6. Two kinds of values look like copies but are kept on purpose: the prices and fees on the day of the order (orders.rate_*, order_bulky_items.label and price), which describe that order and keep old bills unchanged when prices change, and the pickup and delivery addresses of an order, which may differ from the customer's home. Totals, balances, paid or unpaid status, and slot counts are calculated when needed and never stored.

### 2.8 Data Dictionary

Table 9. Data dictionary: users.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| id | VARCHAR(40) | PK | Unique account id. |
| role | ENUM(owner, staff, rider) | | What the account may do. |
| name | VARCHAR(120) | | Full name. |
| mobile | VARCHAR(20) | UQ | Mobile number; also a login. |
| username | VARCHAR(60) | UQ | Login name. |
| password_hash | VARCHAR(100) | | bcrypt hash; never the password. |
| active | TINYINT(1) | | 0 when the owner turned the account off. |
| pending | TINYINT(1) | | Reserved for accounts awaiting approval. |
| reset_code | VARCHAR(100) | | bcrypt hash of the owner's password reset code. |
| reset_expires_at | DATETIME(3) | | When the reset code expires (10 minutes). |
| reset_tries | INT | | Wrong code tries (at most 5). |
| created_at | DATETIME(3) | | When the account was made (UTC). |

Table 10. Data dictionary: sessions.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| token | CHAR(64) | PK | Session id (sid) inside the login JWT. |
| user_id | VARCHAR(40) | FK | Links to users.id. |
| app | ENUM(staff, rider) | | Which app the login is for. |
| created_at | DATETIME(3) | | Login time. |
| expires_at | DATETIME(3) | | Expiry (7 days); a logout deletes the row. |

Table 11. Data dictionary: customers.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| id | VARCHAR(40) | PK | Unique customer id. |
| name | VARCHAR(120) | | Customer's name. |
| mobile | VARCHAR(20) | | Mobile number for texts and order lookup. |
| address | VARCHAR(255) | | Home address. |
| landmark | VARCHAR(255) | | Nearby landmark. |
| notes | TEXT | | Staff notes. |
| created_at | DATETIME(3) | | First order date. |
| pin_lat, pin_lng | DOUBLE | | Location pin (latitude, longitude). |
| pin_accuracy | INT | | GPS accuracy in metres. |
| pinned_at | DATETIME(3) | | When the pin was set. |
| pinned_by | VARCHAR(20) | | customer, rider, or staff. |
| updatedAt, updatedBy (in extra) | JSON | | Last change to the details, and who made it. |

Table 12. Data dictionary: orders.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| id | VARCHAR(20) | PK | Order number, e.g. LT-1047. |
| tracking_code | VARCHAR(12) | UQ | Code in the public tracking link and QR. |
| customer_id | VARCHAR(40) | FK | Links to customers.id. |
| type | ENUM(drop_off, home_pickup) | | How the laundry reaches the shop. |
| return_method | ENUM(shop_pickup, home_delivery) | | How it goes back: claim at shop or home delivery. |
| service | VARCHAR(40) | | wash_dry or wash_dry_fold. |
| status | ENUM (9 values) | | pickup_scheduled, picked_up, received, in_progress, ready, out_for_delivery, claimed, delivered, cancelled. |
| kg | DECIMAL(8,3) | | Weight of clothes (set by staff). |
| bags | INT | | Number of bags. |
| rush | TINYINT(1) | | 1 for rush laundry (adds the rush fee). |
| payment_option | VARCHAR(30) | | When the customer pays. |
| rate_session_price | DECIMAL(10,2) | | Price per 7 kg session, copied from settings. |
| rate_pickup_fee, rate_delivery_fee, rate_rush_fee | DECIMAL(10,2) | | Fees copied from settings. |
| wash_date | DATE | | Planned washing day (drop-off). |
| overflow_slots | TINYINT | | Slots of this order in the wash day's temporary slot; the same number is held on the next day. |
| promised_at | DATETIME(3) | | Delivery day (home delivery only; an order claimed at the shop has none: any time once ready). |
| rider_id | VARCHAR(40) | FK* | Assigned rider (users.id), checked by the app. |
| weighed_by, weighed_by_id, weighed_at | VARCHAR / DATETIME(3) | | Who weighed the laundry and when. |
| pickup_date, pickup_address, pickup_landmark | DATE / VARCHAR(255) | | Home pickup details. |
| delivery_address, delivery_landmark | VARCHAR(255) | | Delivery details. |
| notes | TEXT | | Order notes. |
| cancel_reason, cancel_note | VARCHAR(255) | | Why it was cancelled. |
| created_at, picked_up_at, started_at, ready_at, closed_at | DATETIME(3) | | Status times (UTC). |
| rider_cash_amount, rider_cash_at, rider_cash_by, rider_cash_handed_in_at | DECIMAL / DATETIME / VARCHAR | | Cash the rider collected at the door, until staff record it. |
| onlineCheckout, onlinePaymentIssue (in extra) | JSON | | The PayMongo checkout of the order, and an online payment staff must check. |

Table 13. Data dictionary: payments.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| id | INT | PK | Auto-increment id. |
| order_id | VARCHAR(20) | FK | Links to orders.id. |
| method | VARCHAR(20) | | cash, gcash, maya, bank, or online. |
| reference | VARCHAR(60) | | E-wallet or PayMongo reference. |
| amount | DECIMAL(10,2) | | Full amount paid. |
| paid_at | DATETIME(3) | | Payment time. |
| recorded_by | VARCHAR(40) | | Staff who recorded it. |
| refunded_at, refunded_by | DATETIME(3) / VARCHAR(40) | | Refund, when an order is cancelled after payment. |
| removed_at, removed_by | DATETIME(3) / VARCHAR(40) | | A payment removed by mistake stays on record. |
| handed_in_by | VARCHAR(40) | | Rider who handed in the cash. |

Table 14. Data dictionary: order_status_history.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| id | INT | PK | Auto-increment id. |
| order_id | VARCHAR(20) | FK | Links to orders.id. |
| status | VARCHAR(30) | | The new status. |
| at | DATETIME(3) | | When it changed. |
| by_user | VARCHAR(40) | | Who changed it (audit trail). |
| is_undo | TINYINT(1) | | 1 when the change undid the previous one. |
| undid | VARCHAR(30) | | The status that was undone. |

Table 15. Data dictionary: order_items, order_bulky_items, order_texts.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| order_items.id / order_id | INT / VARCHAR(20) | PK / FK | One clothes line of an order. |
| order_items.name, qty | VARCHAR(120) / INT | | Item and quantity (never changes the price). |
| order_bulky_items.id / order_id | INT / VARCHAR(20) | PK / FK | One bulky item line of an order. |
| order_bulky_items.item_id, label, qty, price | VARCHAR / INT / DECIMAL(10,2) | | Item, count, and price per piece copied from bulky_items. |
| order_texts.id / order_id | INT / VARCHAR(20) | PK / FK | One text sent about an order. |
| order_texts.kind, sent_to, at | VARCHAR / DATETIME(3) | | Which text, to which number, when. |
| order_texts gatewayId, state, notSent (in extra) | JSON | | Provider message number, delivery state, and why it was not sent. |

Table 16. Data dictionary: trip_issues and rider_calls.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| trip_issues.id / order_id | INT / VARCHAR(20) | PK / FK | A pickup or delivery the rider could not finish. |
| trip_issues.trip, reason, next_step, note | ENUM / VARCHAR | | Which trip, why, and what happens next. |
| trip_issues.at, by_user | DATETIME(3) / VARCHAR(40) | | When and which rider. |
| rider_calls.id / order_id | INT / VARCHAR(20) | PK / FK | One call from the rider to the customer. |
| rider_calls.at, by_user | DATETIME(3) / VARCHAR(40) | | When and which rider. |

Table 17. Data dictionary: settings, service_prices, bulky_items.

\small

\widths 24,18,10,48

| Field | Data type | Key | Description |
|---|---|---|---|
| settings.id | TINYINT | PK | Always 1 (one row). |
| settings.shop_name, shop_phone, shop_address, ebank_info | VARCHAR | | Shop details shown to customers. |
| settings.pickup_fee, delivery_fee, rush_fee | DECIMAL(10,2) | | Flat fees. |
| settings.daily_sessions | INT | | Washing capacity per day (7 kg sessions). |
| settings.temp_slots | INT | | Temporary slot limit per day: extra load a full day can take, held on the next day (0 = none). |
| settings.unclaimed_after_days | INT | | Days before a ready order counts as unclaimed. |
| service_prices.service_id / price | VARCHAR(40) / DECIMAL(10,2) | PK | Price per 7 kg session for each service. |
| bulky_items.id / label / price / sort_order | VARCHAR / DECIMAL / INT | PK | Items priced per piece (comforter, blanket…). |


Key: PK primary key, FK foreign key enforced by MySQL, FK* link checked by the application, UQ unique.

\newpage

## Chapter 3: Actual System Implementation

### 3.1 Technology Stack Used

- **Frontend:** React 18 with Vite and Tailwind CSS; Leaflet and OpenStreetMap for location pins.
- **Backend:** Node.js with Express 5; bcryptjs for password hashing; JWT (HS256) built on node:crypto.
- **Database:** MySQL (MariaDB 10.4 in XAMPP) through mysql2.
- **Outside services:** SMS through an Android phone gateway (demonstration) or Semaphore (production); PayMongo for online payment; Google Maps directions.
- **Testing:** Vitest (235 automated tests in 31 files).
- **Deployment for the demonstration:** a Cloudflare quick tunnel gives a public HTTPS address.

### 3.2 Sample API Endpoints

The API has about 50 endpoints. Table 18 shows the ones that cover a whole order.

Table 18. Sample API endpoints.

\small

\widths 10,36,54

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/auth/login | Log in with a username or mobile number; returns a JWT. |
| POST | /api/orders | Create a drop-off or home pickup order. |
| POST | /api/orders/{id}/weight | Staff enter the weight; the price is computed. |
| POST | /api/orders/{id}/status | Move an order to its next status. |
| POST | /api/orders/{id}/payment | Record the full payment. |
| POST | /api/rider/dropoff | The rider drops one or many picked-up orders at the shop. |
| POST | /api/track/find | The customer finds an order by order number and mobile number. |
| GET | /api/track/{code} | Public tracking view, without personal data. |
| POST | /api/payments/webhook | PayMongo reports a payment (signed). |


### 3.3 Integration & Data Mapping

Data changes shape as it moves between subsystems. Table 19 shows the main transformations.

Table 19. Data mapping between subsystems.

\widths 24,38,38

| From → To | Input | Output |
|---|---|---|
| Order Management → Pricing | kg 10, service wash_dry_fold, rates { sessionPrice 175 } | Price { billableKg 10, sessions 2, laundry 250, fees 0, total 250 } |
| Order Management → SMS Notification | Order (status ready, total 250) and customer (mobile) | Message "Palaba Laundry: Your laundry LT-1047 is ready for pickup. Amount due: PHP 250." to +639171234508 |
| PayMongo → Pricing & Payment | Webhook JSON: amount 25000 (centavos), source gcash, reference | Payment { method gcash, amount 250 (pesos), reference } |
| SMS provider → SMS Notification | Status JSON: state Delivered or Failed with an error code | Text { state delivered } or { notSent: "The network refused to deliver it (code 69)" } |
| API → MySQL | One order object (camelCase, nested) | Rows in orders and its child tables (snake_case) |

The last row is the database mapping in server/db/mapping.js. An order in the application is one nested object; in MySQL it is one orders row plus rows in its child tables. For example, order.rates.sessionPrice becomes orders.rate_session_price, order.payment becomes a payments row, each entry of order.history becomes an order_status_history row, booleans become TINYINT 0 or 1, and dates become UTC DATETIME(3) values. A field without its own column is kept in the extra JSON column instead of being lost. An automated test (TC-11) checks that every field of a sample shop comes back unchanged after this round trip.

### 3.4 Sample Message Formats

The text record saved on an order after "Mark ready" (JSON):

```json
{"orderId":"LT-1054","kind":"ready_for_pickup","to":"09170000001",
 "at":"2026-12-14T10:30:00.000Z","gatewayId":"p2LO6wZ6L8PWDaZHIHBgj",
 "state":"delivered","stateAt":"2026-12-14T10:30:08.000Z"}
```

The same text status as XML:

```
<?xml version="1.0" encoding="UTF-8"?>
<smsStatus id="p2LO6wZ6L8PWDaZHIHBgj" state="Delivered">
  <recipient phoneNumber="+639170000001" state="Delivered"/>
</smsStatus>
```

### 3.5 User Interface Screenshots

![Login screen](wireframes/01-login.png){w=5.2}

Figure 7. Log in: one page for the owner, staff, and riders.

![Dashboard](wireframes/02-dashboard.png){w=5.2}

Figure 8. Dashboard: washing slots left today (here full, with 1 order in the temporary slot), the Needs attention bell, and the order tabs.

![New order](wireframes/03-new-order.png){w=5.2}

Figure 9. Data entry: the step-by-step New order form (Type, Customer, Service, Delivery, Review), at the Delivery step.

![Reports](wireframes/05-reports.png){w=5.2}

Figure 10. Reports: collections today and over the last 7 days.

Figures 7 to 10 show the four screens the guideline requires, taken from the working prototype with sample data (made-up names and numbers).

\newpage

## Chapter 4: Scalability, Performance & Security

### 4.1 Scalability & Performance

- **Single-tenant hosting:** each shop runs its own server and database, which keeps one shop's data and load separate from another's.
- **Fast reads, small writes:** the server keeps the shop's data in memory for reads, and each change writes only the records that changed, in one transaction. Changes are handled one at a time, so two staff never overwrite each other.
- **Capacity control:** a daily washing capacity (default 30 sessions of 7 kg) stops the shop from overbooking; each bulky item takes its own session. When a day is full, the part of an order that does not fit goes to the day's temporary slot (limit set by the owner, default 5) and the same number of slots is held on the next day; when the temporary slot is full too, the order is booked for the next day.
- **Caching (Redis):** [NOT YET IMPLEMENTED – planned for read-heavy endpoints such as the public tracking page and the dashboard. TO UPDATE after implementation.]
- **Asynchronous processing (RabbitMQ):** [NOT YET IMPLEMENTED – planned for sending texts in the background. TO UPDATE after implementation.]

### 4.2 Security & Governance

Table 20. Security controls.

\widths 26,74

| Control | Implementation |
|---|---|
| Authentication (JWT) | Each login returns a JWT signed with HS256 ({ sub, app, sid, iat, exp }). The server checks the signature and expiry on every request, and only HS256 is accepted. The session id is also checked in the sessions table, so logging out or turning an account off ends the token at once. |
| Authorization (RBAC) | Every route names who may call it: public, any signed-in account, staff, owner, or rider. A rider can open only their own trips. Wrong role: 403 Forbidden. |
| Passwords | Hashed with bcrypt; never stored or returned as plain text. |
| Data masking in logs | Every log line masks mobile numbers (0917***4501), emails, tokens, password hashes, secret fields, and tracking codes; database errors are masked too. |
| Rate limiting | 10 wrong passwords per username lock it for 15 minutes; 10 order lookups per visitor per 15 minutes; 10 pin changes per tracking link per hour. |
| Public tracking page | Shows no mobile numbers, staff names, status times, or pin coordinates. |
| Audit trail | Every status change records who made it and when, including undos. |
| Accounts | No public sign-up: only the owner creates staff and rider accounts and sets their passwords. |

### 4.3 Error Handling & Monitoring

- **Transactions:** if a business rule or the database fails during a change, the whole change is undone, and the user sees a clear message without internal details (400 for a broken rule, 500 for a server or database problem).
- **Logging:** the server logs every request (method, path, status, time) and every server error, with personal data masked.
- **Needs attention:** staff see overdue orders, unfinished trips, missed pickups, unclaimed laundry, cash still with a rider, online payment problems, and texts that were not sent.
- **Failed texts:** each text is followed until it is delivered; a failed or stuck text is flagged and can be sent again.
- **Dead Letter Queue (DLQ):** [NOT YET IMPLEMENTED – planned with RabbitMQ for texts that fail after their retries. TO UPDATE after implementation.]

\newpage

## Chapter 5: System Testing & Validation

### 5.1 Testing Strategy & Mocking

Palaba has 235 automated tests in 31 files, run with Vitest (npm test). They cover three layers: business rules against a sample shop in memory, the Express API with an in-memory database and session store, and the database mapping. External services are mocked: a fake SMS phone replaces the SMS provider in the tests, a payment simulator sends the same signed webhook as PayMongo, and fake fetch functions stand in for the Semaphore and Android gateway APIs. The real Android SMS gateway was also checked by hand: delivery statuses were read back from the phone.

### 5.2 Test Cases Matrix

Table 21. Test cases.

\small

\widths 8,13,20,24,20,8,7

| ID | Type | Feature | Expected result | Actual result | Test | Status |
|---|---|---|---|---|---|---|
| TC-01 | Unit | Pricing | 10 kg wash, dry & fold = ₱250 | ₱250 | pricing.test.js | PASS |
| TC-02 | Security | JWT login | 200 and an HS256 JWT that opens /api/auth/me | Token received; 200 | jwt.test.js, live | PASS |
| TC-03 | Security | Tampered JWT | Changed token, "alg: none", expired: refused | 401 | jwt.test.js, live | PASS |
| TC-04 | Security | RBAC | Staff calling an owner-only route: 403 | 403 Forbidden | app.test.js | PASS |
| TC-05 | Security | Password guessing | Too many wrong passwords: 429 | 429 | app.test.js | PASS |
| TC-06 | Business rule | Unpaid release | Releasing an unpaid order: 400, nothing saved | 400; no change | app.test.js | PASS |
| TC-07 | DB integrity | Foreign key | Order for an unknown customer refused | MySQL error 1452 | Manual SQL | PASS |
| TC-08 | Error handling | Database failure | 500 and the change undone | 500; data unchanged | app.test.js | PASS |
| TC-09 | Mock API | PayMongo webhook | Valid signature recorded; bad signature refused | Recorded; 400 | paymongo.test.js | PASS |
| TC-10 | Mock API | SMS failure | Order saved; text "Not sent"; in Needs attention | As expected | textDelivery.test.js | PASS |
| TC-11 | Data mapping | MySQL round trip | Every field of the sample shop unchanged | Identical | mapping.test.js | PASS |
| TC-12 | E2E | Pickup to shop | Pickup → picked up → dropped off → received | All statuses updated | riderDropOff.test.js | PASS |
| TC-13 | Security | Data masking | Logs show 0917***4501, no full number | Masked | mask.test.js, live | PASS |
| TC-14 | Business rule | Capacity | Past the daily capacity: rest goes to the temporary slot; refused when it is full | As expected | temporarySlot.test.js | PASS |


Table 21 shows 14 test cases; each points to an automated test file in the source code, except TC-07, which was run by hand on the test database. All 235 automated tests passed.

### 5.3 User Acceptance Testing (UAT) Analysis

[TO FILL after the UAT. The survey in Appendix A must be answered by at least 15 respondents who used the prototype.]

- **Respondents:** [number] ([number] customers, [number] staff or owners, [number] riders, [number] IT evaluators).
- **Usability (Questions 2–5):** [mean] / 5. [Analysis]
- **Integration & Functionality (Questions 6–10):** [mean] / 5. [Analysis]
- **Performance (Questions 11–13):** [mean] / 5. [Analysis]
- **Charts:** [insert the Google Forms charts]

Table 22. Bugs reported in UAT and fixes applied.

\widths 40,45,15

| Bug or issue reported by users | Fix applied | Status |
|---|---|---|
| [TO FILL] | [TO FILL] | [ ] |

\newpage

## Chapter 6: Case Study Analysis & Conclusion

### 6.1 Challenges & Resolutions

- **Texts with links were never received.** Delivery reports said "Delivered", but customers saw nothing. Testing showed that Philippine networks drop person-to-person texts containing links (GMA News, 2022). Resolution: texts from a regular SIM carry no link; customers reach tracking through the QR code on the claim slip or the Track page, and the link is added only when sending through a registered business sender (Semaphore).
- **Texts marked "sent" were not delivered.** The phone gateway accepted texts that later failed or stalled. Resolution: each text is followed until the provider reports it delivered or failed, and failures appear in Needs attention with Send again.
- **A day was overbooked (35 of 30 slots).** Missed pickups rolled into the next day, and bookings did not count bulky items. Resolution: missed pickups stay on their own day until rescheduled, and the capacity check counts bulky items.
- **Full days turned customers away.** A day at capacity refused every new order, even small ones the shop could still finish. Resolution: a temporary slot with an owner-set limit takes the extra load and holds room for it on the next day.
- **A white screen after creating an order.** A variable name shadowed a function in the claim slip. Resolution: the name was changed and a regression test was added.
- **A reserved word in MariaDB.** A column named undo could not be created. Resolution: it was renamed is_undo.

### 6.2 Conclusion

Palaba shows that integrating order management, pricing and payment, rider trips, customer tracking, and notifications through one REST API removes the notebooks, phone calls, and hand computations a small laundry shop depends on. Keeping the business rules in one place, saving every change as one transaction, and securing every request with JWT and role checks make the prototype reliable enough for a single shop.

### 6.3 Future Recommendations

- Add Redis caching for read-heavy endpoints and RabbitMQ with a dead letter queue for background texts.
- Register the shop's Semaphore sender name and domain, so texts can carry the tracking link.
- Move services and the session size into Settings, so other shops can use their own rules.
- Offer multi-tenant hosting for many shops.

\newpage

## References

Codd, E. F. (1970). A relational model of data for large shared data banks. *Communications of the ACM, 13*(6), 377–387. https://doi.org/10.1145/362384.362685

Fielding, R. T. (2000). *Architectural styles and the design of network-based software architectures* [Doctoral dissertation, University of California, Irvine]. https://ics.uci.edu/~fielding/pubs/dissertation/top.htm

GMA News. (2022, September 13). *NTC orders telcos to block URLs in text spams*. https://www.gmanetwork.com/news/topstories/nation/844667/ntc-orders-telcos-to-block-urls-in-text-spams/story/

Hohpe, G., & Woolf, B. (2003). *Enterprise integration patterns: Designing, building, and deploying messaging solutions*. Addison-Wesley.

Jones, M., Bradley, J., & Sakimura, N. (2015). *JSON Web Token (JWT)* (RFC 7519). Internet Engineering Task Force. https://doi.org/10.17487/RFC7519

PayMongo. (n.d.). *PayMongo API reference*. Retrieved [TO CONFIRM: access date], from https://developers.paymongo.com/

Provos, N., & Mazières, D. (1999). A future-adaptable password scheme. In *Proceedings of the 1999 USENIX Annual Technical Conference* (pp. 81–91). USENIX Association.

Semaphore. (n.d.). *Semaphore SMS API documentation*. Retrieved [TO CONFIRM: access date], from https://semaphore.co/docs

\newpage

## Appendix A: User Acceptance Testing (UAT) Survey Questionnaire

**System Evaluation Survey: Palaba**

Thank you for testing Palaba, a laundry shop order tracker. Your feedback is important for our System Integration and Architecture capstone project. Please use the system before answering. Your answers are anonymous.

**Part 1: Respondent Profile**

1. What is your role during this testing? (Customer / Shop staff or owner / Rider / IT student or evaluator)

**Part 2: Usability & User Interface** (1 = Strongly Disagree, 5 = Strongly Agree)

2. The Palaba interface is visually clean, modern, and easy to navigate.
3. I was able to complete my task (create an order, track an order, or finish a trip) without needing help.
4. When I made a mistake (for example, a missing field), the system showed a clear and helpful message.
5. The buttons, menus, and layout are logically arranged.

**Part 3: System Integration & Functionality** (1 to 5)

6. Data updated smoothly across modules (for example, weighing an order immediately showed the price and the amount due).
7. The system calculated prices, fees, and totals correctly.
8. The text messages arrived at the right time (for example, when the laundry was ready).
9. The system prevented me from opening pages or actions meant for another role.
10. The order tracking page and the location pin worked correctly.

**Part 4: Performance & Scalability** (1 to 5)

11. Pages loaded and requests were processed quickly without noticeable lag.
12. The system did not freeze or crash during my testing.
13. I did not see any "500 Internal Server Error" or blank white screen.

**Part 5: Open-Ended Feedback**

14. What is the most useful or impressive feature of Palaba?
15. Did you encounter any bugs, glitches, or confusing steps? If yes, describe what happened and what you were doing.
16. What features or improvements would you recommend for the next version?

\newpage

## Appendix B: Source Code & Setup Guide

**Repository:** https://github.com/Mang-Jose706/Palaba [TO CONFIRM: the branch to submit]

**Requirements:** Node.js 20 or later, XAMPP (MySQL), and Google Chrome.

1. Clone the repository and open the palaba-starter folder.
2. Start MySQL in the XAMPP Control Panel.
3. Run npm install.
4. Copy server/.env.example to server/.env and fill in JWT_SECRET (and the SMS and PayMongo settings, if used).
5. Run npm run db:setup to create the palaba database and its 14 tables (npm run db:setup -- --sample adds a sample shop).
6. Run npm run server (the API on http://localhost:3001) and npm run dev (the app on http://localhost:5173), or npm run demo for a public HTTPS link.
7. Run npm test to run the 235 automated tests.


ewpage

## Appendix C: Normalization Completeness Check

Every data item of the order slip (D01–D99) and the shop book (S01–S32) is listed with the table and column where it is stored after normalization (Section 2.7). Items marked "not stored" are found through a key instead of being written twice; "as charged" marks the prices copied into an order on purpose.

**C.1 Order slip items**

\small
\widths 9,27,64

| No. | Data item | Now stored in |
|---|---|---|
| D01 | order_id | orders.id |
| D02 | tracking_code | orders.tracking_code |
| D03 | order_type | orders.type |
| D04 | return_method | orders.return_method |
| D05 | service | orders.service |
| D06 | status | orders.status |
| D07 | kg | orders.kg |
| D08 | bags | orders.bags |
| D09 | rush | orders.rush |
| D10 | payment_option | orders.payment_option |
| D11 | wash_date | orders.wash_date |
| D12 | overflow_slots | orders.overflow_slots |
| D13 | promised_at | orders.promised_at |
| D14 | pickup_date | orders.pickup_date |
| D15 | pickup_address | orders.pickup_address |
| D16 | pickup_landmark | orders.pickup_landmark |
| D17 | delivery_address | orders.delivery_address |
| D18 | delivery_landmark | orders.delivery_landmark |
| D19 | order_notes | orders.notes |
| D20 | cancel_reason | orders.cancel_reason |
| D21 | cancel_note | orders.cancel_note |
| D22 | created_at | orders.created_at |
| D23 | picked_up_at | orders.picked_up_at |
| D24 | started_at | orders.started_at |
| D25 | ready_at | orders.ready_at |
| D26 | closed_at | orders.closed_at |
| D27 | weighed_by | orders.weighed_by |
| D28 | weighed_by_id | orders.weighed_by_id |
| D29 | weighed_by_name | Not stored: users.name through orders.weighed_by_id (3NF) |
| D30 | weighed_at | orders.weighed_at |
| D31 | customer_id | customers.id, and orders.customer_id (FK) |
| D32 | customer_name | customers.name (3NF) |
| D33 | customer_mobile | customers.mobile (3NF) |
| D34 | customer_address | customers.address (3NF) |
| D35 | customer_landmark | customers.landmark (3NF) |
| D36 | customer_notes | customers.notes (3NF) |
| D37 | customer_since | customers.created_at (3NF) |
| D38 | pin_lat | customers.pin_lat (3NF) |
| D39 | pin_lng | customers.pin_lng (3NF) |
| D40 | pin_accuracy | customers.pin_accuracy (3NF) |
| D41 | pinned_at | customers.pinned_at (3NF) |
| D42 | pinned_by | customers.pinned_by (3NF) |
| D43 | rider_id | orders.rider_id (FK* to users.id) |
| D44 | rider_name | Not stored: users.name through orders.rider_id (3NF) |
| D45 | rider_mobile | Not stored: users.mobile through orders.rider_id (3NF) |
| D46 | service_price | orders.rate_session_price (as charged) |
| D47 | order_pickup_fee | orders.rate_pickup_fee (as charged) |
| D48 | order_delivery_fee | orders.rate_delivery_fee (as charged) |
| D49 | order_rush_fee | orders.rate_rush_fee (as charged) |
| D50 | rider_cash_amount | orders.rider_cash_amount |
| D51 | rider_cash_at | orders.rider_cash_at |
| D52 | rider_cash_by | orders.rider_cash_by |
| D53 | rider_cash_handed_in_at | orders.rider_cash_handed_in_at |
| D54–D57 | checkout id, url, amount, created at | orders.extra: onlineCheckout |
| D58–D61 | payment issue reference, amount, at, problem | orders.extra: onlinePaymentIssue |
| D62 | item_name | order_items.name (1NF) |
| D63 | item_qty | order_items.qty (1NF) |
| D64 | bulky_item_id | order_bulky_items.item_id (1NF) |
| D65 | bulky_label | order_bulky_items.label (as charged) |
| D66 | bulky_qty | order_bulky_items.qty (1NF) |
| D67 | bulky_price | order_bulky_items.price (as charged) |
| D68 | pay_method | payments.method (1NF) |
| D69 | pay_reference | payments.reference (1NF) |
| D70 | pay_amount | payments.amount (1NF) |
| D71 | paid_at | payments.paid_at (1NF) |
| D72 | recorded_by | payments.recorded_by (1NF) |
| D73 | recorded_by_name | Not stored: users.name through payments.recorded_by (3NF) |
| D74 | refunded_at | payments.refunded_at (1NF) |
| D75 | refunded_by | payments.refunded_by (1NF) |
| D76 | removed_at | payments.removed_at (1NF) |
| D77 | removed_by | payments.removed_by (1NF) |
| D78 | handed_in_by | payments.handed_in_by (1NF) |
| D79 | history_status | order_status_history.status (1NF) |
| D80 | changed_at | order_status_history.at (1NF) |
| D81 | changed_by | order_status_history.by_user (1NF) |
| D82 | is_undo | order_status_history.is_undo (1NF) |
| D83 | undid | order_status_history.undid (1NF) |
| D84 | text_kind | order_texts.kind (1NF) |
| D85 | sent_to | order_texts.sent_to (1NF) |
| D86 | sent_at | order_texts.at (1NF) |
| D87 | gateway_id | order_texts.extra: gatewayId |
| D88 | text_state | order_texts.extra: state |
| D89 | not_sent_reason | order_texts.extra: notSent |
| D90 | trip | trip_issues.trip (1NF) |
| D91 | issue_reason | trip_issues.reason (1NF) |
| D92 | issue_next_step | trip_issues.next_step (1NF) |
| D93 | issue_note | trip_issues.note (1NF) |
| D94 | issue_at | trip_issues.at (1NF) |
| D95 | issue_by | trip_issues.by_user (1NF) |
| D96 | call_at | rider_calls.at (1NF) |
| D97 | call_by | rider_calls.by_user (1NF) |
| D98 | customer_updated_at | customers.extra: updatedAt (3NF) |
| D99 | customer_updated_by | customers.extra: updatedBy (3NF) |

**C.2 Shop book items**

\small
\widths 9,27,64

| No. | Data item | Now stored in |
|---|---|---|
| S01 | shop_name | settings.shop_name |
| S02 | shop_phone | settings.shop_phone |
| S03 | shop_address | settings.shop_address |
| S04 | ebank_info | settings.ebank_info |
| S05 | pickup_fee | settings.pickup_fee |
| S06 | delivery_fee | settings.delivery_fee |
| S07 | rush_fee | settings.rush_fee |
| S08 | daily_sessions | settings.daily_sessions |
| S09 | temp_slots | settings.temp_slots |
| S10 | unclaimed_after_days | settings.unclaimed_after_days |
| S11 | service_id | service_prices.service_id (1NF) |
| S12 | service_price_now | service_prices.price (1NF) |
| S13 | bulky_id | bulky_items.id (1NF) |
| S14 | bulky_label_now | bulky_items.label (1NF, 2NF) |
| S15 | bulky_price_now | bulky_items.price (1NF, 2NF) |
| S16 | sort_order | bulky_items.sort_order (1NF) |
| S17 | user_id | users.id (1NF) |
| S18 | role | users.role |
| S19 | user_name | users.name |
| S20 | user_mobile | users.mobile |
| S21 | username | users.username |
| S22 | password_hash | users.password_hash |
| S23 | active | users.active |
| S24 | pending | users.pending |
| S25 | reset_code | users.reset_code |
| S26 | reset_expires_at | users.reset_expires_at |
| S27 | reset_tries | users.reset_tries |
| S28 | user_created_at | users.created_at |
| S29 | session_id | sessions.token (1NF, 2NF) |
| S30 | session_app | sessions.app (2NF) |
| S31 | session_created_at | sessions.created_at (2NF) |
| S32 | session_expires_at | sessions.expires_at (2NF) |

Result: all 131 data items (D01–D99 and S01–S32) are accounted for. Four are not stored because they are found through a key (D29, D44, D45, D73); every other item has exactly one home.
