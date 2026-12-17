# Palaba: ERD Validation Report

Date: December 17, 2026. Investigation only: no code, schema, or documents were changed.

## Sources used as evidence

- **Schema:** `server/db/schema.sql` (14 tables), `server/db/repository.js` (`migrate()`), `server/db/mapping.js` (object ⇄ row codecs, `extra` JSON column)
- **ERD:** `scripts/build-erd.mjs` → `docs/sia101/diagrams/erd.svg/png` (all columns; Final Document Figure 5) and `erd-slide.svg/png` (key columns only; defense deck slide 6)
- **Final PPT:** `docs/sia101/Final PPT.pptx` (13 slides, the **Phase 1** deck of Nov 19). It has **no ERD slide**. Slide 4 (architecture) shows the database as "Now: browser localStorage · Planned: MySQL"; slide 6 (DFD) shows **D6 SMS Outbox (planned)** and an event bus.
- **Data:** `src/data/mock.js`, `src/test/sampleData.js`
- **API (reads/writes):** `src/api/orders.js`, `customers.js`, `staff.js`, `settings.js`, `rider.js`, `sms.js`, `online.js`, `reports.js`; routes in `server/app.js`
- **Rules:** `src/utils/pricing.js`, `orderRules.js`, `capacity.js`, `location.js`, `payments.js`
- **Screens:** `src/pages/NewOrder.jsx`, `Settings.jsx`, `rider/Pickup.jsx`, `src/dialogs/RecordPaymentDialog.jsx`, `EditOrderDialog.jsx`, `WeighPickupOrderDialog.jsx`, `MarkClaimedDialog.jsx`

A script compared every column of `schema.sql` with the full ERD: **no column is missing from the full ERD**. The slide ERD shows key columns only, by design. The gaps below are about links, rules, and meaning, not missing columns.

## Summary

| # | Issue | Status | Evidence | Recommended fix |
|---|---|---|---|---|
| 1 | Price snapshot | NOT AN ISSUE | `createOrder` saves `rates: ratesFromSettings(...)` (orders.js:445) → `rate_session_price`, `rate_pickup_fee`, `rate_delivery_fee`, `rate_rush_fee`; `orderPrice`/`orderTotal` (pricing.js:128+) read `order.rates`, never current Settings. The total is calculated, not stored. Old orders keep their prices. | None. Optionally show `rate_*` on the slide ERD. |
| 2 | Address | NOT AN ISSUE | Home: `customers.address/landmark`. Per order: `orders.pickup_address/landmark` (`pickup.*`), `delivery_address/landmark` (`deliveryTo`, orders.js:460). Pin: `customers.pin_*` (one per customer). | Slide ERD shows only the pin; add the address columns or a note. |
| 3 | Pickup schedule | NOT AN ISSUE | `orders.pickup_date` (date only, no time by design: the rider works the day's list). `wash_date` = planned washing day of a drop-off. `promised_at` = delivery day. | Slide ERD lacks `pickup_date` (ERD ONLY): add it. |
| 4 | Payment reference | **CONFIRMED** | `payments.reference` and `recorded_by` exist. But `recordPayment()` (orders.js:583) does **not** require a reference for GCash/Maya/bank; only the screens do (`RecordPaymentDialog.jsx:27`, `NewOrder.jsx:293`). A direct API call can save an e-wallet payment with no reference. | In `recordPayment()`: `if (method !== 'cash' && method !== 'online' && !reference.trim()) throw …`, plus a test. |
| 5 | Riders | ERD ONLY | One `orders.rider_id`; it can be changed for the delivery (`updateOrder`, orders.js:654, `canChangeRider`). Who picked up / delivered is kept in `order_status_history.by_user` (`changeStatus(..., { by: riderId })`, rider.js:100). | Show `order_status_history.by_user` → `users` (FK*) in the ERD. No schema change. |
| 6 | User approval | **CONFIRMED** (dead field) | No self sign-up for staff/riders: `signUp()` only creates the first owner (staff.js:139, "Sign-up is closed"). The owner creates accounts with `addUser()`. `users.active` = active/disabled. `users.pending` is **never set to true** anywhere. | Drop `pending` (schema, mapping, ERD, data dictionary), or label it "reserved". |
| 7 | Settings | NOT AN ISSUE | `settings.shop_name/shop_phone/shop_address/ebank_info` (`ebankInfo` goes in the amount text), fees, `daily_sessions`, `temp_slots`; prices in `service_prices`. Text on/off switches **don't exist**: the texts sent are fixed in code (`SYSTEM_TEXTS`, sms.js:129). | None. |
| 8 | Service names | ERD ONLY | Labels live in code: `SERVICES` (pricing.js:14, "Wash & dry", "Wash, dry & fold"). `service_prices` stores only `service_id` + `price`. | Either add `service_prices.label`, or note in the ERD "labels in code". |
| 9 | SMS outbox | **CONFIRMED** (partly) | `order_texts`: `kind`, `sent_to`, `at` as columns; `state` (queued/sent/delivered/failed), `gatewayId`, `notSent` reason kept in **`extra` JSON** (sms.js:272–285). **Message text is not stored.** No attempt count: each Send again adds a new row (`resendOrderText`, sms.js:301). Phase 1 DFD (Final PPT slide 6) shows "D6 SMS Outbox (planned)"; the current DFD shows D6 Texts. | Promote `state`, `gateway_id`, `not_sent` to real columns and add `message TEXT`; show them in the ERD. Rename D6 consistently. |
| 10 | Missing foreign keys | ERD ONLY | `payments.handed_in_by/recorded_by/refunded_by/removed_by`, `order_status_history.by_user`, `trip_issues.by_user`, `rider_calls.by_user`, `orders.weighed_by_id/rider_cash_by` → users; `orders.service` → service_prices; `order_bulky_items.item_id` → bulky_items. None has a MySQL FK; on purpose, since `deleteUser()` (staff.js:179) removes accounts but old records keep the id, and order rows keep the bulky label/price. | Don't add DB FKs. Mark them **FK\*** (app-checked) with dashed lines in the ERD, like `rider_id`. |
| 11 | Status types | NOT AN ISSUE | `STATUSES` (orderRules.js:7) = 9: pickup_scheduled, picked_up, received, in_progress, ready, out_for_delivery, claimed, delivered, cancelled. `orders.status` is ENUM(9). History rows are written only by `changeStatus`/`undoLastStatus` with the same values; the column is VARCHAR(30). | Optional: make `order_status_history.status` the same ENUM. |
| 12 | payment_option | NOT AN ISSUE (optional) | Values: `pay_now`, `pay_at_pickup` (drop-off), `after_weighing` (home pickup) in `PAYMENT_OPTIONS` (orderRules.js:24), checked by `paymentOptionsFor()`; legacy `at_the_door`, `on_delivery` may exist on old orders. Column is VARCHAR(30). | Optional ENUM listing all 5 values (legacy included). |
| 13 | rider_cash_amount | NOT AN ISSUE | Cash the rider collected at the door, still with the rider (`cashWithRider`, payments.js:8). It becomes a `payments` row when staff record it (`recordPayment` sets `handedInBy` and `riderCash.handedInAt`). Not redundant: it's the "money in transit" record. | Add a one-line note in the ERD/data dictionary. |
| 14 | customers.mobile | ERD ONLY | Code keeps one customer per number: `createCustomer` / `updateCustomer` throw "already exists" (customers.js:67, 113); `createOrder` reuses by number (orders.js:420); `findCustomerByMobile`. The DB has only an INDEX, not UNIQUE. | Make it `UNIQUE` (after checking for duplicates) and mark it UQ in the ERD. |
| 15 | temp_slots | NOT AN ISSUE | `settings.daily_sessions` = slots per day; `settings.temp_slots` = temporary slot limit, the same for **every** day; `orders.wash_date` (or `pickup_date`) = the day; `orders.overflow_slots` = this order's slots in that day's temporary slot, held on the next day (capacity.js `slotsFor`, `overflowFor`; orders.js `checkSlots`). | Add a short note on the ERD. |
| 16 | trip_issues / rider_calls | ERD ONLY | Both store `by_user` (rider.js:76 `{ at, by: riderId }`). The slide ERD omits `by_user`. | Show `by_user` (FK* → users). |
| 17 | pinned_by | NOT AN ISSUE | `customer`, `rider`, or `staff` (location.js:38, 64). | None. |
| 18 | bags | NOT AN ISSUE | Still used: rider enters bags at pickup (`completePickup`, rider/Pickup.jsx), and the weigh, edit and claim dialogs. | None. |
| 19 | kg | NOT AN ISSUE | Weight typed to 0.1 kg and stored as entered; billing rounds **up** to a whole kg (`roundKg`, pricing.js:43). DECIMAL(8,3) is more than needed but harmless. | Optional: DECIMAL(6,1). |
| 20 | One active payment | ERD ONLY | `order.payment` is one object; `canRecordPayment()` (orderRules.js:118) refuses a second. `undoPayment()` moves it to `removedPayments` with `removed_at/removed_by` (kept, not deleted); a refund sets `refunded_at/by` (kept). The DB has no rule; the app enforces it. | Note on the ERD: "at most one payment with removed_at empty". |
| 21 | bulky_items link | ERD ONLY | `order_bulky_items.item_id` has no FK; the row keeps `label` and `price` as charged. `bulkyTotal(order.bulky)` reads them, so deleting an item from the menu never changes old orders. The ERD draws **no line** between `bulky_items` and `order_bulky_items`. | Add a dashed FK* line (item_id → bulky_items.id). |

## Fix first

CONFIRMED issues that break a business rule or can lose data:

1. **#4 Payment reference not enforced by the API.** Rule: "an e-wallet payment needs its reference". Only the screens check it, so a payment could be saved without one.
2. **#9 Text message not stored.** What was actually sent can't be shown later, and the delivery state is hidden in `extra` instead of real columns.
3. **#6 `users.pending` never used.** No data loss, but a dead column in the ERD and data dictionary invites questions.

Recommended, because the code relies on them but the database doesn't guarantee them: **#14** (UNIQUE mobile) and **#20** (one active payment).

## ERD changes needed (so the diagram matches the code)

1. Mark app-checked links as **FK\*** with dashed lines (#10, #16, #5):
   - **To users:** `payments.recorded_by`, `refunded_by`, `removed_by`, `handed_in_by`; `order_status_history.by_user`; `trip_issues.by_user`; `rider_calls.by_user`; `orders.weighed_by_id`, `rider_cash_by`.
   - **To the price lists:** `orders.service` → `service_prices`; `order_bulky_items.item_id` → `bulky_items`, with a line between the two tables (#21).
2. Mark `customers.mobile` **UQ** (#14), once the DB constraint is added.
3. Slide ERD: add `orders.pickup_date`, the address columns, and `by_user` on `trip_issues`/`rider_calls` (#2, #3, #16).
4. `order_texts`: show `state`, `gateway_id`, `not_sent` (and `message`, if added) (#9).
5. Notes on the ERD: "at most one active payment per order" (#20); "service names are in code" (#8); "temp_slots and overflow_slots: temporary slot" (#15); "rider_cash_*: cash still with the rider" (#13).
6. Remove `users.pending` if dropped (#6).

## Other mismatches found

- **Final PPT.pptx is the Phase 1 deck** and contradicts the current system: database "browser localStorage", MySQL and Semaphore "planned", an event bus and SMS outbox queue that were never built (Redis/RabbitMQ not implemented). If it's shown at the defense, it should be labeled Phase 1, or the defense deck used instead.
- **`extra` JSON contents aren't documented in the ERD:**
  - **orders:** `onlineCheckout`, `onlinePaymentIssue`, `attentionDismissed`, `attentionDismissedBy`
  - **order_texts:** `state`, `gatewayId`, `notSent`, `stateAt`
  - **customers:** `updatedAt`, `updatedBy`
- **`sessions.token` holds the session id (sid)**, not the login token itself; the name can mislead (`server/sessions.js`).
- **Payment method `card`** exists in code (`ALL_METHODS`, for PayMongo card payments) but the data dictionary lists only cash, gcash, maya, bank, online.
- **`settings` → `service_prices` is drawn as a relationship** ("price list"), but there is no key between them; it's a grouping, not a link.
