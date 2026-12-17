**PALABA**

**Laundry Shop Order Tracker**

Database Normalization: A Simple Example (Orders and Bulky Items)

| | |
|---|---|
| System | Palaba: Laundry Shop Order Tracker |
| Members | Jose Manuel Cardeño, Rhea D. Gabito, Mark O. Obrino, Excequel Shem L. Tafalla, Mar Julius B. Ubas |
| Date | December 2026 |

\newpage

## The Example

Some laundry is priced per piece instead of per kilo: comforters, blankets, and curtains. These are called bulky items. One order can have several of them, and the shop keeps a price list for each item.

This example follows three orders with bulky items from the unnormalized form (UNF) to the third normal form (3NF). It uses only four kinds of data: the order, the customer, the item, and how many pieces. The same steps produced the real Palaba tables (customers, orders, bulky_items, and order_bulky_items).

**The three orders, as written on the order slips:**

- LT-1001, Ana Cruz (0917 111 2222): 2 comforters at ₱150, 1 blanket at ₱100
- LT-1002, Ben Reyes (0918 333 4444): 1 comforter at ₱150
- LT-1003, Ana Cruz (0917 111 2222): 1 set of curtains at ₱120, 2 blankets at ₱100

## Step 1: Unnormalized Form (UNF)

Everything about an order is kept in one row. The items go into one cell, because an order can have any number of them.

Table 1. Orders in the unnormalized form.

\widths 14,18,18,50

| order_id | customer_name | customer_mobile | items (item, price, qty) |
|---|---|---|---|
| LT-1001 | Ana Cruz | 0917 111 2222 | Comforter ₱150 × 2; Blanket ₱100 × 1 |
| LT-1002 | Ben Reyes | 0918 333 4444 | Comforter ₱150 × 1 |
| LT-1003 | Ana Cruz | 0917 111 2222 | Curtains ₱120 × 1; Blanket ₱100 × 2 |

**Problem:** the items cell holds a list, not one value. The system cannot add up the blankets, find every order with a comforter, or change one quantity without rewriting the whole cell.

## Step 2: First Normal Form (1NF)

**Rule:** every cell holds one value, and there are no repeating groups.

**What was done:** each item gets its own row. A row is now identified by the order and the item together, so the primary key is (order_id, item).

Table 2. Order items in the first normal form.

\widths 14,17,17,16,14,10

| order_id (PK) | item (PK) | customer_name | customer_mobile | price | qty |
|---|---|---|---|---|---|
| LT-1001 | Comforter | Ana Cruz | 0917 111 2222 | ₱150 | 2 |
| LT-1001 | Blanket | Ana Cruz | 0917 111 2222 | ₱100 | 1 |
| LT-1002 | Comforter | Ben Reyes | 0918 333 4444 | ₱150 | 1 |
| LT-1003 | Curtains | Ana Cruz | 0917 111 2222 | ₱120 | 1 |
| LT-1003 | Blanket | Ana Cruz | 0917 111 2222 | ₱100 | 2 |

**Problem:** the same facts are repeated. Ana Cruz's name and number appear four times, and "Blanket costs ₱100" appears twice. If the blanket price changes, every blanket row must be changed, and missing one leaves two different prices for the same item.

## Step 3: Second Normal Form (2NF)

**Rule:** 1NF, and every non-key column depends on the whole key, not on only part of it.

The key is (order_id, item). Each column was checked:

Table 3. What each column depends on.

\widths 26,34,40

| Column | Depends on | Whole key? |
|---|---|---|
| qty | order_id and item (how many of this item on this order) | Yes |
| customer_name, customer_mobile | order_id only | No: part of the key |
| price | item only | No: part of the key |

**What was done:** the columns that depend on only part of the key moved to their own tables.

Table 4. ORDERS (key: order_id).

\widths 30,35,35

| order_id (PK) | customer_name | customer_mobile |
|---|---|---|
| LT-1001 | Ana Cruz | 0917 111 2222 |
| LT-1002 | Ben Reyes | 0918 333 4444 |
| LT-1003 | Ana Cruz | 0917 111 2222 |

Table 5. ITEMS (key: item).

\widths 50,50

| item (PK) | price |
|---|---|
| Comforter | ₱150 |
| Blanket | ₱100 |
| Curtains | ₱120 |

Table 6. ORDER_ITEMS (key: order_id + item).

\widths 34,33,33

| order_id (PK, FK) | item (PK, FK) | qty |
|---|---|---|
| LT-1001 | Comforter | 2 |
| LT-1001 | Blanket | 1 |
| LT-1002 | Comforter | 1 |
| LT-1003 | Curtains | 1 |
| LT-1003 | Blanket | 2 |

Each price is now written once, and the quantities stay with their order and item.

**Problem left:** in ORDERS, Ana Cruz's name and number still appear twice, once for each of her orders.

## Step 4: Third Normal Form (3NF)

**Rule:** 2NF, and no non-key column depends on another non-key column.

In ORDERS, the customer's name and mobile number do not really depend on the order. They depend on who the customer is: order_id → customer → name and mobile. This is a transitive dependency.

**What was done:** the customer gets a table of their own with a customer_id. ORDERS keeps only the customer_id, as a foreign key.

Table 7. CUSTOMERS (key: customer_id).

\widths 30,35,35

| customer_id (PK) | name | mobile |
|---|---|---|
| C-01 | Ana Cruz | 0917 111 2222 |
| C-02 | Ben Reyes | 0918 333 4444 |

Table 8. ORDERS (key: order_id).

\widths 50,50

| order_id (PK) | customer_id (FK) |
|---|---|
| LT-1001 | C-01 |
| LT-1002 | C-02 |
| LT-1003 | C-01 |

ITEMS and ORDER_ITEMS stay as they were in Step 3; they had no transitive dependency.

**Result:** every fact is stored once. Ana Cruz's number is in one row, so changing it updates all her orders. Each price is in one row. Every column depends on the key, the whole key, and nothing but the key.

## Summary

Table 9. The example at each step.

\widths 14,40,46

| Form | Tables | What it fixed |
|---|---|---|
| UNF | 1 table, a list inside a cell | — |
| 1NF | 1 table, one row per item | One value per cell |
| 2NF | ORDERS, ITEMS, ORDER_ITEMS | Customer and price no longer depend on only part of the key |
| 3NF | CUSTOMERS, ORDERS, ITEMS, ORDER_ITEMS | Customer details no longer depend on the order |

## How This Appears in Palaba

The four tables of the example are real Palaba tables:

Table 10. The example tables in the Palaba database.

\widths 30,30,40

| Example table | Palaba table | Extra columns in Palaba |
|---|---|---|
| CUSTOMERS | customers | address, landmark, location pin |
| ORDERS | orders | service, status, weight, dates, rider |
| ITEMS | bulky_items | the owner edits this list in Settings |
| ORDER_ITEMS | order_bulky_items | its own id, plus the label and price as charged |

**One deliberate difference:** order_bulky_items also stores the price on the day of the order. It is not a repeat of the price list. The price list says what the shop charges today; this column says what this customer was charged. It depends on the order item, so it still follows 3NF, and changing a price in Settings never changes an old bill.
