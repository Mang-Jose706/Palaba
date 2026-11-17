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

Palaba uses a Client-Server and Layered style with Hub-and-Spoke integration. The Owner/Staff web app, the Rider mobile web pages, and the Customer tracking page all call one REST API hub, which handles login and routing. The hub passes each request to one of five service modules, which read and write one database. When an order or trip changes status, the module publishes an event on an internal event bus. SMS Notification subscribes, adds a job to the SMS outbox queue, and the queue sends it to the Semaphore SMS API and retries failures.

Today (current), the clients are a React app and the "hub" is the mock API in `src/api`. Order Management and Pricing & Payment are in `orders.js` and `utils/pricing.js`, Rider Pickup & Delivery is `rider.js`, and Customer Tracking is `getOrderByTrackingCode`. SMS Notification is `sms.js`, which only logs texts to the console. Data is kept in browser localStorage. The Node.js + Express hub, MySQL, event bus, outbox queue, and Semaphore are planned.

## 2. Integration Patterns Used

| Pattern | Where Used | Why |
|---|---|---|
| Request-Response | Clients to the REST API, for example GET /api/orders and POST /api/orders. | Each action gets an answer or an error message at once. |
| Hub-and-Spoke | The REST API in front of the five service modules. Today `src/api/index.js` is the single import. | One entry point for login and rules. Clients never touch the database or Semaphore. |
| Publish-Subscribe | A status change publishes an event and SMS Notification subscribes (planned). Today, `subscribe` in `store.js` refreshes open screens after every change. | Order Management does not need to know about SMS. Other subscribers can be added later. |
| Message Queuing | SMS outbox queue to Semaphore, with retry (planned). | A slow or failed send does not block staff, and the text is tried again. |

| Component | Architecture / Pattern | Justification |
|---|---|---|
| Web app and tracking page | Client-Server | One browser app for every user, and no install for customers. |
| REST API | Hub-and-Spoke, Layered | Business rules (pricing, full payment, cancel) live in one place. |
| Service modules | Layered modules | Same five names as Deliverable 1, so each can change on its own. |
| Notification | Publish-Subscribe and Message Queuing | Texts are sent only when the customer must act, and failures are retried. |
| Database | One central MySQL (planned) | Ends the notebook, chat, and memory problem. |

## 3. Data Flow Diagram (Level 1)

Figure 2 shows the Level 1 data flow: external entities are rectangles, the six processes are rounded boxes, and open rectangles D1 to D6 are data stores. Status events from 1.0 and 3.0 reach 5.0, which sends texts through the outbox to Semaphore. Today a payment is saved inside the order record, and D6 and Semaphore are planned (dashed).

\landscape

![Level 1 data flow diagram](diagrams/dfd-level1.png){w=8.4}

Figure 2. Level 1 data flow diagram of Palaba.

\portrait

## 4. Data Flow Table

\small

| # | Source | Destination | Data Type | Integration Method | Frequency |
|---|---|---|---|---|---|
| 1 | Owner, Staff, Rider | API (6.0) | Login: username, password, app (JSON) | REST: POST /api/auth/login | Each sign-in |
| 2 | Staff | API (1.0) | New order: customer, service, kg, payment option (JSON) | REST: POST /api/orders | Each order |
| 3 | Rider | API (3.0) | Door weight, bags, payment method (JSON) | REST (pickup trip) | Each home pickup |
| 4 | Manage Orders (1.0) | Price & Payment (2.0) | Weight, service, rates; returns price total | Function call inside the API | Each order or weighing |
| 5 | Staff, Rider | API (2.0) | Payment method and reference; full amount only | REST: POST /api/orders/{id}/payments | Once per order |
| 6 | Manage Orders, Rider | SMS Notification (5.0) | Status event: order id, from, to (JSON) | Publish-subscribe (planned) | Each status change |
| 7 | SMS Notification | SMS outbox (D6), then Semaphore | SMS job: number, message | Message queue, then HTTPS POST (planned) | Each text that is needed and switched on |
| 8 | Semaphore | SMS Notification | Delivery result: Queued, Pending, Sent, Failed | HTTPS response, retry if failed (planned) | Each text |
| 9 | Customer | API (4.0) | Tracking code | REST: GET /api/track/{code} | When the customer opens the link |
| 10 | API (4.0) | Customer | Public order view (JSON, no phone numbers) | REST response | Same request |
| 11 | Owner | API (6.0) | Prices, fees, text switches (JSON) | REST: PATCH /api/settings | Occasionally |
| 12 | Service modules | Database (D1 to D6) | Order, customer, payment, user, and settings records | SQL (planned); today localStorage | Every change |

## 5. Process Flow Diagrams

![Drop-off order flow](diagrams/flow-dropoff.png){w=5.6}

Figure 3. Drop-off order flow.

A drop-off order starts as Received, because staff weigh the laundry at the counter and the system computes the price. The order can be cancelled only before washing starts. Release needs full payment, so unpaid orders are paid first.

![Home pickup and delivery flow](diagrams/flow-pickup.png){w=5.2}

Figure 4. Home pickup and delivery flow.

Staff book the pickup and the customer gets a Pickup scheduled text. The payment option decides who weighs. At the door, the rider's weight is final. After weighing, staff weigh at the shop. On delivery, the rider may weigh at the door. A delivery can be marked Delivered only when the order is paid.

![Notification flow](diagrams/flow-notification.png){w=5.2}

Figure 5. Notification flow. Dashed boxes are planned.

When a status changes, the system checks whether that event needs a text and whether the text is switched on in Settings. If both are yes, a job goes to the outbox and is sent to Semaphore. A failed send is retried until retries run out, then marked failed. Today the app only logs the text.

## 6. Wireframes

The screens below are screenshots of the built app with sample data (sample names and fake mobile numbers).

\col1 4500

| | |
|---|---|
| ![Login screen](wireframes/01-login.png){w=3.0} | **Screen Name:** Login<br>**Purpose:** Let the owner, staff, and riders sign in.<br>**Key Elements:** Staff / Owner and Rider tabs; username and password; Forgot password link; Log in button; Sign up link.<br>**User Actions:** Pick a tab, enter credentials, log in.<br>**Data Displayed:** Labels and error messages only, for example "Wrong username or password". |

\col1 4500

| | |
|---|---|
| ![Dashboard screen](wireframes/02-dashboard.png){w=3.0} | **Screen Name:** Dashboard (tabbed order list)<br>**Purpose:** Show today's work and one next step per order.<br>**Key Elements:** Four summary cards; tabs To start, Processing, Ready, On the way; order rows with one action button; search box; New order button.<br>**User Actions:** Switch tabs, search, press the next-step button (for example Start washing).<br>**Data Displayed:** Today's orders, unclaimed orders, kilos washed, amount collected; per order: name, order number, service, weight, Paid or Unpaid label. |

\col1 4500

| | |
|---|---|
| ![New order screen](wireframes/03-new-order.png){w=3.0} | **Screen Name:** New order (data entry)<br>**Purpose:** Record a drop-off or home pickup order.<br>**Key Elements:** Drop-off / Home pickup switch; customer name and mobile; service cards; weight field; payment choice; order summary.<br>**User Actions:** Enter customer, pick service, enter weight, choose when to pay, create the order.<br>**Data Displayed:** Saved customers; sample prices ₱140 and ₱175 per session (sample values); price in the summary once weighed. |

\col1 3200

| | |
|---|---|
| ![Customer tracking screen](wireframes/04-tracking.png){w=1.9} | **Screen Name:** Customer tracking page (view)<br>**Purpose:** Let a customer follow an order with no login.<br>**Key Elements:** Status steps; price lines; amount due; shop name and address; Call the shop button.<br>**User Actions:** Read the status and call the shop.<br>**Data Displayed:** First name, order number, status steps (no times), service price, fees, payment state, rider's first name. |

## 7. Sample API Endpoints

Endpoints are planned (Express). Each maps to a function that exists now in `src/api`: 1 = signIn, 2 = listOrders, 3 = createOrder, 4 = changeStatus, 5 = recordPayment, 6 = getOrderByTrackingCode, 7 = updateSettings.

\small

| # | Method | Endpoint | Description | Request | Response |
|---|---|---|---|---|---|
| 1 | POST | /api/auth/login | Sign in as owner, staff, or rider | JSON: username, password, app | 200 user (no password) |
| 2 | GET | /api/orders?status= | List orders (filters: status, type, search) | Query string | 200 orders with customer, price |
| 3 | POST | /api/orders | Create a drop-off or home pickup order | JSON order | 201 order |
| 4 | PATCH | /api/orders/{id}/status | Move an order to a new status | JSON: to | 200 order |
| 5 | POST | /api/orders/{id}/payments | Record the full payment | JSON: method, reference | 201 order with payment |
| 6 | GET | /api/track/{code} | Public tracking view, no login | Path: code | 200 limited order view |
| 7 | PATCH | /api/settings | Owner changes prices, fees, text switches | JSON: fields to change | 200 settings |

### POST /api/orders

Headers (the token is planned; today the session is stored in the browser):

```
Content-Type: application/json
Authorization: Bearer <token>
```

Request body:

```json
{
  "type": "drop_off",
  "customer": { "name": "Juan Dela Cruz", "mobile": "09170000001" },
  "service": "wash_dry_fold",
  "kg": 10,
  "bags": 2,
  "returnMethod": "shop_pickup",
  "paymentOption": "pay_at_pickup",
  "notes": ""
}
```

Success, 201 Created (trimmed):

```json
{
  "id": "LT-1054", "trackingCode": "x7k2mq",
  "status": "received", "kg": 10, "weighedBy": "staff",
  "payment": null,
  "price": { "billableKg": 10, "sessions": 2, "laundry": 250,
             "fees": 0, "total": 250 }
}
```

Error, 400 Bad Request (a payment option the order does not allow):

```json
{ "error": "Choose when the customer will pay" }
```

### PATCH /api/orders/{id}/status

Headers are the same as above. Request body:

```json
{ "to": "claimed" }
```

Success, 200 OK (trimmed):

```json
{
  "id": "LT-1054", "status": "claimed",
  "payment": { "method": "cash", "amount": 250 },
  "history": [ { "status": "claimed", "at": "2026-11-17T10:30:00+08:00" } ]
}
```

Error, 409 Conflict (the order is not paid):

```json
{ "error": "This order must be paid in full first." }
```

## 8. Sample Message Formats

Example 1: the internal event published on a status change (planned). The customer's mobile number is not in the event; SMS Notification looks it up by customerId.

```json
{
  "eventType": "order.status_changed",
  "eventId": "evt-0001",
  "timestamp": "2026-11-17T10:30:00+08:00",
  "source": "order-management",
  "data": {
    "orderId": "LT-1054", "trackingCode": "x7k2mq",
    "from": "in_progress", "to": "ready",
    "type": "drop_off", "returnMethod": "shop_pickup",
    "paymentOption": "pay_at_pickup", "paid": false,
    "amountDue": 250, "customerId": "c-0001"
  }
}
```

Example 2: the SMS outbox job (planned), and the request sent to Semaphore. The message follows the "Ready for pickup" text in `sms.js`. The sample shop name and link are made up.

```json
{
  "jobId": "job-0001", "orderId": "LT-1054",
  "kind": "ready_for_pickup", "status": "queued", "attempts": 0,
  "to": "09170000001",
  "message": "Palaba Laundry: Your laundry LT-1054 is ready for pickup. Amount due: ₱250. Track: https://palaba.example/t/x7k2mq"
}
```

```
POST https://api.semaphore.co/api/v4/messages
apikey=YOUR_API_KEY
number=09170000001
message=Palaba Laundry: Your laundry LT-1054 is ready for pickup. ...
sendername=[TO CONFIRM: registered sender name]
```

Semaphore answers with a message record whose status is Queued, Pending, Sent, Failed, or Refunded. Palaba would keep the job as sent only when the result is not Failed.

Example 3: the same event in XML.

```
<orderEvent type="order.status_changed" id="evt-0001"
            timestamp="2026-11-17T10:30:00+08:00" source="order-management">
  <orderId>LT-1054</orderId>
  <from>in_progress</from>
  <to>ready</to>
  <paid>false</paid>
  <amountDue>250</amountDue>
</orderEvent>
```
