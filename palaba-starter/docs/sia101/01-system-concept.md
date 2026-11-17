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

- A. "Laundry, tracked from door to door."
- B. "Know when your laundry is ready."
- C. "One system for the whole laundry shop."

"Palaba" comes from the Filipino word *laba* (to wash). The prefix *pa-* means asking for something to be done for you, so "palaba" means "have it washed." The name is short, easy to say, and tells customers what the shop does for them. [TO CONFIRM: the team's own wording of the meaning]

## 2. Introduction

Many small laundry shops in the Philippines still record orders on paper or in a notebook. Customers come back, or call, just to ask if their laundry is ready. Weights and prices are computed by hand, and home pickups and deliveries are arranged through chat messages. Information ends up in three places: the notebook, the chat, and the owner's memory. Palaba is one web-based system that connects order management, pricing and payment, rider pickup and delivery, customer tracking, and SMS notifications, so that every person in the shop works from the same up-to-date order record.

## 3. Purpose

The purpose of Palaba is to give a small laundry shop one connected system that tracks every order from drop-off or home pickup until it is claimed or delivered. Its specific objectives are:

1. To record each order once and keep one status (for example, Received, In progress, Ready, Claimed) that every user sees.
2. To compute the price automatically from the weight and the service, using the owner's prices.
3. To record full payment (cash or e-wallet) and block release of an unpaid order.
4. To let riders handle pickups and deliveries on their phones, and let customers follow their order with a tracking link and no login.
5. To send an SMS only when the customer must act.

## 4. Target Users

| User Type | Role | How They Use the System |
|---|---|---|
| Shop Owner | Runs the shop and sets the rules | Does everything staff do, plus sets prices, fees and text settings, approves staff and riders, and reads reports. Uses a desktop. |
| Staff | Front-desk and laundry worker | Creates orders, weighs laundry, changes statuses, records payments, and releases claimed orders. Uses a desktop or phone. |
| Rider | Does home pickups and deliveries | Logs in on a phone, sees today's trips, weighs laundry at the door, and records pickup, delivery and cash or e-wallet payment. |
| Customer | Owns the laundry | Opens a tracking page from a link or QR code on the claim slip. No account is needed. |
| SMS provider (Semaphore) | External partner (planned) | Receives message requests from Palaba and delivers texts to customers and to the owner (password reset code). |

## 5. Subsystems to Integrate

| Subsystem | Function | Integration Role |
|---|---|---|
| Order Management | Creates orders (drop-off or home pickup), changes statuses, and applies the rules for cancelling and undoing. | Core service. Every other subsystem reads or reacts to the order and its status. |
| Pricing & Payment | Computes the price per 7 kg washing session, adds flat pickup and delivery fees, and records one full payment (cash or an e-wallet reference) entered by staff or the rider. | Single pricing function shared by all screens. Its "paid" result decides whether an order can be released or delivered. There is no external payment gateway. |
| Rider Pickup & Delivery | Lists the rider's trips, records door weight, pickup, delivery, and "not done" reports. | Uses the same orders as the staff screens, through the same API. |
| Customer Tracking | Shows the order's progress on a public page (`/t/<code>`). | Read-only view of the order record, reached by a tracking code. |
| SMS Notification (Semaphore, external) | Sends texts for events such as Ready for pickup, Pickup scheduled, and Out for delivery. | Order events choose the text. The message goes to Semaphore through its API. [Planned] |
| Central Database (MySQL, planned) | Stores orders, customers, staff, riders, payments, and settings. | One source of truth behind a REST API (Node.js and Express, planned). |

*Current state:* the prototype is a React web app. Its API layer is a mock that saves data in the browser (localStorage), and texts are only logged to the console. The back end above is the planned integration.

## 6. Integration Challenges Addressed

| Challenge | Description | How Palaba Addresses It |
|---|---|---|
| Data silos and trip coordination | Order details sit in a notebook, in chat, and in memory, so they disagree. Pickups are arranged by chat, and door weight and payment get lost. | One central MySQL database. Staff, riders, and customer pages read and write through one REST API. The rider's door weight is saved as final. |
| Manual price computation | Hand-computed prices cause mistakes, especially for loads over one session. | One pricing function, called by the API for every screen. Weight is rounded up; each kg over 7 adds 1/7 of the session price. Sample prices: ₱140 and ₱175 per session, ₱50 pickup and delivery fees (sample values; the owner sets the real ones). |
| Customers not knowing when laundry is ready | Customers call or return to check. | A status change publishes an event. The SMS subsystem listens, and the customer also has a tracking page (publish-subscribe events). |
| Payment tracking and unpaid releases | Staff may hand over laundry before it is paid. | Full payment only. The API refuses to mark an order Claimed or Delivered until payment is recorded. |
| SMS cost control and reliability | Texts cost money, and a failed send can be lost. | Texts go out only when the customer must act, and each type can be switched off. Planned: a message queue with retry, so a failed Semaphore call is tried again. |

## 7. References

Fielding, R. T. (2000). *Architectural styles and the design of network-based software architectures* [Doctoral dissertation, University of California, Irvine].

Hohpe, G., & Woolf, B. (2003). *Enterprise integration patterns: Designing, building, and deploying messaging solutions*. Addison-Wesley.

Semaphore. (n.d.). *Semaphore SMS API documentation*. Retrieved [TO CONFIRM: access date], from https://semaphore.co [TO CONFIRM: exact documentation page]
