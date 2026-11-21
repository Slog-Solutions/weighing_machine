"""
Scale Manager - Hardware Lifecycle and Broadcast Coordinator
Orchestrates active scale providers (Serial vs Mock), coordinates runtime switching,
and broadcasts normalized readings.
"""
import logging
from typing import Callable, Dict, List, Optional, Set
import threading
import time

from backend.app.core.config import settings
from backend.app.hardware.base import NormalizedReading, ScaleProvider, ScaleStatus
from backend.app.hardware.mock_provider import MockScaleProvider
from backend.app.hardware.serial_provider import SerialScaleProvider

logger = logging.getLogger(__name__)


class ScaleManager:
    """
    Central manager for weighing machines.
    Supports running either a physical SerialScaleProvider or a MockScaleProvider,
    hot-swapping configurations, and distributing readings.
    """

    def __init__(self, use_mock: Optional[bool] = None):
        self._providers: Dict[int, ScaleProvider] = {}
        self._default_device_id: int = 1
        self._use_mock = settings.SCALE_USE_MOCK if use_mock is None else use_mock
        self._callbacks: Set[Callable[[NormalizedReading], None]] = set()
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
        port: str = "COM3",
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

    def get_latest_reading(self, device_id: int = 1) -> NormalizedReading:
        provider = self.get_provider(device_id)
        if provider:
            return provider.get_latest_reading()
        raise ValueError(f"Scale device {device_id} not registered")

    def capture_tare(self, device_id: int = 1, tare_g: Optional[float] = None) -> float:
        """Capture container tare weight on the scale provider."""
        provider = self.get_provider(device_id)
        if not provider:
            raise ValueError(f"Scale device {device_id} not registered")

        provider.tare(tare_g)
        reading = provider.get_latest_reading()
        return reading.tare_weight_g

    def zero(self, device_id: int = 1) -> bool:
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
                    reading = provider.get_latest_reading()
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
