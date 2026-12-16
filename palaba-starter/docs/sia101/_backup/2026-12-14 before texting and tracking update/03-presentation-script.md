**PALABA**

**Presentation Script**

Deliverable 3 – SIA 101 Mini-Capstone

\newpage

## 1. Time Plan

The talk is 5 to 7 minutes. The script has 723 words, which is about 5.6 minutes at a normal speaking pace (130 words a minute). With 1 minute for questions, the total is about 6.6 minutes.

| Part | Slides | Speaker | Time | Words |
|---|---|---|---|---|
| Introduction | 1–2 | [Member 1: TO CONFIRM] | about 1 min | 126 |
| Architecture and data flow | 3–7 | [Member 2: TO CONFIRM] | about 2 min 10 s | 287 |
| Process flow and mockup | 8–11 | [Member 3: TO CONFIRM] | about 1 min 40 s | 218 |
| Conclusion | 12–13 | [Member 4: TO CONFIRM] | about 45 s | 92 |
| Questions and answers | – | Everyone | 1 min | – |

## 2. Script

### Part 1: Introduction (Member 1, about 1 minute)

**Slide 1. Title**

Good morning, everyone. We are [Group: TO CONFIRM], and this is Palaba, a laundry order tracker. The name comes from the Filipino word *laba*, which means to wash.

**Slide 2. Introduction**

Small laundry shops often keep orders in a notebook. Customers keep calling to ask if their laundry is ready. Prices are worked out by hand, and laundry can leave the shop unpaid.

Palaba fixes this with one connected system. It keeps one record for every order. It computes the price automatically. It makes sure an order is paid before it is released. It lets riders and customers follow the order on their phones. And it sends a text message only when the customer has to act.

Our users are the shop owner, the staff, the riders, and the customers.

### Part 2: Architecture and data flow (Member 2, about 2 minutes)

**Slide 3. Subsystems**

Palaba joins six parts. Order Management creates orders and changes their status. Pricing and Payment computes the price and records payment. Rider Pickup and Delivery handles the trips. Customer Tracking shows the order status to the customer. SMS Notification sends the texts through Semaphore. And one central database keeps all the data.

The text service and the MySQL database are still planned. For now, the prototype saves data in the browser.

**Slide 4. Architecture diagram**

Here is how they connect. Three apps, one for staff and the owner, one for riders, and one for customers, all talk to one REST API. We call it the hub. The hub sends each request to the right service, and all services share one database.

When an order changes status, an event is published on an event bus. The SMS service listens, and sends the text. Solid boxes are built. Dashed boxes are planned.

**Slide 5. Integration patterns**

We use four integration patterns. Request-response: the app asks and gets an answer right away, like creating an order. Hub-and-spoke: one API handles every request, so the rules stay in one place. Publish-subscribe: a status change is announced and the SMS service listens, so Order Management does not need to know about texts. Message queuing: texts wait in a queue, so a failed text can be tried again.

**Slide 6. Data flow diagram**

This is our Level 1 data flow diagram. It shows the four users, six processes, and six data stores. For example, when staff create an order, Manage Orders saves it, asks the pricing process for the total, and sends a status event to Send Notifications.

**Slide 7. Data flow table**

This table lists the main data flows. Most are REST calls to the API. The two planned ones are the status event and the message queue to Semaphore.

### Part 3: Process flow and mockup (Member 3, about 1 minute 40 seconds)

**Slide 8. Drop-off and notification flows**

Now the process flows. First, a drop-off order. Staff create the order and weigh the laundry, and the system computes the price. The order can be cancelled only before washing starts. After washing, it is marked ready, and it is released only when it is fully paid. For home delivery, the rider brings it back.

The notification flow shows how a status change becomes a text, with a retry if the send fails.

**Slide 9. Home pickup and delivery flow**

Second, home pickup and delivery. Staff book the pickup. The rider only picks up the laundry and never weighs it. Staff weigh it at the shop and set the price, and the customer gets a text with the amount.

The customer can pay by e-wallet, or pay the rider on delivery in cash, or with a GCash or Maya reference number. The order cannot be marked delivered until it is paid.

**Slide 10. Wireframes**

These are four key screens: the login, the dashboard with its order tabs, the new order form, and the customer tracking page, which needs no login.

**Slide 11. API and message samples**

For the API, we defined seven endpoints, such as POST /api/orders to create an order and GET /api/track to see an order. The API refuses to release or deliver an unpaid order. We also made two sample messages: a JSON status event, and the text request to Semaphore.

### Part 4: Conclusion (Member 4, about 45 seconds)

**Slide 12. Conclusion**

In summary, Palaba joins five services and one database through one REST API, using four integration patterns. We built a working prototype. The Express server, MySQL, and Semaphore are planned.

Our challenges were deciding who weighs the laundry and when payment is collected, and sending texts only when the customer must act. We learned to pick the pattern that fits the need, and to keep the business rules in one place. [TO CONFIRM: the team's own challenges and lessons]

Thank you. We are ready for your questions.

**Slide 13. References**

Stay on this slide during the questions. Do not read it aloud.

## 3. Questions to Prepare For

| Question | Short answer |
|---|---|
| What is built and what is planned? | The React app and a mock API in the browser are built. Express, MySQL, the event bus, the SMS queue, and Semaphore are planned. |
| Why one REST API hub? | The rules, such as price, full payment, and cancel, live in one place, and the apps never touch the database or Semaphore. |
| Why publish-subscribe for texts? | Order Management only announces a status change. It does not need to know about SMS, and other listeners can be added later. |
| What if a text fails? | It waits in the SMS queue and is tried again. A failed text never blocks staff. |
| How do you stop an unpaid order from leaving? | The API refuses Claimed or Delivered until the full amount is recorded. |
| Why does the rider not weigh? | Staff weigh at the shop, so the weight and price come from one place. The customer is then texted the amount. |

## 4. Speaking Tips

- Practice with a timer. Each part has a time limit, so stop at the limit and move on.
- Speak slowly and point to the diagram while you talk.
- Hand over to the next member at the end of each part.
- Keep the answers short, and say "we have not built that yet, it is planned" when it is true.
