# SmartScale Inventory System - Operator & Administrator User Guide

## 1. Introduction

SmartScale is an automated, weight-based inventory counting system for small components (screws, fasteners, electronic parts). Instead of manually counting hundreds of individual pieces, the system uses high-precision scale measurements and a calibrated Average Piece Weight (APW) to calculate stock quantities instantly.

---

## 2. Getting Started & Sign In

1. Open your browser and navigate to `http://localhost:5173`.
2. Enter your credentials on the login screen:
   - **Default Administrator Email:** `admin@smartscale.com`
   - **Default Password:** `admin123`
   - *(You can click "Fill Admin Credentials" for rapid demo testing).*
3. Click **Sign In to Workstation**.

---

## 3. Calibrating Average Piece Weight (APW)

Before a product can be counted by weight, its APW must be calibrated:

1. Click **Weight Calibration** in the sidebar.
2. Select the component product (e.g. `M3 Steel Screw 10mm`).
3. Enter the known reference quantity you counted by hand (e.g., `100 pieces`).
4. Place your empty container on the scale platform and click **Capture Tare** (or press `Space`).
5. Put the 100 sample pieces inside the container.
6. Verify the reading stabilizes (the indicator changes to **SCALE STABLE** with an acoustic harmonic chime).
7. Review the calculated APW and resolution warning indicator.
8. Click **Save & Activate Profile**.

> **Important Note:** A product must have an active calibrated APW profile before it can be counted in the Live Weighing station.

---

## 4. Live Weighing Workflow (Stock Inward, Outward & Cycle Count)

1. Click **Live Weighing** in the sidebar.
2. **Left Panel (Setup):**
   - Choose operation:
     - **Inward (Receive):** Increments on-hand stock from suppliers.
     - **Outward (Issue):** Decrements on-hand stock for production (prevents negative balances).
     - **Verify (Cycle Count):** Reconciles measured stock with recorded book balance.
   - Select the component product (or scan its barcode tag with a USB/Bluetooth scanner).
   - Select the target storage bin location (or scan the bin's shelf barcode).
   - Place your empty container on the scale and click **Capture Container Tare** (or tap `Space`).
3. **Center Panel (Scale Display):**
   - Place the components into the container.
   - Observe the large digital LED readout.
   - Watch the stability badge turn from **SETTLING...** to **READING STABLE**.
   - The system instantly calculates the unrounded and rounded piece count.
4. **Right Panel (Audit & Confirm):**
   - Inspect the projected stock:
     - For **Inward/Outward**: `Current Stock -> Session Delta -> After Confirm`.
     - For **Cycle Count**: `Recorded Book Stock -> Measured Stock -> Variance (Surplus / Deficit)`.
   - In **Blind Count Mode**, the book stock is masked (`[Blind Mode]`) until parts are placed on the scale, eliminating confirmation bias.
   - Provide an operational note or supplier reference.
   - When the reading is stable and green, click **Confirm** (or press `Ctrl+Enter`).
   - The transaction is committed to the ledger, audit trail is recorded, and the location balance updates atomically.

---

## 5. Industrial Workstation Hotkeys & Audio Feedback

To facilitate high-throughput packing and kitting operations where operators wear protective gloves:

- **Workstation Keyboard Shortcuts:**
  - `Spacebar`: Capture Container Tare (when not typing in a text field).
  - `Ctrl + Enter`: Confirm current stable weighing session.
  - `Escape`: Reset container tare to zero.
- **Synthesized Acoustic Feedback:**
  - **Chime (Dual-Tone 587Hz / 880Hz):** Plays when scale weight settles and becomes stable.
  - **Beep (1400Hz):** Plays on successful USB/Bluetooth barcode scanner read.
  - **Success Chord (Major 4-Chord):** Plays upon transaction ledger commitment.
  - **Alert Tone (220Hz):** Plays on scale overload, underload, or confirmation failure.

---

## 6. Hands-Free Barcode Scanning & Label Tag Printing

1. **Barcode Tag Printing:**
   - On the **Products** page or **Warehouses & Bins** page, click the green **Tag** icon on any item.
   - Select your thermal printer label size:
     - `50x25mm Bin`: Compact shelf tag.
     - `70x36mm Standard`: Component bag / tote label.
     - `100x50mm Box`: Large carton label.
   - Click **Print Label** for crisp, vector Code 39 barcode output.
2. **Keyboard-Wedge USB / Bluetooth Barcode Scanners:**
   - Any standard handheld scanner connected to the workstation PC functions automatically.
   - In the Live Weighing screen, simply pull the scanner trigger on a product box or storage bin.
   - SmartScale captures the high-frequency keystrokes, sounds a confirmation chirp, and selects the matching product or storage location instantly.

---

## 7. System Audit Trail & Accountability

For strict inventory compliance, aerospace, automotive, or medical manufacturing standards:

1. Click **Audit Trail** in the sidebar (Managers and Administrators).
2. Filter by Entity (`INVENTORY`, `CALIBRATION`, `USER`, `PRODUCT`, `SCALE`) or Action.
3. Every profile activation, manual stock adjustment, cycle count variance, and operator identity modification is logged with:
   - Exact UTC timestamp and workstation actor.
   - Structured JSON diff displaying `Previous Values` vs `New Values`.

---

## 8. Multi-Scale Device Switching & Physical Hardware

1. In the header of the **Live Weighing** page, use the **Scale Device** selector dropdown to switch between multiple connected scale platforms (e.g., Micro-Precision Scale vs Bench Platform).
2. To configure or test serial connections, navigate to **Scale Devices**:
   - **Physical Scale (Phoenix SMART 8/20):**
     - Select **Physical RS232 / USB Port**.
     - Set COM port (`COM3`) and Baud Rate (`9600`).
     - Click **Apply Port Connection Settings**.
   - **Mock Scale Simulator (Interactive Test Bench):**
     - Select **Mock Scale Provider**.
     - Use the slider or quick presets (0g, 50g Tare, 250g, 550g) to simulate real-time weight.
     - Test stability toggles, overload conditions, or simulated cable disconnections.
3. **Command-Line Scale Diagnostic Tool:**
   - Run `python scripts\diagnose_scale.py --port COM3 --baud 9600` to inspect raw incoming serial ASCII frames directly from the Windows command line.
