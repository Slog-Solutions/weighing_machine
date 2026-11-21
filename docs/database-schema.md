# SmartScale Database Schema Documentation

## 1. Relational Entity Diagram

```
+------------------+          +-----------------------+
|    categories    | 1      * |       products        |
|------------------|--------->|-----------------------|
| id (PK)          |          | id (PK)               |
| name (UNIQUE)    |          | sku (UNIQUE)          |
| description      |          | name                  |
| created_at       |          | category_id (FK)      |
+------------------+          | unit                  |
                              | minimum_stock         |
                              | is_active             |
                              +-----------------------+
                                   | 1            | 1
                                   |              |
                                   | *            | *
        +--------------------------+              +-----------------------+
        v                                                                 v
+-----------------------------+                           +--------------------------------+
|   product_weight_profiles   |                           |       inventory_balances       |
|-----------------------------|                           |--------------------------------|
| id (PK)                     |                           | id (PK)                        |
| product_id (FK)             |                           | product_id (FK)                |
| profile_name                |                           | storage_location_id (FK)       |
| average_piece_weight_g      |                           | quantity_on_hand               |
| reference_quantity          |                           | updated_at                     |
| reference_net_weight_g      |                           | UNIQUE(product_id, location_id)|
| lot_number                  |                           +--------------------------------+
| sample_count                |                                           ^
| is_active (BOOL)            |                                           | 1
| created_by (FK users)       |                                           |
| created_at                  |                                           | *
+-----------------------------+                           +--------------------------------+
                                                          |       storage_locations        |
+-----------------------------+                           |--------------------------------|
|     weighing_sessions       |                           | id (PK)                        |
|-----------------------------|                           | warehouse_id (FK)              |
| id (PK)                     |                           | parent_location_id (FK self)   |
| session_number (UNIQUE)     |                           | location_code (UNIQUE)         |
| product_id (FK)             |                           | location_type (BIN/SHELF/etc)  |
| weight_profile_id (FK)      |                           | description                    |
| device_id (FK)              |                           | is_active                      |
| transaction_type            |                           +--------------------------------+
| storage_location_id (FK)    |                                           ^
| tare_weight_g               |                                           | *
| gross_weight_g              |                                           | 1
| net_weight_g                |                           +--------------------------------+
| estimated_quantity          |                           |           warehouses           |
| stable (BOOL)               |                           |--------------------------------|
| status (CREATED/READY/CONF) |                           | id (PK)                        |
| operator_id (FK users)      |                           | name (UNIQUE)                  |
| created_at                  |                           | address                        |
| confirmed_at                |                           | is_active                      |
+-----------------------------+                           +--------------------------------+
        | 1
        |
        | 0..1
        v
+-----------------------------------+
|      inventory_transactions       |
|-----------------------------------|
| id (PK)                           |
| transaction_number (UNIQUE)       |
| product_id (FK)                   |
| storage_location_id (FK)          |
| weighing_session_id (FK, UNIQUE)  |
| transaction_type                  |
| quantity_delta (INT, +/-)         |
| gross_weight_g                    |
| tare_weight_g                     |
| net_weight_g                      |
| average_piece_weight_g            |
| reference_profile_id (FK)         |
| supplier_reference                |
| notes                             |
| idempotency_key (UNIQUE)          |
| created_by (FK users)             |
| created_at                        |
+-----------------------------------+
```

---

## 2. Table Specifications

### `users`
- Stores administrative and operational credentials.
- Roles: `ADMINISTRATOR`, `INVENTORY_MANAGER`, `OPERATOR`.
- Passwords hashed using bcrypt.

### `products`
- Master component directory.
- `sku` is globally unique and indexed.
- `unit`: Default "Pieces".

### `product_weight_profiles`
- Versioned calibration history.
- Only **one** profile per product can have `is_active = True`.
- `average_piece_weight_g`: Verified using Decimal arithmetic.

### `inventory_balances`
- Holds the authoritative real-time physical quantity per bin/location.
- Enforces composite unique constraint on `(product_id, storage_location_id)`.
- Mutated only in tandem with an `inventory_transactions` record in the same atomic transaction.

### `inventory_transactions`
- The permanent, immutable audit ledger.
- `idempotency_key` guarantees that repeated clicks or network retries do not duplicate inventory movements.
- Stores weight snapshot (`gross_weight_g`, `tare_weight_g`, `net_weight_g`, `average_piece_weight_g`).

### `scale_devices`
- Hardware configuration parameters for attached digital weighing machines (COM port, baud rate, capacity, division, stability tolerance).
