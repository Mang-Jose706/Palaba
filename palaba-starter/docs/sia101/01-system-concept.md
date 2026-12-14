**PALABA**

**System Concept Document**

Deliverable 1 – SIA 101 Mini-Capstone

| | |
|---|---|
| System | Palaba |
| Group | [__] |
| Members | [NAME 1], [NAME 2], [NAME 3], [NAME 4] |
| Course | SIA 101 – System Integration and Architecture 1 |
| Instructor | [__] |
| Date | [__] |

\newpage

## 1. System Name

**Palaba** – [CHOOSE ONE] tagline:

- "Laundry, tracked from door to door."
- "Know when your laundry is ready."
- "One system for the whole laundry shop."

"Palaba" comes from the Filipino word *laba* (to wash). The prefix *pa-* means asking for something to be done for you, so "palaba" means "have it washed." [TO CONFIRM: the team's own wording]

## 2. Introduction

Many small laundry shops in the Philippines still record orders on paper or in a notebook. Customers come back or call to ask if their laundry is ready. Weights and prices are computed by hand, and home pickups and deliveries are arranged by chat. Palaba is one web-based system that connects order management, pricing and payment, rider pickup and delivery, customer tracking, and SMS notifications.

## 3. Purpose

The purpose of Palaba is to give a small laundry shop one connected system that tracks every order until it is claimed or delivered. Its objectives are:

1. To keep one order record and one status that every user sees.
2. To compute prices automatically from weight and service.
3. To record full payment and block release of unpaid orders.
4. To let riders and customers follow orders on their phones.
5. To send an SMS only when the customer must act.

## 4. Target Users

| User Type | Role | How They Use the System |
|---|---|---|
| Shop Owner | Runs the shop | Does all staff tasks, sets prices, and reads reports. |
| Staff | Front desk | Creates orders, weighs, records payment, and releases. |
| Rider | Pickup and delivery | Handles pickups and deliveries on a phone; never weighs. |
| Customer | Owns the laundry | Tracks the order with no login (QR code on the slip, or order number and mobile number), and pins their location. |
| SMS provider | External | Delivers the texts Palaba requests: Semaphore in production, an Android phone for the demo. |

## 5. Subsystems to Integrate

| Subsystem | Function | Integration Role |
|---|---|---|
| Order Management | Creates orders and changes statuses. | Core service that all others use. |
| Pricing & Payment | Computes price from the shop weight, service, and bulky items, and records full payment (cash, e-wallet with a reference number, or online through PayMongo). | One shared price function; "paid" unlocks release. |
| Rider Pickup & Delivery | Lists trips, marks pickups, collects cash on delivery (staff record it), and pins the customer's location. | Uses the same orders through the API. |
| Customer Tracking | Shows progress at `/t/<code>`, found by QR code or by order number and mobile number at `/track`. | Read-only view of the order, plus the location pin. |
| SMS Notification (Semaphore or Android phone, external) | Sends Pickup scheduled, Amount after weighing, Ready, Out for delivery, and Payment received texts, and follows each until it is delivered. | Order status changes trigger texts. |
| Central Database (MySQL) | Stores all shop data. | One source of truth behind a REST API (Express). |

*Now:* all subsystems are built: a React app, an Express REST API, and a MySQL database. Texts go out through an Android phone for the demo; Semaphore is the production choice.

## 6. Integration Challenges Addressed

| Challenge | Description | How Palaba Addresses It |
|---|---|---|
| Data silos and trips | Details sit in a notebook, chat, and memory. | One MySQL database behind a REST API. |
| Manual pricing | Hand-computed prices cause mistakes. | One pricing function. Sample: ₱175 per session (sample value). |
| Customers not knowing when laundry is ready | Customers call or return to ask. | A status change triggers the SMS subsystem, which texts only when the customer must act. The tracking page fetches the current status on request (request-response). |
| Unpaid releases | Laundry may be handed over unpaid. | The API blocks Claimed or Delivered until paid. |
| SMS cost and reliability | Texts cost money and may fail; networks drop texts with links from a regular SIM. | Texts only when the customer must act, in plain characters (one SMS each). Each text is followed until delivered; a failed text shows in Needs attention and staff can send it again. Links go out only through Semaphore, a registered sender. |

## 7. References

Fielding, R. T. (2000). *Architectural styles and the design of network-based software architectures* [Doctoral dissertation, University of California, Irvine]. https://ics.uci.edu/~fielding/pubs/dissertation/top.htm

Hohpe, G., & Woolf, B. (2003). *Enterprise integration patterns: Designing, building, and deploying messaging solutions*. Addison-Wesley.

Semaphore. (n.d.). *Semaphore SMS API documentation*. Retrieved [TO CONFIRM: access date], from https://semaphore.co/docs
