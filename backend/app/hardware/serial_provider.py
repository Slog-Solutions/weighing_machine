"""
Physical Serial Hardware Provider for Weighing Scales
Communicates with Phoenix SMART 8/20 or compatible scales over RS232 / USB Virtual COM port.
Includes background continuous reader, automatic reconnect, stale data detection, and thread-safe reading buffer.
"""
from datetime import datetime, timezone
import logging
import threading
import time
from typing import Optional
import uuid
import sys

import serial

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


class SerialScaleProvider(ScaleProvider):
    """
    Manages physical RS232 / USB serial connection to the weighing scale.
    Runs a threaded reader loop that continuously parses incoming ASCII messages,
    updates the latest reading cache, and detects connection faults.
    """

    def __init__(
        self,
        device_id: int = 1,
        port: str = "COM3",
        baudrate: int = 9600,
        bytesize: int = 8,
        parity: str = "N",
        stopbits: float = 1.0,
        timeout: float = 1.0,
        stale_threshold_sec: float = 3.0,
        auto_reconnect: bool = True,
        reconnect_interval_sec: float = 2.0,
    ):
        self.device_id = device_id
        self.port = port
        self.baudrate = baudrate
        self.bytesize = bytesize
        self.parity = parity
        self.stopbits = stopbits
        self.timeout = timeout
        self.stale_threshold_sec = stale_threshold_sec
        self.auto_reconnect = auto_reconnect
        self.reconnect_interval_sec = reconnect_interval_sec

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

    def _open_serial(self) -> bool:
        try:
            self._serial = serial.Serial(
                port=self.port,
                baudrate=self.baudrate,
                bytesize=self.bytesize,
                parity=self.parity,
                stopbits=self.stopbits,
                timeout=self.timeout,
            )
            with self._lock:
                self._status = ScaleStatus.CONNECTED
                self._last_received_time = time.time()
            logger.info(f"Opened serial port {self.port} at {self.baudrate} baud")
            return True
        except (serial.SerialException, OSError) as e:
            logger.warning(f"PySerial could not open {self.port}: {e}. Attempting native Win32 fallback...")
            if sys.platform == "win32" and _Win32CommWrapper is not None:
                try:
                    win_wrapper = _Win32CommWrapper(self.port)
                    if win_wrapper.open():
                        self._serial = win_wrapper
                        with self._lock:
                            self._status = ScaleStatus.CONNECTED
                            self._last_received_time = time.time()
                        logger.info(f"Successfully opened {self.port} via native Win32 fallback wrapper")
                        return True
                except Exception as win_err:
                    logger.error(f"Native Win32 fallback failed on {self.port}: {win_err}")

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
