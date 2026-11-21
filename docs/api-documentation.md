# SmartScale API Documentation

The SmartScale backend provides a versioned RESTful API under `/api/v1` and a high-frequency WebSocket streaming endpoint for digital weighing machines.

Interactive Swagger UI is available at: `http://localhost:8000/api/v1/docs`  
ReDoc UI is available at: `http://localhost:8000/api/v1/redoc`

---

## 1. Authentication (`/api/v1/auth`)

### `POST /api/v1/auth/login`
Authenticates an operator or administrator and issues a signed JWT access token.
- **Request Body:**
  ```json
  {
    "email": "admin@smartscale.com",
    "password": "admin123"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer",
    "user": {
      "id": 1,
      "name": "System Administrator",
      "email": "admin@smartscale.com",
      "role": "ADMINISTRATOR",
      "is_active": true
    }
  }
  ```

### `GET /api/v1/auth/me`
Retrieves currently authenticated user profile. Requires Bearer Token.

---

## 2. Component Products (`/api/v1/products`)

### `GET /api/v1/products`
Lists products with optional query filters.
- **Query Params:** `search`, `category_id`, `is_active`, `skip`, `limit`
- **Response:** Array of `ProductResponse` objects with `total_stock_on_hand` and `active_weight_profile`.

### `POST /api/v1/products`
Creates a new physical component product.
- **Request Body:**
  ```json
  {
    "sku": "M3-SCREW-10MM",
    "name": "M3 Steel Screw 10mm",
    "category_id": 1,
    "unit": "Pieces",
    "minimum_stock": 200,
    "is_active": true
  }
  ```

---

## 3. Weight Calibration (`/api/v1/calibration` & `/products/{id}/weight-profiles`)

### `POST /api/v1/calibration/calculate`
Calculates Average Piece Weight (APW) and validates scale resolution quality before saving.
- **Request Body:**
  ```json
  {
    "reference_quantity": 100,
    "reference_net_weight_g": 100.0,
    "scale_division_g": 1.0
  }
  ```
- **Response:**
  ```json
  {
    "reference_quantity": 100,
    "reference_net_weight_g": 100.0,
    "average_piece_weight_g": 1.0,
    "resolution_ratio_pct": 100.0,
    "quality_warning": "...",
    "is_suitable": true
  }
  ```

### `POST /api/v1/products/{id}/weight-profiles`
Creates a versioned weight profile for a product.

### `POST /api/v1/weight-profiles/{id}/activate`
Activates the chosen calibration profile and atomically deactivates previous versions for that product.

---

## 4. Weighing Sessions (`/api/v1/weighing`)

### `POST /api/v1/weighing/sessions`
Initializes a new weighing operation.
- **Request Body:**
  ```json
  {
    "product_id": 1,
    "transaction_type": "INWARD",
    "storage_location_id": 1,
    "device_id": 1
  }
  ```

### `POST /api/v1/weighing/sessions/{id}/capture-tare`
Captures current gross platform weight as container tare weight.

### `GET /api/v1/weighing/sessions/{id}/preview`
Returns real-time piece count estimate, net weight, stability status, and projected stock.

### `POST /api/v1/weighing/sessions/{id}/confirm`
Explicit operator confirmation that commits the weighing session to the inventory ledger.
- **Request Body:**
  ```json
  {
    "idempotency_key": "CONFIRM-SESS-01-TIMESTAMP",
    "supplier_reference": "PO-9901",
    "notes": "Box 1 of 5"
  }
  ```

---

## 5. Real-Time WebSocket Scale Stream

### `WS /api/v1/scales/{device_id}/stream`
Continuously streams normalized scale telemetry at ~10 Hz:
```json
{
  "device_id": 1,
  "weight_g": 550.00,
  "gross_weight_g": 550.00,
  "tare_weight_g": 50.00,
  "net_weight_g": 500.00,
  "unit": "g",
  "stable": true,
  "status": "CONNECTED",
  "received_at": "2026-11-19T16:30:00.000Z",
  "reading_id": "8b5f3a09-e85d-4a11-8be5-6be54ffcfda1",
  "raw_message": "ST,GS,+000.550kg\r\n",
  "is_stale": false
}
```

---

## 6. Inventory Operations (`/api/v1/inventory`)

- `GET /api/v1/inventory/balances`: Real-time stock on hand per bin.
- `POST /api/v1/inventory/receive`: Inward stock receipt.
- `POST /api/v1/inventory/issue`: Outward issue (rejects negative balance).
- `POST /api/v1/inventory/adjust`: Physical discrepancy reconciliation (requires audit reason).
- `POST /api/v1/inventory/transfer`: Relocate stock between storage bins.
- `GET /api/v1/inventory/transactions`: Immutable transaction ledger.
