"""
Scale Manager - Hardware Lifecycle and Broadcast Coordinator
Orchestrates active scale providers (Serial vs Mock), coordinates runtime switching,
and broadcasts normalized readings.
"""
import logging
from typing import Callable, Dict, List, Optional, Set, Tuple
import threading
import time

from backend.app.core.config import settings
from backend.app.hardware.base import NormalizedReading, ScaleProvider, ScaleStatus
from backend.app.hardware.mock_provider import MockScaleProvider
from backend.app.hardware.serial_provider import SerialScaleProvider, list_available_ports

logger = logging.getLogger(__name__)

REMOTE_READING_TTL_SEC = 6.0


class ScaleManager:
    """
    Central manager for weighing machines.
    Supports running either a physical SerialScaleProvider, MockScaleProvider,
    or live remote browser Web Serial readings, hot-swapping configurations, and distributing readings.
    """

    def __init__(self, use_mock: Optional[bool] = None):
        self._providers: Dict[int, ScaleProvider] = {}
        self._default_device_id: int = 1
        self._use_mock = settings.SCALE_USE_MOCK if use_mock is None else use_mock
        self._callbacks: Set[Callable[[NormalizedReading], None]] = set()
        self._remote_readings: Dict[int, Tuple[NormalizedReading, float]] = {}
        self._lock = threading.Lock()
        self._broadcast_thread: Optional[threading.Thread] = None
        self._is_running = False

        if self._use_mock:
            self._providers[self._default_device_id] = MockScaleProvider(device_id=self._default_device_id)
        else:
            self._providers[self._default_device_id] = SerialScaleProvider(
                device_id=self._default_device_id,
                port=settings.SCALE_DEFAULT_COM_PORT,
                baudrate=settings.SCALE_DEFAULT_BAUDRATE,
            )

    def start(self) -> None:
        """Start scale manager and its default provider."""
        with self._lock:
            if self._is_running:
                return
            self._is_running = True

            provider = self.get_provider(self._default_device_id)
            if provider:
                provider.connect()

            self._broadcast_thread = threading.Thread(target=self._broadcast_loop, daemon=True, name="ScaleManager-Broadcast")
            self._broadcast_thread.start()
        logger.info(f"ScaleManager started (default mock={self._use_mock})")

    def stop(self) -> None:
        """Stop all scale providers and broadcast thread."""
        self._is_running = False
        if self._broadcast_thread and self._broadcast_thread.is_alive():
            self._broadcast_thread.join(timeout=1.0)

        with self._lock:
            for provider in self._providers.values():
                provider.disconnect()
        logger.info("ScaleManager stopped")

    def get_provider(self, device_id: int = 1) -> Optional[ScaleProvider]:
        return self._providers.get(device_id)

    def set_provider(self, device_id: int, provider: ScaleProvider) -> None:
        with self._lock:
            self._providers[device_id] = provider

    def switch_to_mock(self, device_id: int = 1) -> MockScaleProvider:
        """Switch device to MockScaleProvider."""
        with self._lock:
            old = self.get_provider(device_id)
            if old:
                old.disconnect()

            mock = MockScaleProvider(device_id=device_id)
            mock.connect()
            self._providers[device_id] = mock
            self._use_mock = True
        logger.info(f"Device {device_id} switched to MockScaleProvider")
        return mock

    def switch_to_serial(
        self,
        device_id: int = 1,
        port: str = "AUTO",
        baudrate: int = 9600,
        bytesize: int = 8,
        parity: str = "N",
        stopbits: float = 1.0,
    ) -> SerialScaleProvider:
        """Switch device to physical SerialScaleProvider."""
        with self._lock:
            old = self.get_provider(device_id)
            if old:
                old.disconnect()

            serial_provider = SerialScaleProvider(
                device_id=device_id,
                port=port,
                baudrate=baudrate,
                bytesize=bytesize,
                parity=parity,
                stopbits=stopbits,
            )
            serial_provider.connect()
            self._providers[device_id] = serial_provider
            self._use_mock = False
        logger.info(f"Device {device_id} switched to SerialScaleProvider on {port}")
        return serial_provider

    def get_available_ports(self) -> List[Dict[str, str]]:
        """List all serial/COM ports visible on the host machine."""
        return list_available_ports()

    def push_remote_reading(self, device_id: int, reading: NormalizedReading) -> None:
        """Accept a live reading pushed from a connected browser Web Serial client."""
        with self._lock:
            self._remote_readings[device_id] = (reading, time.time())
            callbacks = list(self._callbacks)
        for cb in callbacks:
            try:
                cb(reading)
            except Exception as e:
                logger.error(f"Error invoking reading listener on remote push: {e}")

    def clear_remote_reading(self, device_id: int) -> None:
        """Clear remote reading override when browser Web Serial disconnects."""
        with self._lock:
            self._remote_readings.pop(device_id, None)

    def is_remote_active(self, device_id: int = 1) -> bool:
        """Return True if a browser Web Serial client has pushed a fresh reading recently."""
        with self._lock:
            entry = self._remote_readings.get(device_id)
            if entry and (time.time() - entry[1]) <= REMOTE_READING_TTL_SEC:
                return True
        return False

    def get_latest_reading(self, device_id: int = 1) -> NormalizedReading:
        with self._lock:
            entry = self._remote_readings.get(device_id)
            if entry and (time.time() - entry[1]) <= REMOTE_READING_TTL_SEC:
                return entry[0]

        provider = self.get_provider(device_id)
        if provider:
            return provider.get_latest_reading()
        raise ValueError(f"Scale device {device_id} not registered")

    def capture_tare(self, device_id: int = 1, tare_g: Optional[float] = None) -> float:
        """Capture container tare weight on the scale provider or active remote reading."""
        with self._lock:
            entry = self._remote_readings.get(device_id)
            if entry and (time.time() - entry[1]) <= REMOTE_READING_TTL_SEC:
                remote_reading = entry[0]
                captured_tare = max(0.0, tare_g) if tare_g is not None else max(0.0, remote_reading.gross_weight_g)
                updated = remote_reading.model_copy(update={
                    "tare_weight_g": captured_tare,
                    "net_weight_g": max(0.0, remote_reading.gross_weight_g - captured_tare),
                })
                self._remote_readings[device_id] = (updated, time.time())
                return captured_tare

        provider = self.get_provider(device_id)
        if not provider:
            raise ValueError(f"Scale device {device_id} not registered")

        provider.tare(tare_g)
        reading = provider.get_latest_reading()
        return reading.tare_weight_g

    def zero(self, device_id: int = 1) -> bool:
        if self.is_remote_active(device_id):
            return True
        provider = self.get_provider(device_id)
        if not provider:
            raise ValueError(f"Scale device {device_id} not registered")
        return provider.zero()

    def add_listener(self, callback: Callable[[NormalizedReading], None]) -> None:
        """Register a callback for new readings."""
        with self._lock:
            self._callbacks.add(callback)

    def remove_listener(self, callback: Callable[[NormalizedReading], None]) -> None:
        """Unregister a callback."""
        with self._lock:
            self._callbacks.discard(callback)

    def _broadcast_loop(self) -> None:
        while self._is_running:
            try:
                provider = self.get_provider(self._default_device_id)
                if provider:
                    reading = self.get_latest_reading(self._default_device_id)
                    with self._lock:
                        callbacks = list(self._callbacks)
                    for cb in callbacks:
                        try:
                            cb(reading)
                        except Exception as e:
                            logger.error(f"Error invoking reading listener: {e}")
                time.sleep(0.1)  # 10 Hz broadcast
            except Exception as e:
                logger.error(f"Error in scale broadcast loop: {e}", exc_info=True)
                time.sleep(0.5)


# Global singleton instance
scale_manager = ScaleManager()
