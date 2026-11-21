# SmartScale Inventory Management System - System Architecture

## 1. System Overview

SmartScale is a weight-based inventory counting and tracking system designed to run on a local Windows 10/11 workstation without requiring an internet connection. It calculates physical piece counts of small hardware items (screws, bolts, fasteners, electronic components) from high-precision digital scale measurements using a calibrated Average Piece Weight (APW).

```
+-------------------------------------------------------------+
|               PHYSICAL / MOCK WEIGHING SCALE                |
|  - PHOENIX SMART 8/20 (RS232 / USB Virtual COM Port)        |
|  - MockScaleProvider (Simulated hardware for test/dev)       |
+-------------------------------------------------------------+
                              |
                              | Raw Serial ASCII Stream
                              v
+-------------------------------------------------------------+
|            PYTHON HARDWARE COMMUNICATION LAYER              |
|  - SerialScaleProvider / MockScaleProvider (ScaleProvider)  |
|  - SerialParser & Format Auto-detection                     |
|  - Software & Hardware Stability Detectors                  |
|  - Reconnection Manager & Health Monitor                    |
+-------------------------------------------------------------+
                              |
                              | NormalizedReading Contract
                              v
+-------------------------------------------------------------+
|                     FASTAPI BACKEND                         |
|  - WebSocket Streaming Hub (/api/v1/scales/{id}/stream)     |
|  - Automatic Counting Engine (Decimal Precision)            |
|  - Weighing Session Manager (Tare & Idempotent Confirmation)|
|  - Inventory Ledger & Atomic Balance Service                |
|  - Product & Calibration Versioning Manager                 |
|  - JWT Security & Role-Based Access Control (RBAC)          |
+-------------------------------------------------------------+
                              |
             +----------------+----------------+
             |                                 |
             v                                 v
+-----------------------------+   +---------------------------+
|    POSTGRESQL DATABASE      |   |  REACT + TYPESCRIPT UI    |
| - Transaction Ledger        |   | - Industrial Live Weighing|
| - Location Balances         |   | - Calibration Workflow    |
| - Calibration Profiles      |   | - Inventory Operations    |
| - Audit Logs & History      |   | - Low-Stock & Reports     |
+-----------------------------+   +---------------------------+
```

---

## 2. Hardware Communication Layer

### ScaleProvider Interface
The application abstracts all physical weighing hardware behind the `ScaleProvider` base class:
- **`connect()`**: Opens serial or mock port, validates readiness.
- **`disconnect()`**: Safely closes port resources and marks status `DISCONNECTED`.
- **`get_latest_reading()`**: Returns the most recent `NormalizedReading`.
- **`stream_readings()`**: Async generator yielding real-time normalized readings.
- **`zero()` / `tare()`**: Dispatches zero or tare requests if supported by the scale hardware.

### Normalized Reading Contract
All scale models output standardized JSON readings:
```json
{
  "device_id": 1,
  "weight_g": 250.00,
  "gross_weight_g": 250.00,
  "tare_weight_g": 0.00,
  "net_weight_g": 250.00,
  "unit": "g",
  "stable": true,
  "status": "CONNECTED",
  "received_at": "2026-11-19T16:00:00.000Z",
  "reading_id": "4a7bfd38-2a1c-4b55-8d59-001a1c96a12b",
  "raw_message": "ST,GS,+000250.0g\r\n"
}
```

### Stability Engine
Scale readings fluctuate as objects are loaded onto the platform. The system supports:
1. **Hardware Stability:** Inspects status flags embedded in the scale's serial packet (e.g. `ST` vs `US`).
2. **Software Stability:** When the scale does not transmit a stability flag, a sliding time window (default 800ms) analyzes standard deviation and maximum spread. Readings are marked `stable: true` only when weight variations remain within the scale's configured division tolerance `stability_tolerance_g`.

---

## 3. Automatic Counting Engine

The counting engine guarantees mathematical precision:
$$\text{Net Weight} = \text{Gross Weight} - \text{Container Tare Weight}$$
$$\text{Estimated Quantity} = \frac{\text{Net Weight}}{\text{Average Piece Weight (APW)}}$$
$$\text{Rounded Quantity} = \text{Round}(\text{Estimated Quantity})$$

### Quality & Resolution Validation
Before accepting a weight-based count:
1. **Active Calibration:** The product must possess an active, approved `product_weight_profiles` entry.
2. **Positive Weights:** $\text{APW} > 0$ and $\text{Net Weight} \ge 0$.
3. **Resolution Warning:** If the scale division $d$ (e.g. 1.0 g) is greater than $20\%$ of the item's APW (e.g. APW = 2.0 g, ratio = 50%), the system raises a `RESOLUTION_WARNING` alerting the operator that individual piece counting will have significant statistical variance.
4. **Minimum Load:** Rejects samples below scale minimum load limit.

---

## 4. Weighing Session Lifecycle & Idempotency

Live scale readings never automatically modify stock balances.
Every stock change requires a structured **Weighing Session**:

```
[ Operator Selects Product & Type ]
                |
                v
       ( Session CREATED )
                |
                v
[ Capture Tare / Zero Container ]
                |
                v
    ( Session WAITING_FOR_WEIGHT )
                |
                v
[ Components Placed on Scale & Stable ]
                |
                v
       ( Session READY )
                |
                v
[ Operator Clicks Confirm (Sends Idempotency-Key) ]
                |
                v
   +------------+------------+
   |                         |
Valid Session          Duplicate/Invalid
   |                         |
Atomic DB Transaction        Reject with 409 Conflict
   |
   |-> 1. Insert inventory_transactions row
   |-> 2. Update/Upsert inventory_balances row
   |-> 3. Mark weighing_sessions CONFIRMED
   v
( Stock Updated )
```

---

## 5. Storage Hierarchy & Inventory Balances

Inventory is tracked per storage location:
- **Warehouse** (e.g., Main Facility)
  - **Zone** (e.g., Zone A - Fasteners)
    - **Rack** (e.g., Rack 04)
      - **Shelf** (e.g., Shelf B)
        - **Bin** (e.g., Bin 12)

Every location has a unique `location_code`. The table `inventory_balances` enforces a unique constraint on `(product_id, storage_location_id)`.
All stock mutations are written to `inventory_transactions` (the permanent audit ledger), and the location balance is updated within the same atomic database transaction.
Negative stock is rejected unless an explicit administrative override flag is supplied.
