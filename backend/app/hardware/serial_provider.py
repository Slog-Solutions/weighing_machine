"""
Physical Serial Hardware Provider for Weighing Scales
Communicates with Phoenix SMART 8/20 or compatible scales over RS232 / USB Virtual COM port.
Includes background continuous reader, automatic reconnect, stale data detection, and thread-safe reading buffer.
"""
from datetime import datetime, timezone
import logging
import threading
import time
from typing import Dict, List, Optional
import uuid
import sys

import serial
import serial.tools.list_ports

if sys.platform == "win32":
    import ctypes
    from ctypes import wintypes

    class _Win32CommWrapper:
        """Native Windows Win32 comm wrapper to bypass buggy CH340 SetCommState drivers."""
        def __init__(self, port: str):
            self.port = port
            self.handle = None

        def open(self) -> bool:
            port_path = f"\\\\.\\{self.port}"
            self.handle = ctypes.windll.kernel32.CreateFileW(
                port_path,
                0x80000000 | 0x40000000,  # GENERIC_READ | GENERIC_WRITE
                0,
                None,
                3,  # OPEN_EXISTING
                0,
                None,
            )
            if self.handle == -1 or self.handle == 0:
                self.handle = None
                return False

            class COMMTIMEOUTS(ctypes.Structure):
                _fields_ = [
                    ("ReadIntervalTimeout", wintypes.DWORD),
                    ("ReadTotalTimeoutMultiplier", wintypes.DWORD),
                    ("ReadTotalTimeoutConstant", wintypes.DWORD),
                    ("WriteTotalTimeoutMultiplier", wintypes.DWORD),
                    ("WriteTotalTimeoutConstant", wintypes.DWORD),
                ]

            timeouts = COMMTIMEOUTS(
                ReadIntervalTimeout=50,
                ReadTotalTimeoutMultiplier=0,
                ReadTotalTimeoutConstant=150,
                WriteTotalTimeoutMultiplier=0,
                WriteTotalTimeoutConstant=500,
            )
            ctypes.windll.kernel32.SetCommTimeouts(self.handle, ctypes.byref(timeouts))
            return True

        @property
        def is_open(self) -> bool:
            return self.handle is not None and self.handle != -1

        @property
        def in_waiting(self) -> int:
            return 1

        def read(self, size: int = 64) -> bytes:
            if not self.is_open:
                return b""
            buf = ctypes.create_string_buffer(size)
            read_bytes = wintypes.DWORD()
            res = ctypes.windll.kernel32.ReadFile(self.handle, buf, size, ctypes.byref(read_bytes), None)
            if res and read_bytes.value > 0:
                return buf.raw[: read_bytes.value]
            return b""

        def write(self, data: bytes) -> int:
            if not self.is_open:
                return 0
            written = wintypes.DWORD()
            res = ctypes.windll.kernel32.WriteFile(self.handle, data, len(data), ctypes.byref(written), None)
            return written.value

        def close(self) -> None:
            if self.handle:
                try:
                    ctypes.windll.kernel32.CloseHandle(self.handle)
                except Exception:
                    pass
                self.handle = None
else:
    _Win32CommWrapper = None

from backend.app.hardware.base import NormalizedReading, ScaleProvider, ScaleStatus
from backend.app.hardware.parsers import ScaleMessageParser
from backend.app.hardware.stability import StabilityDetector

logger = logging.getLogger(__name__)

_USB_SERIAL_HINTS = (
    "ch340",
    "ch341",
    "ftdi",
    "cp210",
    "pl2303",
    "prolific",
    "usb serial",
    "usb-serial",
    "silicon labs",
    "ttyusb",
    "ttyacm",
    "uart",
)


def list_available_ports() -> List[Dict[str, str]]:
    """
    Scan all serial/COM ports attached to the host machine.
    Prioritizes USB-to-Serial scale adapters ahead of legacy COM ports.
    """
    ports = []
    try:
        for info in serial.tools.list_ports.comports():
            desc = (info.description or "").strip()
            hwid = (info.hwid or "").strip()
            combined = f"{info.device} {desc} {hwid}".lower()
            is_usb = any(hint in combined for hint in _USB_SERIAL_HINTS) or "usb" in combined
            ports.append({
                "device": info.device,
                "description": desc or "Serial Port",
                "hwid": hwid,
                "is_usb_serial": is_usb,
            })
    except Exception as e:
        logger.warning(f"Failed to enumerate serial ports: {e}")

    # Sort USB serial adapters first, then by port name
    ports.sort(key=lambda p: (not p["is_usb_serial"], p["device"]))
    return ports


class SerialScaleProvider(ScaleProvider):
    """
    Manages physical RS232 / USB serial connection to the weighing scale.
    Supports explicit port ('COM4') or automatic port scanning ('AUTO'),
    with automatic fallback across any available USB-serial port when moved/unplugged.
    """

    def __init__(
        self,
        device_id: int = 1,
        port: str = "AUTO",
        baudrate: int = 9600,
        bytesize: int = 8,
        parity: str = "N",
        stopbits: float = 1.0,
        timeout: float = 1.0,
        stale_threshold_sec: float = 3.0,
        auto_reconnect: bool = True,
        reconnect_interval_sec: float = 2.0,
        auto_fallback: bool = True,
    ):
        self.device_id = device_id
        self.configured_port = port or "AUTO"
        self.port = self.configured_port
        self.baudrate = baudrate
        self.bytesize = bytesize
        self.parity = parity
        self.stopbits = stopbits
        self.timeout = timeout
        self.stale_threshold_sec = stale_threshold_sec
        self.auto_reconnect = auto_reconnect
        self.reconnect_interval_sec = reconnect_interval_sec
        self.auto_fallback = auto_fallback

        self._serial: Optional[serial.Serial] = None
        self._is_running = False
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()

        self._current_tare_g: float = 0.0
        self._latest_reading: Optional[NormalizedReading] = None
        self._last_received_time: float = 0.0
        self._status = ScaleStatus.DISCONNECTED

        self._parser = ScaleMessageParser(device_id=self.device_id)
        self._software_stability = StabilityDetector(tolerance_g=0.5, duration_ms=1000, min_samples=2)

        # Initialize default disconnected reading
        self._update_disconnected_reading()

    def connect(self) -> bool:
        """Open the serial port and start the background reader thread."""
        with self._lock:
            if self._is_running:
                return True

            self._is_running = True
            self._status = ScaleStatus.CONNECTING

        success = self._open_serial()
        self._thread = threading.Thread(target=self._reader_loop, daemon=True, name=f"SerialScale-{self.port}")
        self._thread.start()

        return success

    def disconnect(self) -> None:
        """Stop the reader thread and close the serial port."""
        self._is_running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

        self._close_serial()
        with self._lock:
            self._status = ScaleStatus.DISCONNECTED
            self._update_disconnected_reading()
        logger.info(f"Scale disconnected on port {self.port}")

    def is_connected(self) -> bool:
        with self._lock:
            if not self._is_running or self._serial is None or not self._serial.is_open:
                return False
            if time.time() - self._last_received_time > self.stale_threshold_sec:
                return False
            return True

    def get_latest_reading(self) -> NormalizedReading:
        with self._lock:
            if self._latest_reading and (time.time() - self._last_received_time > self.stale_threshold_sec):
                self._latest_reading.is_stale = True
                self._latest_reading.stable = False
            return self._latest_reading

    def zero(self) -> bool:
        """Send ZERO command to hardware scale (e.g. 'Z\r\n')."""
        with self._lock:
            if self._serial and self._serial.is_open:
                try:
                    self._serial.write(b"Z\r\n")
                    return True
                except Exception as e:
                    logger.error(f"Failed to send zero command: {e}")
        return False

    def tare(self, tare_g: Optional[float] = None) -> bool:
        """Capture container tare."""
        with self._lock:
            if tare_g is not None:
                self._current_tare_g = max(0.0, tare_g)
            elif self._latest_reading:
                self._current_tare_g = max(0.0, self._latest_reading.gross_weight_g)
            else:
                self._current_tare_g = 0.0

            if self._latest_reading:
                self._latest_reading.tare_weight_g = self._current_tare_g
                self._latest_reading.net_weight_g = max(0.0, self._latest_reading.gross_weight_g - self._current_tare_g)
        return True

    def _try_open_port(self, port_name: str):
        """Attempt to open a single serial port via PySerial or native Win32 fallback."""
        try:
            handle = serial.Serial(
                port=port_name,
                baudrate=self.baudrate,
                bytesize=self.bytesize,
                parity=self.parity,
                stopbits=self.stopbits,
                timeout=0.3,
            )
            logger.info(f"Opened serial port {port_name} at {self.baudrate} baud")
            return handle
        except (serial.SerialException, OSError) as e:
            logger.debug(f"PySerial could not open {port_name}: {e}. Attempting native Win32 fallback...")
            if sys.platform == "win32" and _Win32CommWrapper is not None:
                try:
                    win_wrapper = _Win32CommWrapper(port_name)
                    if win_wrapper.open():
                        logger.info(f"Successfully opened {port_name} via native Win32 fallback wrapper")
                        return win_wrapper
                except Exception as win_err:
                    logger.debug(f"Native Win32 fallback failed on {port_name}: {win_err}")
        return None

    def _probe_port_for_scale_data(self, handle, probe_sec: float = 0.5) -> bool:
        """Briefly read from an open port to see if recognizable scale weight ASCII packets arrive."""
        deadline = time.time() + probe_sec
        buf = bytearray()
        while time.time() < deadline:
            try:
                waiting = getattr(handle, "in_waiting", 1) or 1
                chunk = handle.read(min(waiting, 64))
                if chunk:
                    buf.extend(chunk)
                    text = buf.decode("ascii", errors="ignore")
                    for line in text.replace("\r", "\n").split("\n"):
                        if line.strip() and self._parser.parse(line.strip()) is not None:
                            return True
            except Exception:
                return False
            time.sleep(0.05)
        return False

    def _open_serial(self) -> bool:
        available = list_available_ports()
        available_names = [p["device"] for p in available]
        is_auto = not self.configured_port or self.configured_port.upper() == "AUTO"

        candidates: List[str] = []
        if not is_auto:
            candidates.append(self.configured_port)
            if self.auto_fallback:
                for p in available_names:
                    if p != self.configured_port:
                        candidates.append(p)
        else:
            candidates = available_names

        if not candidates:
            with self._lock:
                self._status = ScaleStatus.DISCONNECTED
                self._serial = None
            return False

        # If explicit port is available and opens, use it directly without probe delay
        if not is_auto and candidates[0] == self.configured_port:
            handle = self._try_open_port(self.configured_port)
            if handle is not None:
                self.port = self.configured_port
                self._serial = handle
                with self._lock:
                    self._status = ScaleStatus.CONNECTED
                    self._last_received_time = time.time()
                return True

        # Auto-scan across candidate ports
        fallback_handle = None
        fallback_port = None
        probe_list = candidates if is_auto else candidates[1:]

        for port_name in probe_list:
            handle = self._try_open_port(port_name)
            if handle is None:
                continue

            # If there's only 1 port available, or it actively emits valid scale packets, lock onto it!
            if len(probe_list) == 1 or self._probe_port_for_scale_data(handle, probe_sec=0.5):
                if fallback_handle is not None:
                    try:
                        fallback_handle.close()
                    except Exception:
                        pass
                self.port = port_name
                self._serial = handle
                with self._lock:
                    self._status = ScaleStatus.CONNECTED
                    self._last_received_time = time.time()
                logger.info(f"Auto-connected weighing scale on port {port_name}")
                return True

            # Keep the first openable USB/serial port as fallback if scale transmits only on demand
            if fallback_handle is None:
                fallback_handle = handle
                fallback_port = port_name
            else:
                try:
                    handle.close()
                except Exception:
                    pass

        if fallback_handle is not None and fallback_port is not None:
            self.port = fallback_port
            self._serial = fallback_handle
            with self._lock:
                self._status = ScaleStatus.CONNECTED
                self._last_received_time = time.time()
            logger.info(f"Auto-connected weighing scale on fallback port {fallback_port}")
            return True

        with self._lock:
            self._status = ScaleStatus.ERROR
            self._serial = None
        return False

    def _close_serial(self) -> None:
        with self._lock:
            if self._serial:
                try:
                    self._serial.close()
                except Exception:
                    pass
                self._serial = None

    def _reader_loop(self) -> None:
        buffer = bytearray()

        while self._is_running:
            if self._serial is None or not self._serial.is_open:
                if self.auto_reconnect:
                    time.sleep(self.reconnect_interval_sec)
                    if self._is_running:
                        self._open_serial()
                else:
                    time.sleep(0.5)
                continue

            try:
                bytes_to_read = self._serial.in_waiting or 1
                chunk = self._serial.read(bytes_to_read)
                if not chunk:
                    continue

                buffer.extend(chunk)

                while b"\n" in buffer or b"\r" in buffer:
                    idx_n = buffer.find(b"\n")
                    idx_r = buffer.find(b"\r")
                    if idx_n != -1 and idx_r != -1:
                        split_idx = min(idx_n, idx_r)
                    elif idx_n != -1:
                        split_idx = idx_n
                    else:
                        split_idx = idx_r

                    raw_bytes = buffer[:split_idx]
                    advance = split_idx + 1
                    if advance < len(buffer) and buffer[advance : advance + 1] in (b"\n", b"\r"):
                        advance += 1
                    buffer = buffer[advance:]

                    if not raw_bytes:
                        continue

                    try:
                        line_str = raw_bytes.decode("ascii", errors="replace").strip()
                    except Exception:
                        continue

                    if not line_str:
                        continue

                    reading = self._parser.parse(line_str, current_tare_g=self._current_tare_g)
                    if reading:
                        self._software_stability.add_reading(reading.gross_weight_g)
                        if not reading.stable and self._software_stability.is_stable():
                            reading.stable = True

                        with self._lock:
                            self._latest_reading = reading
                            self._last_received_time = time.time()
                            self._status = ScaleStatus.CONNECTED

            except (serial.SerialException, OSError) as e:
                logger.error(f"Serial read error on {self.port}: {e}")
                self._close_serial()
                with self._lock:
                    self._status = ScaleStatus.DISCONNECTED
                    self._update_disconnected_reading()
            except Exception as e:
                logger.error(f"Unexpected error in serial reader loop: {e}", exc_info=True)
                time.sleep(0.1)

    def _update_disconnected_reading(self) -> None:
        self._latest_reading = NormalizedReading(
            device_id=self.device_id,
            weight_g=0.0,
            gross_weight_g=0.0,
            tare_weight_g=self._current_tare_g,
            net_weight_g=0.0,
            unit="g",
            stable=False,
            status=ScaleStatus.DISCONNECTED,
            received_at=datetime.now(timezone.utc),
            reading_id=str(uuid.uuid4()),
            raw_message=f"PORT {self.port} CLOSED",
            is_stale=True,
        )
