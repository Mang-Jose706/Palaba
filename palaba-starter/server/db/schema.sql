-- Palaba laundry shop database (MySQL 8 / MariaDB 10.4+, XAMPP).
-- Create it with:  npm run db:setup
--
-- Every table has an `extra` JSON column: fields the app adds later are kept
-- there instead of being lost, until they get a column of their own.

CREATE TABLE IF NOT EXISTS settings (
  id                    TINYINT       NOT NULL PRIMARY KEY DEFAULT 1,
  shop_name             VARCHAR(120)  NULL     DEFAULT '',
  shop_phone            VARCHAR(20)   NULL     DEFAULT '',
  shop_address          VARCHAR(255)  NULL     DEFAULT '',
  ebank_info            VARCHAR(255)  NULL     DEFAULT '',
  pickup_fee            DECIMAL(10,2) NULL DEFAULT 0,
  delivery_fee          DECIMAL(10,2) NULL DEFAULT 0,
  rush_fee              DECIMAL(10,2) NULL DEFAULT 0,
  daily_sessions        INT           NULL     DEFAULT 0,
  temp_slots            INT           NULL     DEFAULT 5,       -- temporary slot limit per day (0 = none)
  unclaimed_after_days  INT           NULL     DEFAULT 3,
  extra                 JSON          NULL
);

CREATE TABLE IF NOT EXISTS service_prices (
  service_id  VARCHAR(40)   NOT NULL PRIMARY KEY,   -- wash_dry, wash_dry_fold
  price       DECIMAL(10,2) NOT NULL
);

-- Bulky items the shop prices per piece (comforter, blanket…); each takes a whole washing session.
CREATE TABLE IF NOT EXISTS bulky_items (
  id          VARCHAR(40)   NOT NULL PRIMARY KEY,
  label       VARCHAR(80)   NOT NULL,
  price       DECIMAL(10,2) NOT NULL,
  sort_order  INT           NOT NULL DEFAULT 0
);

-- Owner, staff and riders.
CREATE TABLE IF NOT EXISTS users (
  id                    VARCHAR(40)   NOT NULL PRIMARY KEY,
  role                  ENUM('owner','staff','rider') NOT NULL,
  name                  VARCHAR(120)  NOT NULL,
  mobile                VARCHAR(20)   NOT NULL UNIQUE,         -- also a login, so one account per number
  username              VARCHAR(60)   NOT NULL UNIQUE,
  password_hash         VARCHAR(100)  NOT NULL,      -- bcrypt, never the plain password
  active                TINYINT(1)    NULL,
  pending               TINYINT(1)    NULL,
  reset_code            VARCHAR(100)  NULL,          -- owner password reset by SMS code (bcrypt hash)
  reset_expires_at      DATETIME(3)   NULL,
  reset_tries           INT           NULL,
  created_at            DATETIME(3)   NULL,
  extra                 JSON          NULL,
  INDEX idx_users_role (role)
);

-- Login sessions: one row per signed-in device.
CREATE TABLE IF NOT EXISTS sessions (
  token       CHAR(64)     NOT NULL PRIMARY KEY,
  user_id     VARCHAR(40)  NOT NULL,
  app         ENUM('staff','rider') NOT NULL,
  created_at  DATETIME(3)  NOT NULL,
  expires_at  DATETIME(3)  NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customers (
  id          VARCHAR(40)   NOT NULL PRIMARY KEY,
  name        VARCHAR(120)  NOT NULL,
  mobile      VARCHAR(20)   NOT NULL,
  address     VARCHAR(255)  NULL,
  landmark    VARCHAR(255)  NULL,
  notes       TEXT          NULL,
  created_at  DATETIME(3)   NULL,
  pin_lat       DOUBLE      NULL,          -- location pin: customer, rider or staff
  pin_lng       DOUBLE      NULL,
  pin_accuracy  INT         NULL,          -- metres, from the phone's GPS
  pinned_at     DATETIME(3) NULL,
  pinned_by     VARCHAR(20) NULL,          -- customer | rider | staff
  extra       JSON          NULL,
  INDEX idx_customers_mobile (mobile)
);

CREATE TABLE IF NOT EXISTS orders (
  id                 VARCHAR(20)   NOT NULL PRIMARY KEY,   -- LT-1004
  tracking_code      VARCHAR(12)   NOT NULL UNIQUE,         -- public /t/<code> link
  customer_id        VARCHAR(40)   NOT NULL,
  type               ENUM('drop_off','home_pickup') NOT NULL,
  return_method      ENUM('shop_pickup','home_delivery') NOT NULL,
  service            VARCHAR(40)   NOT NULL,
  status             ENUM('pickup_scheduled','picked_up','received','in_progress','ready','out_for_delivery','claimed','delivered','cancelled') NOT NULL,
  kg                 DECIMAL(8,3)  NULL,
  bags               INT           NULL,
  rush               TINYINT(1)    NULL,
  payment_option     VARCHAR(30)   NULL,
  -- prices copied from Settings when the order was made (later price changes don't affect it)
  rate_session_price DECIMAL(10,2) NULL,
  rate_pickup_fee    DECIMAL(10,2) NULL,
  rate_delivery_fee  DECIMAL(10,2) NULL,
  rate_rush_fee      DECIMAL(10,2) NULL,
  wash_date          DATE          NULL,
  overflow_slots     TINYINT       NULL,                    -- slots in the wash day's temporary slot (held on the next day)
  promised_at        DATETIME(3)   NULL,                    -- delivery day (home delivery only); claim at shop: any time once ready
  rider_id           VARCHAR(40)   NULL,
  weighed_by         VARCHAR(10)   NULL,                    -- staff | rider
  weighed_by_id      VARCHAR(40)   NULL,
  weighed_at         DATETIME(3)   NULL,
  pickup_date        DATE          NULL,
  pickup_address     VARCHAR(255)  NULL,
  pickup_landmark    VARCHAR(255)  NULL,
  delivery_address   VARCHAR(255)  NULL,
  delivery_landmark  VARCHAR(255)  NULL,
  notes              TEXT          NULL,
  cancel_reason      VARCHAR(255)  NULL,
  cancel_note        VARCHAR(255)  NULL,
  created_at         DATETIME(3)   NOT NULL,
  picked_up_at       DATETIME(3)   NULL,
  started_at         DATETIME(3)   NULL,
  ready_at           DATETIME(3)   NULL,
  closed_at          DATETIME(3)   NULL,
  -- cash the rider collected at the door; the order stays unpaid until staff record it
  rider_cash_amount  DECIMAL(10,2) NULL,
  rider_cash_at      DATETIME(3)   NULL,
  rider_cash_by      VARCHAR(40)   NULL,
  rider_cash_handed_in_at DATETIME(3) NULL,
  extra              JSON          NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  INDEX idx_orders_status (status),
  INDEX idx_orders_created (created_at),
  INDEX idx_orders_wash_date (wash_date)
);

-- Payments: at most one current payment per order (removed_at IS NULL).
-- Payments removed by mistake stay here for the record.
CREATE TABLE IF NOT EXISTS payments (
  id           INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id     VARCHAR(20)   NOT NULL,
  method       VARCHAR(20)   NOT NULL,                     -- cash, gcash, maya, bank
  reference    VARCHAR(60)   NULL,
  amount       DECIMAL(10,2) NOT NULL,
  paid_at      DATETIME(3)   NOT NULL,
  recorded_by  VARCHAR(40)   NULL,
  refunded_at  DATETIME(3)   NULL,
  refunded_by  VARCHAR(40)   NULL,
  removed_at   DATETIME(3)   NULL,
  removed_by   VARCHAR(40)   NULL,
  handed_in_by VARCHAR(40)   NULL,                     -- cash the rider collected at the door, handed in to staff
  extra        JSON          NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- Every status change (who and when), including undos.
CREATE TABLE IF NOT EXISTS order_status_history (
  id        INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id  VARCHAR(20)  NOT NULL,
  status    VARCHAR(30)  NOT NULL,
  at        DATETIME(3)  NOT NULL,
  by_user   VARCHAR(40)  NULL,
  is_undo   TINYINT(1)   NULL,
  undid     VARCHAR(30)  NULL,
  extra     JSON         NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- List of clothes (never changes the price).
CREATE TABLE IF NOT EXISTS order_items (
  id        INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id  VARCHAR(20)   NOT NULL,
  name      VARCHAR(120)  NOT NULL,
  qty       INT           NOT NULL,
  extra     JSON          NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- Bulky items on an order, with the price per piece copied when the order was made.
CREATE TABLE IF NOT EXISTS order_bulky_items (
  id        INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id  VARCHAR(20)   NOT NULL,
  item_id   VARCHAR(40)   NOT NULL,
  label     VARCHAR(80)   NOT NULL,
  qty       INT           NOT NULL,
  price     DECIMAL(10,2) NOT NULL,
  extra     JSON          NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- Text messages sent to the customer.
CREATE TABLE IF NOT EXISTS order_texts (
  id         INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id   VARCHAR(20)  NOT NULL,
  kind       VARCHAR(40)  NOT NULL,
  sent_to    VARCHAR(20)  NULL,
  at         DATETIME(3)  NOT NULL,
  extra      JSON         NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- Pickups or deliveries the rider could not finish.
CREATE TABLE IF NOT EXISTS trip_issues (
  id         INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id   VARCHAR(20)   NOT NULL,
  trip       ENUM('pickup','delivery') NOT NULL,
  reason     VARCHAR(255)  NOT NULL,
  next_step  VARCHAR(30)   NULL,
  note       VARCHAR(255)  NULL,
  at         DATETIME(3)   NOT NULL,
  by_user    VARCHAR(40)   NULL,
  extra      JSON          NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- Calls the rider made to the customer.
CREATE TABLE IF NOT EXISTS rider_calls (
  id        INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id  VARCHAR(20)  NOT NULL,
  at        DATETIME(3)  NOT NULL,
  by_user   VARCHAR(40)  NULL,
  extra     JSON         NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);


-- Inventory: supplies the shop uses up (detergent, softener, bags…).
CREATE TABLE IF NOT EXISTS supplies (
  id          VARCHAR(40)   NOT NULL PRIMARY KEY,
  name        VARCHAR(80)   NOT NULL,
  category    VARCHAR(20)   NOT NULL DEFAULT 'other',   -- detergent, softener, stain, packaging, cleaning, other
  unit        VARCHAR(20)   NOT NULL DEFAULT 'pcs',     -- kg, bottles, pcs…
  qty         DECIMAL(10,2) NOT NULL DEFAULT 0,         -- in stock now
  low_at      DECIMAL(10,2) NOT NULL DEFAULT 0,         -- "running low" at or below this (0 = no warning)
  per_session DECIMAL(10,2) NOT NULL DEFAULT 0,         -- taken off automatically per washing session (0 = not tracked)
  created_at  DATETIME(3)   NULL,
  updated_at  DATETIME(3)   NULL,
  extra       JSON          NULL,
  UNIQUE INDEX uq_supplies_name (name)
);

-- Every change to a supply's count: who, when, how much.
CREATE TABLE IF NOT EXISTS supply_log (
  id          VARCHAR(40)   NOT NULL PRIMARY KEY,
  supply_id   VARCHAR(40)   NOT NULL,
  kind        VARCHAR(10)   NOT NULL,                   -- start, restock, used, count, auto (washing started), return (washing undone)
  change_qty  DECIMAL(10,2) NOT NULL,                   -- + added, - taken
  qty_after   DECIMAL(10,2) NOT NULL,
  order_id    VARCHAR(20)   NULL,                       -- the order, for auto and return
  note        VARCHAR(200)  NULL,
  by_user     VARCHAR(40)   NULL,
  at          DATETIME(3)   NOT NULL,
  extra       JSON          NULL,
  INDEX idx_supply_log_supply (supply_id, at),
  FOREIGN KEY (supply_id) REFERENCES supplies(id) ON DELETE CASCADE
);

-- Washers, dryers and other equipment, and whether each one works.
CREATE TABLE IF NOT EXISTS machines (
  id                VARCHAR(40)  NOT NULL PRIMARY KEY,
  name              VARCHAR(80)  NOT NULL,
  kind              VARCHAR(10)  NOT NULL DEFAULT 'washer',   -- washer, dryer, other
  status            ENUM('working','needs_repair','under_repair') NOT NULL DEFAULT 'working',
  note              VARCHAR(300) NULL,                        -- what is wrong, while it is not working
  last_serviced_at  DATETIME(3)  NULL,
  created_at        DATETIME(3)  NULL,
  updated_at        DATETIME(3)  NULL,
  extra             JSON         NULL,
  UNIQUE INDEX uq_machines_name (name)
);

-- Repair history: each time a machine's state changed.
CREATE TABLE IF NOT EXISTS machine_log (
  id          VARCHAR(40)  NOT NULL PRIMARY KEY,
  machine_id  VARCHAR(40)  NOT NULL,
  status      ENUM('working','needs_repair','under_repair') NOT NULL,
  note        VARCHAR(300) NULL,
  by_user     VARCHAR(40)  NULL,
  at          DATETIME(3)  NOT NULL,
  extra       JSON         NULL,
  INDEX idx_machine_log_machine (machine_id, at),
  FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE
);

-- Money the shop spent (supplies, repairs, rent, salaries…): income minus these is the profit.
CREATE TABLE IF NOT EXISTS expenses (
  id          VARCHAR(40)   NOT NULL PRIMARY KEY,
  spent_on    DATE          NOT NULL,
  category    VARCHAR(20)   NOT NULL,       -- supplies, repairs, rent, utilities, salaries, fuel, other
  amount      DECIMAL(10,2) NOT NULL,
  note        VARCHAR(200)  NULL,
  by_user     VARCHAR(40)   NULL,
  source      VARCHAR(10)   NULL,           -- restock | repair when it came from Inventory
  ref_id      VARCHAR(40)   NULL,           -- the supply_log / machine_log row it came from
  created_at  DATETIME(3)   NULL,
  extra       JSON          NULL,
  INDEX idx_expenses_date (spent_on)
);
