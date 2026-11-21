# Hardware Integration Guide: PHOENIX SMART 8/20 Weighing Scale

This document specifies the integration steps, communication settings, packet formats, and verification instructions for connecting digital weighing machines to the SmartScale Inventory System.

---

## 1. Machine Identification

- **Target Model:** PHOENIX SMART 8/20
- **Manufacturer:** Nitiraj Engineers Ltd. / Phoenix Scales
- **Capacity:** Typically 8 kg or 20 kg (check machine nameplate)
- **Scale Division ($e = d$):** Typically 0.5 g, 1 g, or 2 g (check nameplate)
- **Interface Ports:** RS-232 DB9 Female or USB Type-B (Virtual COM Port via FTDI / CH340 / CP2102)

---

## 2. Windows COM Port Discovery

When connecting the scale to the Windows PC:
1. Open Windows Device Manager (`devmgmt.msc`).
2. Expand the **Ports (COM & LPT)** node.
3. Plug in the USB cable or RS232-to-USB adapter from the Phoenix scale.
4. Note the newly appeared port (e.g., `COM3`, `COM4`).
5. If the device shows a yellow warning triangle, install the appropriate USB-UART bridge driver:
   - FTDI VCP Drivers: `https://ftdichip.com/drivers/vcp-drivers/`
   - CH340 / CH341 Drivers
   - Silicon Labs CP210x Drivers

---

## 3. Serial Communication Configuration

Industrial Phoenix scales use standard asynchronous serial communication. Verify the following parameters against the scale's technical manual or calibration menu:

| Parameter | Default Target | Common Alternatives |
| :--- | :--- | :--- |
| **Baud Rate** | **9600** bps | 2400, 4800, 19200 |
| **Data Bits** | **8** | 7 |
| **Parity** | **None (N)** | Even (E), Odd (O) |
| **Stop Bits** | **1** | 2 |
| **Flow Control** | **None** | XON/XOFF, RTS/CTS |
| **Terminator** | `\r\n` (CRLF) | `\r` (CR) or `\n` (LF) |

---

## 4. Transmission Modes & Packet Formats

### Mode A: Continuous Streaming Output
In continuous mode, the scale sends 5 to 20 ASCII updates per second.

**Common Phoenix ASCII Packet Format 1 (Standard):**
```
ST,GS,+000.250kg\r\n
ST,NT,+000.200kg\r\n
US,GS,+000.245kg\r\n
OL,GS,+999.999kg\r\n
```
- `ST`: Stable reading
- `US`: Unstable reading
- `OL`: Overload condition
- `GS` / `GW`: Gross weight
- `NT` / `NW`: Net weight
- Sign: `+` or `-`
- Weight value: fixed-width numeric string with decimal point
- Unit: `kg` or `g`

**Common Phoenix ASCII Packet Format 2 (Compact/Toledo):**
```
=000.250\r\n
=002.500\r\n
```

**Common Phoenix ASCII Packet Format 3 (Direct Weight with Status):**
```
WT: 250.0g ST\r\n
```

### Mode B: Manual PRINT-Triggered Transmission
In PRINT mode, the scale only transmits a packet when the operator presses the physical **PRINT** button on the scale indicator. The system buffers and captures this as a single confirmed reading.

---

## 5. Serial Verification with Terminal (PuTTY / Windows Terminal)

Before launching the SmartScale application with a physical COM port:
1. Open PuTTY.
2. Select **Serial** connection type.
3. Enter `COMx` (e.g. `COM3`) and Speed `9600`.
4. Click **Open**.
5. Place a test weight on the scale:
   - Check if text scrolls continuously or prints when pressing the scale's PRINT button.
   - Save sample lines into a test file for verification.
6. **IMPORTANT:** Close PuTTY completely before launching the SmartScale service, as Windows serial COM ports cannot be shared simultaneously.

---

## 6. Software Mock Provider (For Hardware-Free Development)

When physical hardware is unavailable or disconnected, `MockScaleProvider` simulates all scale behavior:
- Set simulated weight to any value in grams or kilograms.
- Toggle between `STABLE` and `UNSTABLE` readings.
- Simulate tare and zeroing.
- Simulate scale disconnection and reconnection.
- Simulate overload (`OL`) conditions.
- Test software stability algorithms with Gaussian noise simulation.
