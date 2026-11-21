#!/usr/bin/env python
"""
SmartScale - Physical Scale COM Port Auto-Detection & Diagnostic Tool
===================================================================
Run this utility on Windows to detect and diagnose connected digital weighing
machines (such as PHOENIX SMART 8/20) over USB/RS232 serial interfaces.

Usage:
    python scripts/diagnose_scale.py
    python scripts/diagnose_scale.py --port COM3 --baud 9600 --duration 10
"""
import argparse
import sys
import os
import time
from datetime import datetime

# Add root directory to sys.path so we can import backend hardware modules
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

try:
    import serial
    import serial.tools.list_ports
except ImportError:
    print("[ERROR] PySerial is not installed. Run: pip install pyserial")
    sys.exit(1)

from backend.app.hardware.parsers import ScaleMessageParser


def list_com_ports():
    """Scan and display all available COM ports on the Windows machine."""
    ports = list(serial.tools.list_ports.comports())
    if not ports:
        print("[!] No COM ports detected on this workstation.")
        return []

    print("\n" + "=" * 60)
    print("  DETECTED SERIAL / COM PORTS")
    print("=" * 60)

    # Sort ports so USB / FTDI / CH340 / CP210x hardware ports come first
    def port_priority(p):
        desc = (p.description or "").lower()
        hwid = (p.hwid or "").lower()
        if "bluetooth" in desc or "bthenum" in hwid:
            return 2
        return 0

    sorted_ports = sorted(ports, key=port_priority)

    for p in sorted_ports:
        desc = p.description or "No description"
        hwid = p.hwid or "No HWID"
        is_bt = "bluetooth" in desc.lower() or "bthenum" in hwid.lower()
        tag = "[PHYSICAL/USB]" if not is_bt else "[BLUETOOTH]"
        print(f"  * {p.device:<8} | {tag:<14} | {desc}")
    print("=" * 60 + "\n")
    return [p.device for p in sorted_ports]


def probe_port(port_name: str, baud_rate: int = 9600, timeout: float = 1.0):
    """Attempt opening a serial port and check for incoming bytes."""
    try:
        ser = serial.Serial(
            port=port_name,
            baudrate=baud_rate,
            bytesize=serial.EIGHTBITS,
            parity=serial.PARITY_NONE,
            stopbits=serial.STOPBITS_ONE,
            timeout=timeout,
        )
        time.sleep(0.5)
        raw_bytes = ser.read(128)
        ser.close()
        return len(raw_bytes) > 0, raw_bytes
    except Exception as e:
        return False, str(e)


def auto_scan_scale(available_ports):
    """Scan candidate ports across common scale baud rates."""
    candidate_bauds = [9600, 4800, 2400, 19200, 115200]
    print("[*] Probing serial ports for active digital scale stream...")

    active_configs = []
    for port in available_ports:
        # Skip virtual bluetooth ports if description matches
        for baud in candidate_bauds:
            sys.stdout.write(f"\r  Testing {port} @ {baud} baud... ")
            sys.stdout.flush()
            has_data, payload = probe_port(port, baud, timeout=0.8)
            if has_data and isinstance(payload, bytes):
                print(f"\n[+] Active data found on {port} at {baud} baud! Sample ({len(payload)} bytes): {payload[:40]}")
                active_configs.append((port, baud))
                break

    sys.stdout.write("\r" + " " * 50 + "\r")
    sys.stdout.flush()
    return active_configs


def monitor_scale_stream(port_name: str, baud_rate: int = 9600, duration: int = 20):
    """Open port and parse live readings with MultiFormatParser."""
    print(f"\n[+] Opening {port_name} at {baud_rate} baud for {duration} seconds...")
    print("  Press Ctrl+C at any time to stop monitoring.\n")
    print(f"{'TIMESTAMP':<12} | {'RAW STRING':<24} | {'NET (g)':<10} | {'STABLE':<8} | {'STATUS':<12}")
    print("-" * 75)

    parser = ScaleMessageParser()
    start_time = time.time()
    readings_count = 0

    try:
        with serial.Serial(
            port=port_name,
            baudrate=baud_rate,
            bytesize=serial.EIGHTBITS,
            parity=serial.PARITY_NONE,
            stopbits=serial.STOPBITS_ONE,
            timeout=1.0,
        ) as ser:
            ser.reset_input_buffer()
            while time.time() - start_time < duration:
                raw_line = ser.readline()
                if not raw_line:
                    continue

                ts = datetime.now().strftime("%H:%M:%S.%f")[:12]
                raw_str = raw_line.decode("ascii", errors="replace").strip()
                if not raw_str:
                    continue

                readings_count += 1
                parsed = parser.parse(raw_str)
                if parsed:
                    net_g = f"{parsed.net_weight_g:.2f}"
                    stable = "YES" if parsed.stable else "NO"
                    status = parsed.status
                else:
                    net_g = "PARSE ERR"
                    stable = "-"
                    status = "UNRECOGNIZED"

                print(f"{ts:<12} | {raw_str[:24]:<24} | {net_g:<10} | {stable:<8} | {status:<12}")

    except KeyboardInterrupt:
        print("\n[*] Monitoring stopped by user.")
    except Exception as e:
        print(f"\n[!] Serial Communication Error: {e}")

    print("\n" + "=" * 60)
    print(f"  Summary: Received {readings_count} frames from {port_name}.")
    print("=" * 60)


def main():
    parser = argparse.ArgumentParser(description="SmartScale Physical Scale Diagnostic Tool")
    parser.add_argument("--port", type=str, default=None, help="COM port (e.g. COM3)")
    parser.add_argument("--baud", type=int, default=9600, help="Baud rate (default: 9600)")
    parser.add_argument("--duration", type=int, default=30, help="Monitoring duration in seconds")
    parser.add_argument("--scan", action="store_true", help="Auto-scan all COM ports for data")
    args = parser.parse_args()

    print("============================================================")
    print("  SmartScale - Physical Weighing Machine Diagnostic Tool   ")
    print("============================================================")

    ports = list_com_ports()
    if not ports:
        print("[!] No physical COM ports found. Connect scale via USB/RS232 and try again.")
        return

    target_port = args.port
    target_baud = args.baud

    if not target_port:
        if args.scan or len(ports) > 1:
            active = auto_scan_scale(ports)
            if active:
                target_port, target_baud = active[0]
            else:
                target_port = ports[0]
                print(f"[*] No streaming data detected during probe. Defaulting to first port: {target_port}")
        else:
            target_port = ports[0]

    monitor_scale_stream(target_port, target_baud, args.duration)


if __name__ == "__main__":
    main()
