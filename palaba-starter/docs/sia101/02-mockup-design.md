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

![Architecture of Palaba](diagrams/architecture-phase2.png)

Figure 1. Palaba architecture: three tiers, with outside services below.

Palaba uses a Client-Server and Layered (three-tier) style with Hub-and-Spoke integration. Read Figure 1 from left to right.

1. **Users and devices.** The owner and staff use a laptop at the counter. Riders use their own phones on the road. Customers use their own phones with no login: they scan the QR code on the claim slip, or open the Track page and enter their order number and mobile number.
2. **Presentation tier.** One React web app serves every role. A single log in page sends the owner and staff to the Dashboard and riders to Today's trips. Every call goes to the API with the login token.
3. **Application tier (the hub).** One Express REST API (Node.js) receives every request. It checks the login and the role, applies the business rules (price, full payment before release, cancel only before washing, washing slots), and saves the change. The clients never touch the database or the outside services. This is the Request-Response and Hub-and-Spoke part.
4. **Data tier.** One MySQL database keeps every record, so every user sees one record and one status per order. Each request is saved as one transaction: all of it or nothing.
5. **Outside services.** SMS texts go out through Semaphore in production (a registered business sender) or an Android phone for the demo. Online payment goes through PayMongo. Maps come from OpenStreetMap, and riders get Google Maps directions to the customer's pinned location.

*Example.* Staff press "Mark ready" on an order. (1) The staff web app sends POST /api/orders/{id}/status to the API. (2) The API checks the login and the rules, saves the new status in MySQL, and decides whether this change needs a text (only when the customer must act). (3) It writes the text and hands it to the SMS provider. (4) The reply to staff says what really happened to the text: on its way, sent, or not sent. (5) The server then asks the provider for the text's status every 10 seconds until it is delivered or fails.

## 2. Integration Patterns Used

\widths 20,40,40

| Pattern | Where Used | Why |
|---|---|---|
| Request-Response | Clients to the REST API, for example GET /api/orders and POST /api/orders. | Each action gets an answer or an error message at once. |
| Hub-and-Spoke | The Express API in front of the business modules, the database, and the outside services. | One entry point for login and rules. Clients never touch the database, the SMS provider, or PayMongo. |
| Event-driven texts | A status change triggers the SMS module, which decides from one rule whether a text is needed. | Texts go out only when the customer must act, and the rule lives in one place. |
| Polling for status | The server asks the SMS provider about each text every 10 seconds until it is delivered or fails. Open screens also refresh themselves. | Staff see "Delivered" or "Not sent" without asking, and a failed text shows in Needs attention. |
| Webhook (callback) | PayMongo calls the API when a customer pays online; the call is signed and checked. | The payment is recorded only when PayMongo confirms it. |

\widths 20,30,50

| Component | Architecture / Pattern | Justification |
|---|---|---|
| Overall system | Client-Server and Layered (three tiers), with Hub-and-Spoke integration | One REST API keeps the rules (pricing, full payment, cancel, slots) in one place and hides the database and outside services from the clients. |
| Process 1: Drop-off order | Request-Response | Staff need an answer at once when they create, weigh, and release an order. |
| Process 2: Home pickup and delivery | Request-Response, with event-driven texts | The rider gets an immediate reply at each trip step, and each status change can trigger a text. |
| Process 3: Notification | Event-driven texts and polling for status | Texts go out only when the customer must act; each text is followed until it is delivered, and failures reach staff. |

## 3. Data Flow Diagram (Level 1)

Figure 2 shows the Level 1 data flow diagram. It has four kinds of items:

- **External entities** (rectangles) are the people and systems outside Palaba: the Owner, Staff, Rider, Customer, and the SMS provider (Semaphore, or an Android phone).
- **Processes** (rounded boxes with a number) are what the system does. 1.0 Manage Orders creates orders and changes their status, and gives staff the order list and claim slip. 2.0 Compute Price & Record Payment works out the price from the weight, service, bulky items, and rates, and saves the full payment. 3.0 Handle Pickup & Delivery gives the rider the trips for today and takes the pickup result, bags, cash collected, and the customer's location pin. 4.0 Track Order finds an order from its order number and mobile number, gives the customer the public order view, and saves their location pin. 5.0 Send Notifications turns status changes into texts and follows each one. 6.0 Manage Settings & Accounts handles login, prices, fees, e-wallet details, and the staff and rider accounts.
- **Data stores** (open rectangles) are where the data is kept: D1 Orders, D2 Customers (with the location pin), D3 Payments, D4 Users (staff and riders), D5 Settings, and D6 Texts (each text and its status).
- **Data flows** (arrows) carry the data named on them. Purple arrows are status events.

Three examples show how the flows work together.

1. **A new order.** Staff send the new order to 1.0. It saves the customer in D2 and the order in D1, asks 2.0 for the price from the weight, service, and rates, and gets back the price total and whether it is paid. Staff get the order list and claim slip.
2. **A payment.** Staff record the full payment through 1.0, including cash a rider collected on delivery and handed in. Process 2.0 saves it in D3. It reads the prices and fees from D5 (Settings), which the Owner sets through 6.0.
3. **A status change and a text.** When 1.0 or 3.0 changes a status, 5.0 decides whether the customer must act. If so, it sends the message (number and text) to the SMS provider, saves the text record in D6, and updates it with the delivery status. The customer can see the same status at any time through 4.0, which reads D1.

\landscape

![Level 1 data flow diagram](diagrams/dfd-level1-clear.png){w=8.3}

Figure 2. Level 1 data flow diagram of Palaba.

## 4. Data Flow Table

\small

\widths 5,15,15,25,22,18

| # | Source | Destination | Data Type | Integration Method | Frequency |
|---|---|---|---|---|---|
| 1 | Owner, Staff, Rider | API (6.0) | Login: username or mobile number, password (JSON) | REST: POST /api/auth/login | Each sign-in |
| 2 | Staff | API (1.0) | New order: customer, service, kg, bulky items, payment option (JSON) | REST: POST /api/orders | Each order |
| 3 | Rider | API (3.0) | Bags and note (pickup); cash collected (delivery); customer location pin (JSON) | REST: /api/rider/trips/{id}/… | Each home pickup and delivery |
| 4 | Manage Orders (1.0) | Price & Payment (2.0) | Weight, service, bulky items, rates; returns price total | Function call inside the API | Each order or weighing |
| 5 | Staff | API (2.0) | Payment method and reference (required for GCash and Maya); full amount only | REST: POST /api/orders/{id}/payment | Once per order |
| 6 | Manage Orders, Rider | SMS Notification (5.0) | Status change: order id, from, to | Function call inside the API | Each status change |
| 7 | SMS Notification | SMS provider, then Texts (D6) | Message: number, text; then the text record | HTTPS POST to the provider; SQL | Each text the system sends |
| 8 | SMS provider | SMS Notification | Text status: queued, sent, delivered, failed (with reason) | HTTPS, every 10 s until final | Each text on its way |
| 9 | Customer | API (4.0) | Order number + mobile number, or the tracking code (QR) | REST: POST /api/track/find, GET /api/track/{code} | When the customer checks the order |
| 10 | API (4.0) | Customer | Public order view (JSON, no phone numbers, no coordinates) | REST response | Same request |
| 11 | Owner | API (6.0) | Prices, fees, bulky items, shop and e-wallet details (JSON) | REST: PATCH /api/settings | Occasionally |
| 12 | API (all processes) | MySQL (D1 to D6) | Order, customer, payment, user, settings, and text records | SQL, one transaction per request | Every change |

\portrait

## 5. Process Flow Diagrams

![Drop-off order flow](diagrams/flow-dropoff.png){w=5.75}

Figure 3. Drop-off order flow.

A drop-off order starts as Received because staff weigh the laundry at the counter. The customer can choose to collect it at the shop or have it delivered home; a delivered order needs an address and a rider and adds the delivery fee. It can be cancelled only before washing starts, and it is released or delivered only when fully paid.

![Home pickup and delivery flow](diagrams/flow-pickup.png){w=5.75}

Figure 4. Home pickup and delivery flow.

The rider only picks up the laundry and never weighs; if the customer has no location pin yet, the rider pins it at the door for next time. Staff weigh it at the shop and set the price, and the customer is texted the amount with the shop e-wallet details. The customer pays by e-wallet, online, or in cash to the rider on delivery. Riders never record payments: they confirm the cash they collected, and staff record it when it is handed in.

![Notification flow](diagrams/flow-notification.png){w=5.75}

Figure 5. Notification flow.

A status change sends a text only if the customer must act. The text carries the order number and amount; it carries the tracking link only when Semaphore sends it, because Philippine networks drop texts with links from a regular SIM. Each text is followed until it is delivered. A text that fails, or is still waiting after two minutes, shows in Needs attention, and staff can call the customer or send it again.

## 6. Wireframes

Screenshots of the built app with sample data (made-up names and mobile numbers).

\small

\widths 50,50

| | |
|---|---|
| ![Login screen](wireframes/01-login.png){w=2.4}<br>**Screen Name:** Log in<br>**Purpose:** Let the owner, staff, and riders sign in; send customers to tracking.<br>**Key Elements:**<br>1. One form for every role<br>2. Username or mobile number, and password<br>3. Forgot password, and "Track your order" for customers<br>**User Actions:**<br>- Enter credentials and log in<br>- Open Forgot password or Track your order<br>**Data Displayed:**<br>- Labels only<br>- Errors such as "Wrong username or password" | ![Dashboard screen](wireframes/02-dashboard.png){w=2.4}<br>**Screen Name:** Dashboard (tabbed order list)<br>**Purpose:** Show today's work and one next step per order.<br>**Key Elements:**<br>1. Washing slots left today<br>2. Needs attention bell, search, New order<br>3. Tabs: To weigh, To start, Processing, Ready, On the way<br>**User Actions:**<br>- Switch tabs, search, or open the bell<br>- Press the next-step button<br>**Data Displayed:**<br>- Slots booked and left today<br>- Per order: name, number, service, weight, Paid or Unpaid |
| ![New order screen](wireframes/03-new-order.png){w=2.4}<br>**Screen Name:** New order (step by step)<br>**Purpose:** Record a drop-off or home pickup order.<br>**Key Elements:**<br>1. Steps: Type, Customer, Service, Schedule, Review<br>2. Order type and delivery type<br>3. Next and Back buttons<br>**User Actions:**<br>- Choose the type, then fill each step<br>- Review and create the order<br>**Data Displayed:**<br>- Saved customers, service prices, bulky items<br>- Slots left and the price before saving | ![Customer tracking screen](wireframes/04-tracking.png){w=1.25}<br>**Screen Name:** Customer tracking page (view)<br>**Purpose:** Let a customer follow an order with no login.<br>**Key Elements:**<br>1. Status steps<br>2. Price and amount due<br>3. Shop contact and Call button<br>**User Actions:**<br>- Read the status, pin the location<br>- Pay online or call the shop<br>**Data Displayed:**<br>- First name, order number, status steps<br>- Price, fees, payment state |

## 7. Sample API Endpoints

These endpoints are built in the Express API (`server/app.js`). Each one calls a function in `src/api`, the same code the tests check.

\small

\widths 4,11,33,21,15,16

| # | Method | Endpoint | Description | Request | Response |
|---|---|---|---|---|---|
| 1 | POST | /api/auth/login | Sign in as owner, staff, or rider | JSON: username (or mobile), password | 200 user and token |
| 2 | GET | /api/orders?status= | List orders (filters: status, type, search) | Query string | 200 orders with customer, price |
| 3 | POST | /api/orders | Create a drop-off or home pickup order | JSON order | 200 order |
| 4 | POST | /api/orders/{id}/status | Move an order to a new status | JSON: to | 200 order |
| 5 | POST | /api/orders/{id}/payment | Record the full payment | JSON: method, reference | 200 order with payment |
| 6 | POST | /api/track/find | Find an order by order number and mobile (public) | JSON: orderId, mobile | 200 tracking code |
| 7 | GET | /api/track/{code} | Public tracking view, no login | Path: code | 200 limited order view |
| 8 | PATCH | /api/settings | Owner changes prices, fees, shop and e-wallet details | JSON: fields to change | 200 settings |

> Code mapping (`src/api`): 1 signIn, 2 listOrders, 3 createOrder, 4 changeStatus, 5 recordPayment, 6 findTrackingCode, 7 getOrderByTrackingCode, 8 updateSettings.

### POST /api/orders

> Headers:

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

> Success, 200 OK (trimmed):

```json
{"id":"LT-1054","trackingCode":"x7k2mq","status":"received","kg":10,"payment":null,
 "price":{"billableKg":10,"sessions":2,"laundry":250,"fees":0,"total":250}}
```

> Error, 400 Bad Request (no payment option chosen):

```json
{"error":"Choose when the customer will pay"}
```

### POST /api/orders/{id}/status

> Headers as above. Request body:

```json
{"to":"claimed"}
```

> Success, 200 OK (trimmed):

```json
{"id":"LT-1054","status":"claimed","payment":{"method":"cash","amount":250}}
```

> Error, 400 Bad Request (the order is not paid):

```json
{"error":"This order must be paid in full first."}
```

## 8. Sample Message Formats

> Example 1: the text record saved on the order (table order_texts) after "Mark ready". The id is the SMS provider's message id, used to follow the text.

```json
{"orderId":"LT-1054","kind":"ready_for_pickup","to":"09170000001",
 "at":"2026-12-14T10:30:00.000Z","gatewayId":"p2LO6wZ6L8PWDaZHIHBgj",
 "state":"delivered","stateAt":"2026-12-14T10:30:08.000Z"}
```

> Example 2: the request to Semaphore (production). A registered sender may include the tracking link. The amount is written as PHP so the text stays in plain SMS characters (160 per SMS).

```
POST https://api.semaphore.co/api/v4/messages
apikey=YOUR_API_KEY
number=09170000001
message=Palaba Laundry: Your laundry LT-1054 is ready for pickup. Amount due: PHP 250. Track: https://palaba.example/t/x7k2mq
sendername=PALABA
```

> Semaphore replies with the message id and a status of Pending or Queued; later it reports Sent, Failed, or Refunded. Palaba saves the id and asks for the status until it is final.

> Example 3: the same text sent from an Android phone (demo). A regular SIM cannot carry links, so the text points to the Track page by order number.

```json
POST http://192.168.1.7:8080/message   (Basic auth: username and password from the app)
{"textMessage":{"text":"Palaba Laundry: Your laundry LT-1054 is ready for pickup. Amount due: PHP 250."},
 "phoneNumbers":["+639170000001"]}
```

> Example 4: a status reply from the phone, read every 10 seconds, in JSON and the same data in XML.

```json
{"id":"p2LO6wZ6L8PWDaZHIHBgj","state":"Delivered",
 "recipients":[{"phoneNumber":"+639170000001","state":"Delivered"}]}
```

```
<?xml version="1.0" encoding="UTF-8"?>
<smsStatus id="p2LO6wZ6L8PWDaZHIHBgj" state="Delivered">
  <recipient phoneNumber="+639170000001" state="Delivered"/>
</smsStatus>
```
