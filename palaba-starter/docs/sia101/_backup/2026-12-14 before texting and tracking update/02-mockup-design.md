**PALABA**

**Mockup System Design**

Deliverable 2 – SIA 101 Mini-Capstone

| | |
|---|---|
| System | Palaba |
| Group | [__] |
| Members | [NAME 1], [NAME 2], [NAME 3], [NAME 4] |
| Course | SIA 101 – System Integration and Architecture 1 |
| Instructor | [__] |
| Date | [__] |

\newpage

## 1. Architecture Diagram

![Architecture of Palaba](diagrams/architecture.png)

Figure 1. Palaba architecture. Solid borders are built; dashed borders are planned.

Palaba uses a Client-Server and Layered style with Hub-and-Spoke integration. Read Figure 1 from top to bottom, one layer at a time.

1. **Clients.** Three clients use Palaba: the Owner / Staff web app (create orders, weigh, record payment, release), the Rider mobile web (pickups and deliveries, and payment on delivery), and the Customer tracking page (a public link on the claim slip, with no login). All three are part of one React app, which is built.
2. **REST API hub.** Every client sends its request to one hub over HTTPS REST. The hub checks the login, applies the business rules (price, full payment before release, cancel only before washing), and routes the request to the right module. This is the Request-Response and Hub-and-Spoke part: the clients never touch the database or Semaphore. Today the hub is the mock API in `src/api`; Node.js with Express is planned.
3. **Service modules.** Order Management creates orders and changes their status. Pricing & Payment computes the price and records full payment. Rider Pickup & Delivery lists trips and takes payment on delivery. Customer Tracking gives the read-only public view of an order. SMS Notification builds the text for each status change.
4. **Central database.** All modules read and write the same data, so every user sees one record and one status per order. Today this is the browser's localStorage; MySQL is planned.
5. **Event bus (planned).** When an order changes status, Order Management or the rider module publishes a status event. SMS Notification subscribes to it, so Order Management does not need to know anything about texts.
6. **SMS outbox and Semaphore (planned).** SMS Notification adds each text to a queue, the SMS outbox. The outbox sends the text to Semaphore over HTTPS and waits for the delivery result. A failed send is tried again.

*Example.* Staff press "Mark ready" on an order. (1) The staff web app sends PATCH /api/orders/{id}/status to the hub. (2) The hub checks the rules and passes the request to Order Management, which saves the new status in the database and replies with the updated order. (3) Order Management publishes a status event on the event bus. (4) SMS Notification receives the event and puts the "Ready for pickup" text in the outbox. (5) The outbox sends the text to Semaphore, and retries if the send fails. Steps 3 to 5 are planned; today the text is only logged.

In Figure 1, a solid border means the part exists in the prototype now, and a dashed border means it is planned.

## 2. Integration Patterns Used

\widths 20,40,40

| Pattern | Where Used | Why |
|---|---|---|
| Request-Response | Clients to the REST API, for example GET /api/orders and POST /api/orders. | Each action gets an answer or an error message at once. |
| Hub-and-Spoke | The REST API in front of the five service modules. Today `src/api/index.js` is the single import. | One entry point for login and rules. Clients never touch the database or Semaphore. |
| Publish-Subscribe | A status change publishes an event and SMS Notification subscribes (planned). Today, `subscribe` in `store.js` refreshes open screens after every change. | Order Management does not need to know about SMS. Other subscribers can be added later. |
| Message Queuing | SMS outbox queue to Semaphore, with retry (planned). | A slow or failed send does not block staff, and the text is tried again. |

\widths 20,30,50

| Component | Architecture / Pattern | Justification |
|---|---|---|
| Overall system | Client-Server and Layered, with Hub-and-Spoke integration | One REST API hub keeps the rules (pricing, full payment, cancel) in one place and hides the database and Semaphore from the clients. |
| Process 1: Drop-off order | Request-Response | Staff need an answer at once when they create, weigh, and release an order. |
| Process 2: Home pickup and delivery | Request-Response, with Publish-Subscribe for texts | The rider gets an immediate reply at each trip step, and each status change can trigger a text. |
| Process 3: Notification | Publish-Subscribe and Message Queuing | Texts go out only when the customer must act, and failed sends are retried. |

## 3. Data Flow Diagram (Level 1)

Figure 2 shows the Level 1 data flow diagram. It has four kinds of items:

- **External entities** (rectangles) are the people and systems outside Palaba: the Owner, Staff, Rider, Customer, and Semaphore.
- **Processes** (rounded boxes with a number) are what the system does. 1.0 Manage Orders creates orders and changes their status, and gives staff the order list and claim slip. 2.0 Compute Price & Record Payment works out the price from the weight, service, and rates, and saves the full payment. 3.0 Handle Pickup & Delivery gives the rider the trips for today and takes the pickup result, bags, and payment on delivery. 4.0 Track Order gives the customer the public order view. 5.0 Send Notifications turns status events into texts. 6.0 Manage Settings & Accounts handles login, prices, fees, e-wallet details, and the staff and rider accounts.
- **Data stores** (open rectangles) are where the data is kept: D1 Orders, D2 Customers, D3 Payments, D4 Users (staff and riders), D5 Settings, and D6 SMS Outbox.
- **Data flows** (arrows) carry the data named on them. Dashed boxes are planned.

Three examples show how the flows work together.

1. **A new order.** Staff send the new order to 1.0. It saves the customer in D2 and the order in D1, asks 2.0 for the price from the weight, service, and rates, and gets back the price total and whether it is paid. Staff get the order list and claim slip.
2. **A payment.** The payment comes from Staff through 1.0, or from the Rider on delivery through 3.0. Process 2.0 records the full amount and saves it in D3. It reads the prices and fees from D5 (Settings), which the Owner sets through 6.0.
3. **A status change and a text.** When 1.0 or 3.0 changes a status, it sends a status event to 5.0. Process 5.0 saves an SMS job in D6, sends the message (number and text) to Semaphore, and receives the delivery result. The customer can see the same status at any time through 4.0, which reads D1.

Today a payment is saved inside the order record, and D6 and Semaphore are planned (dashed).

\landscape

![Level 1 data flow diagram](diagrams/dfd-level1.png){w=9.69}

Figure 2. Level 1 data flow diagram of Palaba.

## 4. Data Flow Table

\small

\widths 5,15,15,25,22,18

| # | Source | Destination | Data Type | Integration Method | Frequency |
|---|---|---|---|---|---|
| 1 | Owner, Staff, Rider | API (6.0) | Login: username, password, app (JSON) | REST: POST /api/auth/login | Each sign-in |
| 2 | Staff | API (1.0) | New order: customer, service, kg, payment option (JSON) | REST: POST /api/orders | Each order |
| 3 | Rider | API (3.0) | Bags and note (pickup); payment method and reference (delivery) (JSON) | REST (pickup and delivery trips) | Each home pickup and delivery |
| 4 | Manage Orders (1.0) | Price & Payment (2.0) | Weight, service, rates; returns price total | Function call inside the API | Each order or weighing |
| 5 | Staff, Rider | API (2.0) | Payment method and reference (required for GCash and Maya); full amount only | REST: POST /api/orders/{id}/payments | Once per order |
| 6 | Manage Orders, Rider | SMS Notification (5.0) | Status event: order id, from, to (JSON) | Publish-subscribe (planned) | Each status change |
| 7 | SMS Notification | SMS Outbox (D6), then Semaphore | SMS job: number, message | Message queue, then HTTPS POST (planned) | Each text the system sends |
| 8 | Semaphore | SMS Notification | Delivery result: Queued, Pending, Sent, Failed | HTTPS response, retry if failed (planned) | Each text |
| 9 | Customer | API (4.0) | Tracking code | REST: GET /api/track/{code} | When the customer opens the link |
| 10 | API (4.0) | Customer | Public order view (JSON, no phone numbers) | REST response | Same request |
| 11 | Owner | API (6.0) | Prices, fees, shop and e-wallet details (JSON) | REST: PATCH /api/settings | Occasionally |
| 12 | Service modules | Database (D1 to D6) | Order, customer, payment, user, settings, and SMS job records | SQL (planned); today localStorage | Every change |

\portrait

## 5. Process Flow Diagrams

![Drop-off order flow](diagrams/flow-dropoff.png){w=5.75}

Figure 3. Drop-off order flow.

A drop-off order starts as Received because staff weigh the laundry at the counter. The customer can choose to collect it at the shop or have it delivered home; a delivered order needs an address and a rider and adds the delivery fee, and the rider collects payment on arrival. It can be cancelled only before washing starts, and it is released or delivered only when fully paid.

![Home pickup and delivery flow](diagrams/flow-pickup.png){w=5.75}

Figure 4. Home pickup and delivery flow.

The rider only picks up the laundry and never weighs. Staff weigh it at the shop and set the price, and the customer is texted the amount with the shop e-wallet details. The customer pays by e-wallet, or pays the rider on delivery in cash, or by GCash or Maya with a reference number. A delivery is marked Delivered only when the order is paid.

![Notification flow](diagrams/flow-notification.png){w=5.75}

Figure 5. Notification flow. Dashed boxes are planned.

A status change sends a text only if that event needs one. The system always sends the four texts that need the customer to act. The job goes through the outbox to Semaphore and is retried if the send fails. Today the app only logs the text.

## 6. Wireframes

Screenshots of the built app with sample data (made-up names and mobile numbers).

\small

\widths 50,50

| | |
|---|---|
| ![Login screen](wireframes/01-login.png){w=2.4}<br>**Screen Name:** Login<br>**Purpose:** Let the owner, staff, and riders sign in.<br>**Key Elements:**<br>1. Staff / Owner and Rider tabs<br>2. Username and password fields<br>3. Log in button, with Forgot password and Sign up links<br>**User Actions:**<br>- Pick a tab and enter credentials<br>- Log in, or open Forgot password<br>**Data Displayed:**<br>- Labels only<br>- Errors such as "Wrong username or password" | ![Dashboard screen](wireframes/02-dashboard.png){w=2.4}<br>**Screen Name:** Dashboard (tabbed order list)<br>**Purpose:** Show today's work and one next step per order.<br>**Key Elements:**<br>1. Four summary cards<br>2. Tabs: To weigh, To start, Processing, Ready, On the way<br>3. Order rows with one action button (plus search and New order)<br>**User Actions:**<br>- Switch tabs or search<br>- Press the next-step button<br>**Data Displayed:**<br>- Today's orders, unclaimed, kilos washed, collected<br>- Per order: name, number, service, weight, Paid or Unpaid |
| ![New order screen](wireframes/03-new-order.png){w=2.4}<br>**Screen Name:** New order (data entry)<br>**Purpose:** Record a drop-off or home pickup order.<br>**Key Elements:**<br>1. Drop-off / Home pickup switch<br>2. Customer, After washing, service, weight<br>3. Payment choice, order summary<br>**User Actions:**<br>- Enter customer, service, weight<br>- Choose payment and create order<br>**Data Displayed:**<br>- Saved customers<br>- Sample prices ₱140 and ₱175 (sample values) | ![Customer tracking screen](wireframes/04-tracking.png){w=1.25}<br>**Screen Name:** Customer tracking page (view)<br>**Purpose:** Let a customer follow an order with no login.<br>**Key Elements:**<br>1. Status steps<br>2. Price and amount due<br>3. Shop contact and Call button<br>**User Actions:**<br>- Read the status<br>- Call the shop<br>**Data Displayed:**<br>- First name, order number, status steps<br>- Price, fees, payment state |

## 7. Sample API Endpoints

These endpoints are planned (Express). Each one maps to a function that exists today in `src/api`.

\small

\widths 4,11,33,21,15,16

| # | Method | Endpoint | Description | Request | Response |
|---|---|---|---|---|---|
| 1 | POST | /api/auth/login | Sign in as owner, staff, or rider | JSON: username, password, app | 200 user (no password) |
| 2 | GET | /api/orders?status= | List orders (filters: status, type, search) | Query string | 200 orders with customer, price |
| 3 | POST | /api/orders | Create a drop-off or home pickup order | JSON order | 201 order |
| 4 | PATCH | /api/orders/{id}/status | Move an order to a new status | JSON: to | 200 order |
| 5 | POST | /api/orders/{id}/payments | Record the full payment | JSON: method, reference | 201 order with payment |
| 6 | GET | /api/track/{code} | Public tracking view, no login | Path: code | 200 limited order view |
| 7 | PATCH | /api/settings | Owner changes prices, fees, shop and e-wallet details | JSON: fields to change | 200 settings |

> Code mapping (`src/api`): 1 signIn, 2 listOrders, 3 createOrder, 4 changeStatus, 5 recordPayment, 6 getOrderByTrackingCode, 7 updateSettings.

### POST /api/orders

> Headers (the token is planned; today the session is kept in the browser):

```
Content-Type: application/json
Authorization: Bearer <token>
```

> Request body:

```json
{"type":"drop_off","customer":{"name":"Juan Dela Cruz","mobile":"09170000001"},
 "service":"wash_dry_fold","kg":10,"bags":2,"returnMethod":"shop_pickup",
 "paymentOption":"pay_at_pickup","notes":""}
```

> Success, 201 Created (trimmed):

```json
{"id":"LT-1054","trackingCode":"x7k2mq","status":"received","kg":10,"payment":null,
 "price":{"billableKg":10,"sessions":2,"laundry":250,"fees":0,"total":250}}
```

> Error, 400 Bad Request (no payment option chosen):

```json
{"error":"Choose when the customer will pay"}
```

### PATCH /api/orders/{id}/status

> Headers as above. Request body:

```json
{"to":"claimed"}
```

> Success, 200 OK (trimmed):

```json
{"id":"LT-1054","status":"claimed","payment":{"method":"cash","amount":250}}
```

> Error, 409 Conflict (the order is not paid):

```json
{"error":"This order must be paid in full first."}
```

## 8. Sample Message Formats

> Example 1: internal event on a status change (planned). The customer's mobile number is not in the event; SMS Notification looks it up by customerId.

```json
{"eventType":"order.status_changed","eventId":"evt-0001",
 "timestamp":"2026-11-17T10:30:00+08:00","source":"order-management",
 "data":{"orderId":"LT-1054","trackingCode":"x7k2mq","from":"in_progress",
 "to":"ready","type":"drop_off","returnMethod":"shop_pickup",
 "paymentOption":"pay_at_pickup","paid":false,"amountDue":250,"customerId":"c-0001"}}
```

> Example 2: SMS outbox job (planned) and the request to Semaphore. The text follows the "Ready for pickup" template in `sms.js`; the shop name and link are made up.

```json
{"jobId":"job-0001","orderId":"LT-1054","kind":"ready_for_pickup",
 "status":"queued","attempts":0,"to":"09170000001",
 "message":"Palaba Laundry: Your laundry LT-1054 is ready for pickup. Amount due: ₱250. Track: https://palaba.example/t/x7k2mq"}
```

```
POST https://api.semaphore.co/api/v4/messages
apikey=YOUR_API_KEY
number=09170000001
message=Palaba Laundry: Your laundry LT-1054 is ready for pickup. Amount due: ₱250. ...
sendername=[TO CONFIRM: registered sender name]
```

> Semaphore replies with a status of Queued, Pending, Sent, Failed, or Refunded. Palaba would mark the job sent unless the status is Failed.

> Example 3: the same event in XML.

```
<?xml version="1.0" encoding="UTF-8"?>
<orderEvent type="order.status_changed" id="evt-0001"
  timestamp="2026-11-17T10:30:00+08:00" source="order-management">
  <orderId>LT-1054</orderId><from>in_progress</from><to>ready</to>
  <paid>false</paid><amountDue>250</amountDue>
</orderEvent>
```
