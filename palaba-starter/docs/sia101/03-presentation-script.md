**PALABA**

**Presentation Script**

Deliverable 3 – SIA 101 Mini-Capstone

\newpage

## 1. Time Plan

The talk is 5 to 7 minutes. The script has 761 words, which is about 5.9 minutes at a normal speaking pace (130 words a minute). With 1 minute for questions, the total is about 6.9 minutes.

| Part | Slides | Speaker | Time | Words |
|---|---|---|---|---|
| Introduction | 1–2 | [Member 1: TO CONFIRM] | about 1 min | 127 |
| Architecture and data flow | 3–7 | [Member 2: TO CONFIRM] | about 2 min 15 s | 293 |
| Process flow and mockup | 8–11 | [Member 3: TO CONFIRM] | about 1 min 45 s | 231 |
| Conclusion | 12–13 | [Member 4: TO CONFIRM] | about 50 s | 110 |
| Questions and answers | – | Everyone | 1 min | – |

## 2. Script

### Part 1: Introduction (Member 1, about 1 minute)

**Slide 1. Title**

Good morning, everyone. We are [Group: TO CONFIRM], and this is Palaba, a laundry order tracker. The name comes from the Filipino word *laba*, which means to wash.

**Slide 2. Introduction**

Small laundry shops often keep orders in a notebook. Customers keep calling to ask if their laundry is ready. Prices are worked out by hand, and laundry can leave the shop unpaid.

Palaba fixes this with one connected system. It keeps one record for every order. It computes the price automatically. It makes sure an order is paid before it is released. It lets riders and customers follow the order on their phones. And it sends a text message only when the customer has to act.

Our users are the shop owner, the staff, the riders, and the customers.

### Part 2: Architecture and data flow (Member 2, about 2 minutes 15 seconds)

**Slide 3. Subsystems**

Palaba joins six parts. Order Management creates orders and changes their status. Pricing and Payment computes the price and records payment. Rider Pickup and Delivery handles the trips. Customer Tracking shows the order status to the customer. SMS Notification sends the texts, through Semaphore in production or an Android phone for the demo. And one central MySQL database keeps all the data.

All six parts are built: a React app, an Express API, and a MySQL database.

**Slide 4. Architecture diagram**

Here is how they connect. Three apps, one for staff and the owner, one for riders, and one for customers, all talk to one REST API. We call it the hub. The hub sends each request to the right service, and all services share one database.

When an order changes status, the API checks if the customer must act, and sends the text through the SMS provider. Then it follows the text until it is delivered.

**Slide 5. Integration patterns**

We use four integration patterns. Request-response: the app asks and gets an answer right away, like creating an order. Hub-and-spoke: one API handles every request, so the rules stay in one place. Event-driven texts: a status change triggers the SMS module, so the texting rule lives in one place. Polling: the server asks the SMS provider about each text until it is delivered, so a failed text reaches staff.

**Slide 6. Data flow diagram**

This is our Level 1 data flow diagram. It shows the four users, six processes, and six data stores. For example, when staff create an order, Manage Orders saves it, asks the pricing process for the total, and sends a status event to Send Notifications.

**Slide 7. Data flow table**

This table lists the main data flows. Most are REST calls to the API. Two go to the SMS provider: the message, and its delivery status.

### Part 3: Process flow and mockup (Member 3, about 1 minute 45 seconds)

**Slide 8. Drop-off and notification flows**

Now the process flows. First, a drop-off order. Staff create the order and weigh the laundry, and the system computes the price. The order can be cancelled only before washing starts. After washing, it is marked ready, and it is released only when it is fully paid. For home delivery, the rider brings it back.

The notification flow shows how a status change becomes a text, and how a failed text reaches staff, who can send it again.

**Slide 9. Home pickup and delivery flow**

Second, home pickup and delivery. Staff book the pickup. The rider only picks up the laundry and never weighs it. Staff weigh it at the shop and set the price, and the customer gets a text with the amount.

The customer can pay by e-wallet, online, or in cash to the rider on delivery. Riders never record payments: staff record the cash when the rider hands it in.

**Slide 10. Wireframes**

These are four key screens: the login, the dashboard with today's washing slots, the step-by-step new order, and the customer tracking page, which needs no login.

**Slide 11. API and message samples**

Our API has about fifty endpoints. We show eight, such as POST /api/orders to create an order, and POST /api/track/find, where a customer finds an order by order number and mobile number. The API refuses to release an unpaid order. We also show sample messages: the saved text record, and the requests to Semaphore and to the Android phone.

### Part 4: Conclusion (Member 4, about 50 seconds)

**Slide 12. Conclusion**

In summary, Palaba joins five services and one database through one REST API, using four integration patterns, and the whole system is built. In testing, we found that networks drop texts with links from a regular SIM. So the demo texts carry no link, and Semaphore, a registered sender, is our production choice.

Our challenges were deciding who weighs the laundry and when payment is collected, and sending texts only when the customer must act. We learned to pick the pattern that fits the need, and to keep the business rules in one place. [TO CONFIRM: the team's own challenges and lessons]

Thank you. We are ready for your questions.

**Slide 13. References**

Stay on this slide during the questions. Do not read it aloud.

## 3. Questions to Prepare For

| Question | Short answer |
|---|---|
| What is built? | Everything: the React app, the Express API, MySQL, texting through an Android phone, and online payment (a simulator for the demo). Semaphore needs the shop's business registration. |
| Why one REST API hub? | The rules, such as price, full payment, and cancel, live in one place, and the apps never touch the database or the SMS provider. |
| Why are texts triggered by status changes? | Order Management only changes the status. The SMS module decides, from one rule, whether the customer must act. |
| What if a text fails? | The server follows each text. A failed or stuck text shows in Needs attention, and staff can call the customer or send it again. A failed text never blocks staff. |
| Why is there no link in the demo texts? | Philippine networks drop texts with links from a regular SIM; we confirmed it in testing. Customers use the QR code or the Track page. With Semaphore, the link comes back. |
| How do you stop an unpaid order from leaving? | The API refuses Claimed or Delivered until the full amount is recorded. |
| Why does the rider not weigh? | Staff weigh at the shop, so the weight and price come from one place. The customer is then texted the amount. |

## 4. Speaking Tips

- Practice with a timer. Each part has a time limit, so stop at the limit and move on.
- Speak slowly and point to the diagram while you talk.
- Hand over to the next member at the end of each part.
- Keep the answers short, and say so honestly when something is a demo setup (an Android phone instead of Semaphore, the payment simulator instead of PayMongo).
