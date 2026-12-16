**PALABA**

**Laundry Shop Order Tracker**

Database Normalization: from the Unnormalized Form to the Third Normal Form – SIA 101 System Integration and Architecture 1

| | |
|---|---|
| System | Palaba: Laundry Shop Order Tracker |
| Members | Jose Manuel Cardeño, Rhea D. Gabito, Mark O. Obrino, Excequel Shem L. Tafalla, Mar Julius B. Ubas |
| Database | MySQL (MariaDB 10.4), 14 tables |
| Date | December 2026 |

\newpage

## Contents

- Purpose and Method
- The Source Data (every data item)
- Unnormalized Form (UNF)
- First Normal Form (1NF)
- Second Normal Form (2NF)
- Third Normal Form (3NF)
- The Final 14 Tables (every column)
- Completeness Check: where each data item went
- Values that are not stored, and values kept on purpose

## 1. Purpose and Method

This document shows how the Palaba database was normalized, one step at a time, starting from the paper records a laundry shop keeps and ending with the 14 tables of the working system. Every data item the system records is included and followed through each step, so it can be checked that nothing was lost and nothing is stored twice.

The rules used at each step:

\widths 18,82

| Form | Rule |
|---|---|
| UNF | The data as it is written on the shop's records: one record can hold groups of values that repeat (many clothes, many payments). |
| 1NF | Every cell holds one value, and there are no repeating groups. Each repeating group becomes its own table, with a key that makes every row unique. |
| 2NF | 1NF, and every non-key column depends on the whole key, not on only part of a combined key. |
| 3NF | 2NF, and no non-key column depends on another non-key column (no transitive dependency). Every column depends on the key, the whole key, and nothing but the key. |

How to read the tables: **PK** is the primary key, **FK** a foreign key, **UQ** a unique column. A group written as `{ … }` repeats. The notation `A → B` means "A decides B": knowing A, there is only one possible B (a functional dependency).

Normalization stops at 3NF. Section 6 shows that after 3NF no column depends on anything but the key of its own table, which is what the system needs.

## 2. The Source Data (every data item)

Before Palaba, a shop keeps two kinds of records: an **order slip** for each laundry order, and a **shop book** with the shop's details, price list, and the people who work there. Every data item Palaba stores comes from one of them. The items are numbered so they can be followed to the end (Section 8).

### 2.1 Order slip

\small
\widths 9,27,64

| No. | Data item | Meaning |
|---|---|---|
| D01 | order_id | Order number printed on the slip (LT-1004). |
| D02 | tracking_code | Code the customer uses on the Track page. |
| D03 | order_type | Drop-off, or home pickup by a rider. |
| D04 | return_method | Claim at shop, or delivered home. |
| D05 | service | Wash & dry, or wash, dry & fold. |
| D06 | status | Where the order is now (pickup scheduled … claimed or delivered). |
| D07 | kg | Weight of the clothes. |
| D08 | bags | Number of bags. |
| D09 | rush | Rush order (yes or no). |
| D10 | payment_option | Pay now, pay when claiming, pay after weighing, or pay the rider. |
| D11 | wash_date | Planned washing day. |
| D12 | overflow_slots | Slots of this order in the day's temporary slot. |
| D13 | promised_at | Delivery day (delivered orders only). |
| D14 | pickup_date | Day the rider picks the laundry up. |
| D15 | pickup_address | Where the rider picks it up. |
| D16 | pickup_landmark | Landmark for the pickup. |
| D17 | delivery_address | Where it is delivered. |
| D18 | delivery_landmark | Landmark for the delivery. |
| D19 | order_notes | Staff note on the order. |
| D20 | cancel_reason | Why the order was cancelled. |
| D21 | cancel_note | More detail on the cancellation. |
| D22 | created_at | When the order was made. |
| D23 | picked_up_at | When the rider picked it up. |
| D24 | started_at | When washing started. |
| D25 | ready_at | When it was ready. |
| D26 | closed_at | When it was claimed, delivered, or cancelled. |
| D27 | weighed_by | Weighed at the shop (staff) or by a rider. |
| D28 | weighed_by_id | Who weighed it. |
| D29 | weighed_by_name | Name of who weighed it. |
| D30 | weighed_at | When it was weighed. |
| D31 | customer_id | Customer number. |
| D32 | customer_name | Customer's name. |
| D33 | customer_mobile | Customer's mobile number. |
| D34 | customer_address | Customer's home address. |
| D35 | customer_landmark | Landmark near the customer's home. |
| D36 | customer_notes | Note about the customer. |
| D37 | customer_since | When the customer was first recorded. |
| D38 | pin_lat | Location pin: latitude. |
| D39 | pin_lng | Location pin: longitude. |
| D40 | pin_accuracy | How accurate the pin is, in metres. |
| D41 | pinned_at | When the pin was set. |
| D42 | pinned_by | Who set the pin (customer, rider, or staff). |
| D43 | rider_id | Rider assigned to the order. |
| D44 | rider_name | Rider's name. |
| D45 | rider_mobile | Rider's mobile number. |
| D46 | service_price | Price per washing session on the day of the order. |
| D47 | order_pickup_fee | Pickup fee on the day of the order. |
| D48 | order_delivery_fee | Delivery fee on the day of the order. |
| D49 | order_rush_fee | Rush fee on the day of the order. |
| D50 | rider_cash_amount | Cash the rider collected at the door. |
| D51 | rider_cash_at | When the rider collected it. |
| D52 | rider_cash_by | Rider who collected it. |
| D53 | rider_cash_handed_in_at | When the rider handed it in to staff. |
| D54 | checkout_id | Online payment checkout number (PayMongo). |
| D55 | checkout_url | Online payment link. |
| D56 | checkout_amount | Amount of the online checkout. |
| D57 | checkout_created_at | When the checkout was made. |
| D58 | payment_issue_reference | Online payment that needs checking: its reference. |
| D59 | payment_issue_amount | Its amount. |
| D60 | payment_issue_at | When it happened. |
| D61 | payment_issue_problem | What is wrong (paid twice, wrong amount). |
| D62 | { item_name } | Clothes list: kind of clothing (repeats). |
| D63 | { item_qty } | Clothes list: how many (repeats). |
| D64 | { bulky_item_id } | Bulky item on the order, such as a comforter (repeats). |
| D65 | { bulky_label } | Its name as charged (repeats). |
| D66 | { bulky_qty } | How many (repeats). |
| D67 | { bulky_price } | Price per piece as charged (repeats). |
| D68 | { pay_method } | Payment: cash, GCash, Maya, bank, card, online (repeats). |
| D69 | { pay_reference } | Payment reference number (repeats). |
| D70 | { pay_amount } | Amount paid (repeats). |
| D71 | { paid_at } | When it was paid (repeats). |
| D72 | { recorded_by } | Who recorded the payment (repeats). |
| D73 | { recorded_by_name } | Name of who recorded it (repeats). |
| D74 | { refunded_at } | When it was refunded (repeats). |
| D75 | { refunded_by } | Who refunded it (repeats). |
| D76 | { removed_at } | When a payment entered by mistake was removed (repeats). |
| D77 | { removed_by } | Who removed it (repeats). |
| D78 | { handed_in_by } | Rider who handed in this cash (repeats). |
| D79 | { history_status } | Status the order moved to (repeats). |
| D80 | { changed_at } | When (repeats). |
| D81 | { changed_by } | Who changed it (repeats). |
| D82 | { is_undo } | The change was an undo (repeats). |
| D83 | { undid } | Status that was undone (repeats). |
| D84 | { text_kind } | Text sent to the customer: which message (repeats). |
| D85 | { sent_to } | Mobile number it went to (repeats). |
| D86 | { sent_at } | When it was sent (repeats). |
| D87 | { gateway_id } | Message number from the SMS provider (repeats). |
| D88 | { text_state } | Delivery state: queued, sent, delivered, failed (repeats). |
| D89 | { not_sent_reason } | Why it was not sent (repeats). |
| D90 | { trip } | Trip with a problem: pickup or delivery (repeats). |
| D91 | { issue_reason } | What went wrong (repeats). |
| D92 | { issue_next_step } | What to do next (repeats). |
| D93 | { issue_note } | Rider's note (repeats). |
| D94 | { issue_at } | When it was reported (repeats). |
| D95 | { issue_by } | Rider who reported it (repeats). |
| D96 | { call_at } | Rider called the customer: when (repeats). |
| D97 | { call_by } | Rider who called (repeats). |
| D98 | customer_updated_at | When the customer's details were last changed. |
| D99 | customer_updated_by | Who changed them. |

### 2.2 Shop book

\small
\widths 9,27,64

| No. | Data item | Meaning |
|---|---|---|
| S01 | shop_name | Name of the shop. |
| S02 | shop_phone | Shop's mobile number. |
| S03 | shop_address | Shop's address. |
| S04 | ebank_info | E-wallet details for online payment (GCash, Maya). |
| S05 | pickup_fee | Current pickup fee. |
| S06 | delivery_fee | Current delivery fee. |
| S07 | rush_fee | Current rush fee. |
| S08 | daily_sessions | Washing slots per day. |
| S09 | temp_slots | Temporary slots per day. |
| S10 | unclaimed_after_days | Days before a ready order is flagged as unclaimed. |
| S11 | { service_id } | Price list: service (repeats). |
| S12 | { service_price_now } | Current price per session (repeats). |
| S13 | { bulky_id } | Bulky item list: item (repeats). |
| S14 | { bulky_label_now } | Current name (repeats). |
| S15 | { bulky_price_now } | Current price per piece (repeats). |
| S16 | { sort_order } | Order shown in the list (repeats). |
| S17 | { user_id } | Owner, staff, or rider account (repeats). |
| S18 | { role } | Owner, staff, or rider (repeats). |
| S19 | { user_name } | Name (repeats). |
| S20 | { user_mobile } | Mobile number, also a login (repeats). |
| S21 | { username } | Login name (repeats). |
| S22 | { password_hash } | Password, stored only as a bcrypt hash (repeats). |
| S23 | { active } | Account can log in (repeats). |
| S24 | { pending } | Waiting for the owner to approve (repeats). |
| S25 | { reset_code } | Owner's password reset code, hashed (repeats). |
| S26 | { reset_expires_at } | When the reset code expires (repeats). |
| S27 | { reset_tries } | Wrong tries of the reset code (repeats). |
| S28 | { user_created_at } | When the account was made (repeats). |
| S29 | { session_id } | A login: its session number (repeats inside each account). |
| S30 | { session_app } | Staff app or rider app (repeats inside each account). |
| S31 | { session_created_at } | When the login started (repeats inside each account). |
| S32 | { session_expires_at } | When it ends (repeats inside each account). |

## 3. Unnormalized Form (UNF)

In UNF, each record holds everything written on it, including the groups that repeat. There are two unnormalized records.

```
ORDER_SLIP (
  order_id, tracking_code, order_type, return_method,
  service, status, kg, bags, rush, payment_option,
  wash_date, overflow_slots, promised_at,
  pickup_date, pickup_address, pickup_landmark,
  delivery_address, delivery_landmark,
  order_notes, cancel_reason, cancel_note,
  created_at, picked_up_at, started_at, ready_at, closed_at,
  weighed_by, weighed_by_id, weighed_by_name, weighed_at,
  customer_id, customer_name, customer_mobile,
  customer_address, customer_landmark, customer_notes,
  customer_since, customer_updated_at, customer_updated_by,
  pin_lat, pin_lng, pin_accuracy, pinned_at, pinned_by,
  rider_id, rider_name, rider_mobile,
  service_price, order_pickup_fee, order_delivery_fee,
  order_rush_fee,
  rider_cash_amount, rider_cash_at, rider_cash_by,
  rider_cash_handed_in_at,
  checkout_id, checkout_url, checkout_amount,
  checkout_created_at,
  payment_issue_reference, payment_issue_amount,
  payment_issue_at, payment_issue_problem,
  { item_name, item_qty },
  { bulky_item_id, bulky_label, bulky_qty, bulky_price },
  { pay_method, pay_reference, pay_amount, paid_at,
    recorded_by, recorded_by_name, refunded_at,
    refunded_by, removed_at, removed_by, handed_in_by },
  { history_status, changed_at, changed_by, is_undo, undid },
  { text_kind, sent_to, sent_at, gateway_id, text_state,
    not_sent_reason },
  { trip, issue_reason, issue_next_step, issue_note,
    issue_at, issue_by },
  { call_at, call_by } )

SHOP_BOOK (
  shop_name, shop_phone, shop_address, ebank_info,
  pickup_fee, delivery_fee, rush_fee,
  daily_sessions, temp_slots, unclaimed_after_days,
  { service_id, service_price_now },
  { bulky_id, bulky_label_now, bulky_price_now, sort_order },
  { user_id, role, user_name, user_mobile, username,
    password_hash, active, pending, reset_code,
    reset_expires_at, reset_tries, user_created_at,
    { session_id, session_app, session_created_at,
      session_expires_at } } )
```

Problems in UNF:

- **Repeating groups.** One order can have 20 kinds of clothes, several payments, and a status change for every step, so the record has no fixed size and cannot be stored as one table row.
- **Repeated data.** The customer's name, mobile, address, and pin are written again on every order; the rider's name on every trip. If a customer changes number, every old slip is wrong.
- **Mixed subjects.** One record describes the order, the customer, the rider, the prices, and the people, so changing one thing means editing many records.

## 4. First Normal Form (1NF)

**Rule applied:** remove every repeating group into its own table. Each new table carries the key of the record it came from (order_id or user_id) plus the column that makes each row unique. Every cell now holds one value.

From ORDER_SLIP:

\small
\widths 24,22,54

| Table | Primary key | Other columns |
|---|---|---|
| ORDER | order_id | tracking_code (UQ), order_type, return_method, service, status, kg, bags, rush, payment_option, wash_date, overflow_slots, promised_at, pickup_date, pickup_address, pickup_landmark, delivery_address, delivery_landmark, order_notes, cancel_reason, cancel_note, created_at, picked_up_at, started_at, ready_at, closed_at, weighed_by, weighed_by_id, weighed_by_name, weighed_at, customer_id, customer_name, customer_mobile, customer_address, customer_landmark, customer_notes, customer_since, customer_updated_at, customer_updated_by, pin_lat, pin_lng, pin_accuracy, pinned_at, pinned_by, rider_id, rider_name, rider_mobile, service_price, order_pickup_fee, order_delivery_fee, order_rush_fee, rider_cash_amount, rider_cash_at, rider_cash_by, rider_cash_handed_in_at, checkout_id, checkout_url, checkout_amount, checkout_created_at, payment_issue_reference, payment_issue_amount, payment_issue_at, payment_issue_problem |
| ORDER_ITEM | order_id, item_name | item_qty |
| ORDER_BULKY | order_id, bulky_item_id | bulky_label, bulky_qty, bulky_price |
| PAYMENT | order_id, paid_at | pay_method, pay_reference, pay_amount, recorded_by, recorded_by_name, refunded_at, refunded_by, removed_at, removed_by, handed_in_by |
| STATUS_HISTORY | order_id, changed_at | history_status, changed_by, is_undo, undid |
| ORDER_TEXT | order_id, text_kind, sent_at | sent_to, gateway_id, text_state, not_sent_reason |
| TRIP_ISSUE | order_id, issue_at | trip, issue_reason, issue_next_step, issue_note, issue_by |
| RIDER_CALL | order_id, call_at | call_by |

From SHOP_BOOK:

\small
\widths 24,22,54

| Table | Primary key | Other columns |
|---|---|---|
| SETTINGS | id (always 1: there is one shop) | shop_name, shop_phone, shop_address, ebank_info, pickup_fee, delivery_fee, rush_fee, daily_sessions, temp_slots, unclaimed_after_days |
| SERVICE_PRICE | service_id | service_price_now |
| BULKY_ITEM | bulky_id | bulky_label_now, bulky_price_now, sort_order |
| ACCOUNT | user_id | role, user_name, user_mobile (UQ), username (UQ), password_hash, active, pending, reset_code, reset_expires_at, reset_tries, user_created_at |
| LOGIN | user_id, session_id | session_app, session_created_at, session_expires_at |

Every table is now in 1NF: one value per cell, no repeating groups, and a key for every row. What remains: ORDER still repeats the customer's and rider's details on every order (fixed in 3NF), and some columns depend on only part of a combined key (fixed in 2NF).

## 5. Second Normal Form (2NF)

**Rule applied:** in a table with a combined key, every non-key column must depend on the whole key. Tables with a one-column key (ORDER, SETTINGS, SERVICE_PRICE, BULKY_ITEM, ACCOUNT) are already in 2NF. The tables with combined keys were checked one by one:

\small
\widths 18,40,42

| Table | Dependencies found | Result |
|---|---|---|
| ORDER_ITEM | (order_id, item_name) → item_qty | Whole key. Already 2NF. |
| ORDER_BULKY | (order_id, bulky_item_id) → bulky_qty. The item's current name and price depend on bulky_item_id alone: bulky_item_id → bulky_label_now, bulky_price_now. | Partial dependency. The current name and price stay only in BULKY_ITEM. ORDER_BULKY keeps bulky_label and bulky_price **as charged on that order**, which depend on the whole key (see Section 9). |
| PAYMENT | (order_id, paid_at) → pay_method, pay_amount, … | Whole key. Already 2NF (recorded_by_name is fixed in 3NF). |
| STATUS_HISTORY | (order_id, changed_at) → history_status, changed_by, is_undo, undid | Whole key. Already 2NF. |
| ORDER_TEXT | (order_id, text_kind, sent_at) → sent_to, gateway_id, text_state, not_sent_reason | Whole key. Already 2NF. |
| TRIP_ISSUE | (order_id, issue_at) → trip, issue_reason, … | Whole key. Already 2NF. |
| RIDER_CALL | (order_id, call_at) → call_by | Whole key. Already 2NF. |
| LOGIN | session_id → session_app, session_created_at, session_expires_at, and user_id. A session number is unique on its own. | Partial dependency: the columns depend on session_id, only part of the key. The key becomes **session_id** alone; user_id stays as an FK to ACCOUNT. |

**Own row id for child tables.** A combined key such as (order_id, paid_at) works, but two payments could be recorded in the same millisecond. Each child table of ORDER gets its own row number (id, AUTO_INCREMENT) as its primary key, and order_id stays as an FK. This changes nothing in the dependencies: every column still depends on that one row.

Tables after 2NF: ORDER, ORDER_ITEM, ORDER_BULKY, PAYMENT, STATUS_HISTORY, ORDER_TEXT, TRIP_ISSUE, RIDER_CALL, SETTINGS, SERVICE_PRICE, BULKY_ITEM, ACCOUNT, LOGIN.

## 6. Third Normal Form (3NF)

**Rule applied:** no non-key column may depend on another non-key column. Each transitive dependency found, and what was done:

\small
\widths 22,40,38

| In table | Transitive dependency | Fix |
|---|---|---|
| ORDER | order_id → customer_id → customer_name, customer_mobile, customer_address, customer_landmark, customer_notes, customer_since, customer_updated_at, customer_updated_by, pin_lat, pin_lng, pin_accuracy, pinned_at, pinned_by | New table **CUSTOMER** (key customer_id) holds these columns. ORDER keeps customer_id (FK). The pin is now saved once per customer and reused on every order. |
| ORDER | order_id → rider_id → rider_name, rider_mobile | A rider is an account: the name and mobile are already in **ACCOUNT**. ORDER keeps rider_id only. |
| ORDER | order_id → weighed_by_id → weighed_by_name | The name is in **ACCOUNT**; weighed_by_name is not stored. |
| ORDER | order_id → service → service_price_now | The current price is in **SERVICE_PRICE**. ORDER keeps service_price **as charged on the day** (see Section 9). |
| ORDER | the current fees are shop facts, not order facts | The current pickup, delivery, and rush fees are in **SETTINGS**. ORDER keeps the fees **as charged on the day**. |
| PAYMENT | id → recorded_by → recorded_by_name | The name is in **ACCOUNT**; recorded_by_name is not stored. |
| STATUS_HISTORY, TRIP_ISSUE, RIDER_CALL | id → changed_by / issue_by / call_by → that person's name | Only the account id is kept; names come from ACCOUNT. |
| SETTINGS, SERVICE_PRICE, BULKY_ITEM, ACCOUNT, LOGIN, ORDER_ITEM, ORDER_BULKY, ORDER_TEXT | No non-key column decides another. | Already 3NF. |

After 3NF every column in every table depends on the key of its own table, on the whole key, and on nothing else. The only other unique column, orders.tracking_code (and users.username, users.mobile), is itself a candidate key, so no further split is needed.

Tables after 3NF, with the names used in MySQL:

\widths 30,70

| Normalized table | MySQL table |
|---|---|
| ORDER | orders |
| CUSTOMER | customers |
| ACCOUNT | users |
| LOGIN | sessions |
| PAYMENT | payments |
| STATUS_HISTORY | order_status_history |
| ORDER_ITEM | order_items |
| ORDER_BULKY | order_bulky_items |
| ORDER_TEXT | order_texts |
| TRIP_ISSUE | trip_issues |
| RIDER_CALL | rider_calls |
| SETTINGS | settings |
| SERVICE_PRICE | service_prices |
| BULKY_ITEM | bulky_items |

## 7. The Final 14 Tables (every column)

Each table also has an **extra** JSON column. It holds a few optional values that were added after the table was made (marked "in extra" below). Each of these is one value with its own meaning, read and written as a whole by the system, so the design is the same as if each were a column.

### 7.1 orders

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | VARCHAR(20) | PK | Order number (LT-1004). |
| tracking_code | VARCHAR(12) | UQ | Code for the Track page. |
| customer_id | VARCHAR(40) | FK | The customer (customers.id). |
| type | ENUM | | drop_off or home_pickup. |
| return_method | ENUM | | shop_pickup (claim at shop) or home_delivery. |
| service | VARCHAR(40) | | wash_dry or wash_dry_fold. |
| status | ENUM | | One of 9 statuses. |
| kg | DECIMAL(8,3) | | Weight. |
| bags | INT | | Number of bags. |
| rush | TINYINT(1) | | Rush order. |
| payment_option | VARCHAR(30) | | How the customer pays. |
| rate_session_price | DECIMAL(10,2) | | Price per session as charged. |
| rate_pickup_fee | DECIMAL(10,2) | | Pickup fee as charged. |
| rate_delivery_fee | DECIMAL(10,2) | | Delivery fee as charged. |
| rate_rush_fee | DECIMAL(10,2) | | Rush fee as charged. |
| wash_date | DATE | | Planned washing day. |
| overflow_slots | TINYINT | | Slots in the day's temporary slot. |
| promised_at | DATETIME(3) | | Delivery day (delivered orders only). |
| rider_id | VARCHAR(40) | FK* | The rider (users.id); checked by the system. |
| weighed_by | VARCHAR(10) | | staff or rider. |
| weighed_by_id | VARCHAR(40) | | Who weighed it (users.id). |
| weighed_at | DATETIME(3) | | When it was weighed. |
| pickup_date | DATE | | Pickup day. |
| pickup_address | VARCHAR(255) | | Pickup address for this order. |
| pickup_landmark | VARCHAR(255) | | Pickup landmark. |
| delivery_address | VARCHAR(255) | | Delivery address for this order. |
| delivery_landmark | VARCHAR(255) | | Delivery landmark. |
| notes | TEXT | | Staff note. |
| cancel_reason | VARCHAR(255) | | Why cancelled. |
| cancel_note | VARCHAR(255) | | More detail. |
| created_at | DATETIME(3) | | Made at. |
| picked_up_at | DATETIME(3) | | Picked up at. |
| started_at | DATETIME(3) | | Washing started at. |
| ready_at | DATETIME(3) | | Ready at. |
| closed_at | DATETIME(3) | | Claimed, delivered, or cancelled at. |
| rider_cash_amount | DECIMAL(10,2) | | Cash the rider collected. |
| rider_cash_at | DATETIME(3) | | When collected. |
| rider_cash_by | VARCHAR(40) | | Rider who collected it. |
| rider_cash_handed_in_at | DATETIME(3) | | When handed in. |
| onlineCheckout (in extra) | JSON | | Online checkout: id, url, amount, created at. |
| onlinePaymentIssue (in extra) | JSON | | Online payment to check: reference, amount, at, problem. |

### 7.2 customers

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | VARCHAR(40) | PK | Customer number. |
| name | VARCHAR(120) | | Name. |
| mobile | VARCHAR(20) | | Mobile number. |
| address | VARCHAR(255) | | Home address. |
| landmark | VARCHAR(255) | | Landmark. |
| notes | TEXT | | Note about the customer. |
| created_at | DATETIME(3) | | Customer since. |
| pin_lat | DOUBLE | | Location pin latitude. |
| pin_lng | DOUBLE | | Location pin longitude. |
| pin_accuracy | INT | | Pin accuracy in metres. |
| pinned_at | DATETIME(3) | | When pinned. |
| pinned_by | VARCHAR(20) | | customer, rider, or staff. |
| updatedAt, updatedBy (in extra) | JSON | | Last change to the details, and who made it. |

### 7.3 users

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | VARCHAR(40) | PK | Account number. |
| role | ENUM | | owner, staff, or rider. |
| name | VARCHAR(120) | | Name. |
| mobile | VARCHAR(20) | UQ | Mobile number (also a login). |
| username | VARCHAR(60) | UQ | Login name. |
| password_hash | VARCHAR(100) | | bcrypt hash; never the password itself. |
| active | TINYINT(1) | | Can log in. |
| pending | TINYINT(1) | | Waiting for approval. |
| reset_code | VARCHAR(100) | | Hashed reset code. |
| reset_expires_at | DATETIME(3) | | Reset code expiry. |
| reset_tries | INT | | Wrong reset tries. |
| created_at | DATETIME(3) | | Account made at. |

### 7.4 sessions

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| token | CHAR(64) | PK | Session number (the sid inside the login token). |
| user_id | VARCHAR(40) | FK | The account (users.id). |
| app | ENUM | | staff or rider app. |
| created_at | DATETIME(3) | | Login time. |
| expires_at | DATETIME(3) | | Ends at. |

### 7.5 payments

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | INT AUTO_INCREMENT | PK | Row number. |
| order_id | VARCHAR(20) | FK | The order. |
| method | VARCHAR(20) | | cash, gcash, maya, bank, card, online. |
| reference | VARCHAR(60) | | Reference number. |
| amount | DECIMAL(10,2) | | Amount. |
| paid_at | DATETIME(3) | | Paid at. |
| recorded_by | VARCHAR(40) | | Who recorded it. |
| refunded_at | DATETIME(3) | | Refunded at. |
| refunded_by | VARCHAR(40) | | Who refunded it. |
| removed_at | DATETIME(3) | | Removed (entered by mistake) at; kept on record. |
| removed_by | VARCHAR(40) | | Who removed it. |
| handed_in_by | VARCHAR(40) | | Rider who handed in this cash. |

### 7.6 order_status_history

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | INT AUTO_INCREMENT | PK | Row number. |
| order_id | VARCHAR(20) | FK | The order. |
| status | VARCHAR(30) | | Status moved to. |
| at | DATETIME(3) | | When. |
| by_user | VARCHAR(40) | | Who. |
| is_undo | TINYINT(1) | | It was an undo. |
| undid | VARCHAR(30) | | Status undone. |

### 7.7 order_items

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | INT AUTO_INCREMENT | PK | Row number. |
| order_id | VARCHAR(20) | FK | The order. |
| name | VARCHAR(120) | | Kind of clothing. |
| qty | INT | | How many. |

### 7.8 order_bulky_items

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | INT AUTO_INCREMENT | PK | Row number. |
| order_id | VARCHAR(20) | FK | The order. |
| item_id | VARCHAR(40) | | The bulky item (bulky_items.id). |
| label | VARCHAR(80) | | Name as charged. |
| qty | INT | | How many. |
| price | DECIMAL(10,2) | | Price per piece as charged. |

### 7.9 order_texts

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | INT AUTO_INCREMENT | PK | Row number. |
| order_id | VARCHAR(20) | FK | The order. |
| kind | VARCHAR(40) | | Which message. |
| sent_to | VARCHAR(20) | | Number it went to. |
| at | DATETIME(3) | | Sent at. |
| gatewayId (in extra) | JSON | | Message number from the SMS provider. |
| state (in extra) | JSON | | queued, sent, delivered, or failed. |
| notSent (in extra) | JSON | | Why it was not sent. |

### 7.10 trip_issues

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | INT AUTO_INCREMENT | PK | Row number. |
| order_id | VARCHAR(20) | FK | The order. |
| trip | ENUM | | pickup or delivery. |
| reason | VARCHAR(255) | | What went wrong. |
| next_step | VARCHAR(30) | | What to do next. |
| note | VARCHAR(255) | | Rider's note. |
| at | DATETIME(3) | | Reported at. |
| by_user | VARCHAR(40) | | Rider who reported it. |

### 7.11 rider_calls

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | INT AUTO_INCREMENT | PK | Row number. |
| order_id | VARCHAR(20) | FK | The order. |
| at | DATETIME(3) | | Called at. |
| by_user | VARCHAR(40) | | Rider who called. |

### 7.12 settings

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | TINYINT | PK | Always 1 (one shop). |
| shop_name | VARCHAR(120) | | Shop name. |
| shop_phone | VARCHAR(20) | | Shop mobile. |
| shop_address | VARCHAR(255) | | Shop address. |
| ebank_info | VARCHAR(255) | | E-wallet details. |
| pickup_fee | DECIMAL(10,2) | | Current pickup fee. |
| delivery_fee | DECIMAL(10,2) | | Current delivery fee. |
| rush_fee | DECIMAL(10,2) | | Current rush fee. |
| daily_sessions | INT | | Washing slots per day. |
| temp_slots | INT | | Temporary slots per day. |
| unclaimed_after_days | INT | | Days before unclaimed. |

### 7.13 service_prices

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| service_id | VARCHAR(40) | PK | wash_dry or wash_dry_fold. |
| price | DECIMAL(10,2) | | Current price per session. |

### 7.14 bulky_items

\small
\widths 26,18,10,46

| Column | Type | Key | Meaning |
|---|---|---|---|
| id | VARCHAR(40) | PK | Item (comforter, blanket …). |
| label | VARCHAR(80) | | Current name. |
| price | DECIMAL(10,2) | | Current price per piece. |
| sort_order | INT | | Order in the list. |

## 8. Completeness Check: where each data item went

Every data item from Section 2 is listed with the table and column where it is now. Items marked "not stored" are found through a key instead of being written twice.

### 8.1 Order slip items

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

### 8.2 Shop book items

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

## 9. Values that are not stored, and values kept on purpose

**Calculated, never stored.** Storing a value that can be calculated from other columns would break 3NF (it would depend on those columns, not on the key), and it could go out of date. These are always calculated when needed:

\widths 30,70

| Value | Calculated from |
|---|---|
| Order total | orders.kg, orders.rate_*, order_bulky_items, orders.rush |
| Paid or unpaid, balance | The total and the current payment in payments (removed_at is empty) |
| Overdue | orders.promised_at and the status |
| Unclaimed | orders.ready_at and settings.unclaimed_after_days |
| Slots used and left per day | orders (wash day, kg, bulky items, overflow_slots) and settings.daily_sessions, settings.temp_slots |
| Names of staff and riders on an order | users.name through the account id |

**Kept on purpose: the price on the day of the order.** orders.rate_session_price, rate_pickup_fee, rate_delivery_fee, rate_rush_fee, and order_bulky_items.label and price look like copies of the price list, but they are not the same fact. The price list says what the shop charges **today**; these columns say what **this order** was charged. They depend on the order (or the order's item row), not on the service or item, so they follow 3NF. Because of them, changing a price in Settings never changes an old customer's bill or receipt.

**Kept on purpose: addresses on the order.** orders.pickup_address and delivery_address can differ from the customer's home address (the laundry may be picked up at work). They describe this order, so they depend on the order.

**Kept on purpose: who weighed it.** orders.weighed_by (staff or rider) records where the weighing happened at that moment, so it stays correct even if the account's role changes later.
