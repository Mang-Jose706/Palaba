# Palaba – Laundry Shop Order Tracker

A web app for a small laundry shop: it tracks every order from drop-off or home pickup until it is claimed or delivered. Built with React 18, Vite, React Router, Tailwind CSS and lucide-react. The project brief (business rules, design tokens, conventions) is in `CLAUDE.md`.

## Running the app

Needs **Node.js LTS** (https://nodejs.org) and **XAMPP** (https://www.apachefriends.org) for MySQL.

Built as three parts: React app (Vite) → REST API (Node.js + Express, `server/`) → MySQL database.

**First time**

1. Open the XAMPP Control Panel and **Start MySQL**.
2. In this folder:
   ```
   npm install
   copy server\.env.example server\.env    # database login; XAMPP's default (root, no password) works as-is
   npm run db:setup                         # creates the "palaba" database and its tables
   ```

**Every time** (two terminals, MySQL running in XAMPP):

```
npm run server   # API on http://localhost:3001
npm run dev      # app on http://localhost:5173 (sends /api to the server)
```

Other commands:

```
npm test                          # Vitest: pricing, order rules, API (mocked database), DB mapping
npm run db:setup -- --sample      # fill an EMPTY database with the sample shop (for demos)
npm run db:setup -- --reset       # delete ALL data and start with an empty shop
npm start                         # build the app and serve app + API together on :3001
npm run stop                      # stop a running demo / server (frees port 3001, closes the tunnel)
```

The app starts empty: no accounts, customers or orders.

1. Open the app and click **Create the owner account** (or go to `/signup`). This is the only sign-up: it works once, for the shop's **owner**, who is signed in right away.
2. Follow **Shop setup** on the Dashboard: add the shop name, mobile number and address in **Settings**, check the prices and fees (defaults: ₱140 / ₱175 per session, ₱50 pickup and delivery fees), and add staff and riders.
3. There is no public sign-up for staff and riders: the owner creates their accounts in **Settings → Staff and riders** and sets their passwords. Users keep the password the owner gives them; only the owner changes it (Edit on that person, the owner's own account included).

| Who | Logs in at (username **or** mobile number) |
|---|---|
| Owner, staff and riders | `/login`: one log in for everyone; each person lands on their own screens (riders on Today's trips). `/rider/login` still works and redirects there |
| Customers | no login: `/t/<tracking code>` from the claim slip QR code, or `/track` with the order number and mobile number (its own page, separate from the staff log in; the address is printed on the claim slip) |

**Forgotten password:** the owner uses **Forgot password?** with their username or mobile number; a 6-digit code (with the username) is texted to the owner's phone through the SMS provider (the code is never written in the server log; if texting is off, the page says so). Codes expire in 10 minutes, allow 5 tries, at most 3 per hour, and are stored hashed. Staff and riders are reset by the owner in Settings. Lost phone: stop the server and run `npm run reset-owner-password` on the server computer; it shows the owner's username and sets a new password.

**Payments (only staff record them):** at the door the rider takes cash only and ticks "I collected ₱X in cash" to mark the order delivered; it stays unpaid, "Cash with rider", until the rider hands the cash in and staff record it on the order (Record payment). The customer gets a receipt text for every payment except cash at the counter.

**Online payment (PayMongo, optional):** customers can pay GCash, Maya or card from their tracking page. The server creates a PayMongo checkout for the order's exact total; only PayMongo's signed webhook (`POST /api/payments/webhook`, HMAC-SHA256 checked) marks the order paid, recorded by "Online payment", and the customer gets a receipt text. To turn it on (test mode):
1. Create a PayMongo account; copy the **test secret key** (`sk_test_…`) into `PAYMONGO_SECRET_KEY` in `server/.env`.
2. Start the demo (`npm run demo`), then in PayMongo's dashboard → Developers → Webhooks add `<demo address>/api/payments/webhook` with the event `checkout_session.payment.paid`; copy its secret (`whsk_…`) into `PAYMONGO_WEBHOOK_SECRET`; restart the demo. The quick-tunnel address changes every run, so update the webhook URL each time (or use a fixed address once hosted).
3. Leave both empty to turn online payment off.

**No PayMongo account? Payment simulator:** with `PAYMONGO_SIMULATOR=1` in `server/.env` (and no PayMongo keys), "Pay online" opens a test checkout page (`/pay-simulator/…`, labelled "test only · no real money") with GCash / Maya / Card and **Authorize** or **Fail**. Authorize sends a PayMongo-format webhook, signed with HMAC-SHA256, to the server's real webhook route, so the same signature check and payment recording run as with PayMongo. Adding real PayMongo keys switches it off automatically.

**Where data lives:** MySQL (`server/db/schema.sql`). Passwords are stored as bcrypt hashes; each login gets a token kept in the `sessions` table; the server checks the role (owner / staff / rider) on every request.

**Texts (SMS):** the server texts customers only when they must act (pickup set, amount after weighing, ready, on the way, payment received). Choose the sender in `server/.env`:
- **Production: Semaphore** (`SMS_PROVIDER=semaphore`, `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER_NAME`). A registered business sender, so texts include the tracking link.
- **Demo: an Android phone** with the *SMS Gateway for Android* app in Local Server mode (`SMS_GATEWAY_URL`, `SMS_GATEWAY_USER`, `SMS_GATEWAY_PASSWORD`), on the same Wi-Fi as the laptop. Texts from a regular SIM carry **no links**, because Philippine networks drop them; they point to the Track page by order number instead. Set the app's battery use to Unrestricted so Android doesn't stop it.
- Neither set: texting is off and texts are recorded as "Not sent".

`npm run sms:test -- 09XXXXXXXXX` sends one test text. Every text is followed until the provider reports it delivered or failed (every 10 s); Order details shows its status, a failed or stuck text appears in **Needs attention**, and staff can **Send again**.

**Phones and location pins (demo over the internet):** browsers give a phone's GPS only over HTTPS (customers and riders use it to pin the customer's location; dragging the pin works anywhere). `npm run demo` builds the app, opens a free Cloudflare quick tunnel and starts the server with that address, then prints a public `https://….trycloudflare.com` link for staff, riders and customers. Needs MySQL running in XAMPP and `cloudflared` (path in `CLOUDFLARED` in `server/.env`). Stop `npm run server` first (both use port 3001). The address changes every run; Ctrl+C stops it. For a real shop, deploy to cloud hosting instead.

**Backups if the tunnel fails (demo day):**

| If this fails | Run | Who can use it |
|---|---|---|
| Tunnel / internet | `npm run lan` | Laptop at `http://localhost:3001`, and phones on the same Wi-Fi or hotspot at the printed `http://<laptop IP>:3001` (phones get everything except the GPS button for pins) |
| Phones can't connect | `npm run server` + `npm run dev` | The laptop only, at `http://localhost:5173`; show the rider screens in a second browser window |
| MySQL / the server | `npm run dev:mock` | The laptop only: the browser-only version, data in the browser, no database |

**Without a server:** `npm run dev:mock` runs the browser-only version (data in localStorage). The tests use this mode with the sample shop in `src/test/sampleData.js`.

### API

| Who | Routes |
|---|---|
| Public | `POST /api/track/:code/pay` (start online payment), `POST /api/payments/webhook` (PayMongo, signed), `POST /api/auth/login` (any role), `POST /api/auth/signup` (owner of a new shop only), `GET /api/setup`, `POST /api/auth/password-reset[/confirm]`, `GET /api/track/:code`, `POST /api/track/find` (order number + mobile), `PUT /api/track/:code/pin` (customer's location pin), `GET /api/shop-contact`, `GET /api/health` |
| Signed in | `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/settings` |
| Owner + staff | `GET/POST /api/orders`, `GET/PATCH /api/orders/:id`, `PUT /api/orders/:id/details`, `PUT /api/orders/:id/clothes`, `POST /api/orders/:id/status`, `POST /api/orders/:id/undo-status`, `POST /api/orders/:id/cancel`, `POST /api/orders/:id/weight`, `POST/DELETE /api/orders/:id/payment`, `GET /api/dashboard`, `GET /api/attention`, `POST /api/orders/:id/texts/:kind/resend`, `GET /api/slots`, `GET/POST /api/customers`, `GET/PATCH/DELETE /api/customers/:id`, `PUT /api/customers/:id/pin`, `GET /api/customers/by-mobile/:mobile`, `GET /api/riders` |
| Owner | `PATCH /api/settings`, `GET /api/staff`, `POST /api/users`, `PATCH/DELETE /api/users/:id`, `POST /api/users/:id/active`, `GET /api/reports` |
| Rider (own trips only) | `GET /api/rider/day`, `GET /api/rider/trips/:id`, `POST /api/rider/trips/:id/{call,pickup,delivered,problem}`, `PUT /api/rider/trips/:id/pin` (pin the customer's location when they have none) |

## Folders

| Folder | What's in it |
|---|---|
| `src/pages/` | Staff and owner pages; `rider/` for riders; `track/` for the customer tracking page |
| `src/dialogs/` | Pop-up dialogs (record payment, change status, cancel, …) |
| `src/components/` | Shared UI (buttons, badges, tables, layout, confirm pop-up, …) |
| `src/utils/` | Business rules: `pricing.js`, `orderRules.js`, plus formatting helpers |
| `src/api/` | Business rules behind every API call; `http.js` calls the server, the rest also runs in the browser-only mock |
| `server/` | Express API (`app.js`), database schema, mapping and setup (`db/`) |
| `src/data/` | Starting data for a new shop |
| `src/test/` | Sample shop used by the tests |
