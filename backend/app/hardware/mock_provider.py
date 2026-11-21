"""
Mock Scale Provider for Hardware-Free Development and Testing
Simulates full digital scale behavior, including continuous reading generation,
live stability transitions, container tare, zeroing, noise injection, and fault states.
"""
from datetime import datetime, timezone
import random
import threading
import time
from typing import Optional
import uuid

from backend.app.hardware.base import NormalizedReading, ScaleProvider, ScaleStatus
from backend.app.hardware.stability import StabilityDetector


class MockScaleProvider(ScaleProvider):
    """
    In-memory simulated scale implementation of the ScaleProvider interface.
    Allows dynamic adjustment of gross weight, tare, stability, connection state,
    and overload simulation for automated tests and UI development.
    """

    def __init__(
        self,
        device_id: int = 1,
        initial_gross_weight_g: float = 0.0,
        initial_tare_weight_g: float = 0.0,
        auto_stability: bool = True,
        update_interval_sec: float = 0.1,
    ):
        self.device_id = device_id
        self._target_gross_weight_g = initial_gross_weight_g
        self._current_gross_weight_g = initial_gross_weight_g
        self._tare_weight_g = initial_tare_weight_g
        self._auto_stability = auto_stability
        self._is_stable = True
        self._status = ScaleStatus.CONNECTED
        self._connected = True
        self._update_interval_sec = update_interval_sec
        self._noise_amplitude_g = 0.0
        self._is_overloaded = False
        self._stability_detector = StabilityDetector(tolerance_g=0.5, duration_ms=800)
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._is_running = False
        self._latest_reading = self._create_reading()

    def connect(self) -> bool:
        with self._lock:
            self._connected = True
            self._status = ScaleStatus.CONNECTED
            self._latest_reading = self._create_reading()
            if not self._is_running:
                self._is_running = True
                self._thread = threading.Thread(target=self._simulation_loop, daemon=True, name=f"MockScale-{self.device_id}")
                self._thread.start()
        return True

    def disconnect(self) -> None:
        with self._lock:
            self._is_running = False
            self._connected = False
            self._status = ScaleStatus.DISCONNECTED
            self._latest_reading = self._create_reading()

    def is_connected(self) -> bool:
        with self._lock:
            return self._connected

    def get_latest_reading(self) -> NormalizedReading:
        with self._lock:
            if not self._connected:
                return NormalizedReading(
                    device_id=self.device_id,
                    weight_g=0.0,
                    gross_weight_g=0.0,
                    tare_weight_g=self._tare_weight_g,
                    net_weight_g=0.0,
                    unit="g",
                    stable=False,
                    status=ScaleStatus.DISCONNECTED,
                    received_at=datetime.now(timezone.utc),
                    reading_id=str(uuid.uuid4()),
                    raw_message="MOCK: DISCONNECTED",
                    is_stale=True,
                )
            return self._latest_reading

    def zero(self) -> bool:
        """Reset scale platform to zero gross weight."""
        with self._lock:
            self._target_gross_weight_g = 0.0
            self._current_gross_weight_g = 0.0
            self._tare_weight_g = 0.0
            self._is_stable = True
            self._latest_reading = self._create_reading()
        return True

    def tare(self, tare_g: Optional[float] = None) -> bool:
        """Capture or specify container tare weight."""
        with self._lock:
            if tare_g is not None:
                self._tare_weight_g = max(0.0, tare_g)
            else:
                self._tare_weight_g = max(0.0, self._current_gross_weight_g)
            self._latest_reading = self._create_reading()
        return True

    def set_weight(self, gross_weight_g: float, stable: bool = True) -> None:
        """Directly set mock scale target weight and stability."""
        with self._lock:
            self._target_gross_weight_g = max(0.0, gross_weight_g)
            self._current_gross_weight_g = max(0.0, gross_weight_g)
            self._is_stable = stable
            self._is_overloaded = False
            self._status = ScaleStatus.CONNECTED
            self._latest_reading = self._create_reading()

    def set_tare(self, tare_g: float) -> None:
        with self._lock:
            self._tare_weight_g = max(0.0, tare_g)
            self._latest_reading = self._create_reading()

    def set_noise(self, amplitude_g: float) -> None:
        with self._lock:
            self._noise_amplitude_g = max(0.0, amplitude_g)

    def set_stable(self, stable: bool) -> None:
        with self._lock:
            self._auto_stability = False
            self._is_stable = stable
            self._latest_reading = self._create_reading()

    def simulate_overload(self) -> None:
        with self._lock:
            self._is_overloaded = True
            self._status = ScaleStatus.OVERLOAD
            self._is_stable = False
            self._latest_reading = self._create_reading()

    def simulate_disconnect(self) -> None:
        with self._lock:
            self._connected = False
            self._status = ScaleStatus.DISCONNECTED
            self._is_stable = False
            self._latest_reading = self._create_reading()

    def simulate_reconnect(self) -> None:
        with self._lock:
            self._connected = True
            self._status = ScaleStatus.CONNECTED
            self._is_overloaded = False
            self._latest_reading = self._create_reading()

    def _simulation_loop(self) -> None:
        """Background thread updating reading with noise / settling."""
        while self._is_running:
            if self._connected:
                with self._lock:
                    delta = self._target_gross_weight_g - self._current_gross_weight_g
                    if abs(delta) > 0.01:
                        step = delta * 0.4
                        self._current_gross_weight_g += step
                        if self._auto_stability:
                            self._is_stable = False
                    else:
                        self._current_gross_weight_g = self._target_gross_weight_g
                        if self._auto_stability:
                            self._is_stable = True

                    jitter = random.uniform(-self._noise_amplitude_g, self._noise_amplitude_g) if self._noise_amplitude_g > 0 else 0.0
                    actual_gross = max(0.0, self._current_gross_weight_g + jitter)

                    self._stability_detector.add_reading(actual_gross)
                    if self._auto_stability and self._noise_amplitude_g > 0.5:
                        self._is_stable = self._stability_detector.is_stable()

                    self._latest_reading = self._create_reading(actual_gross)

            time.sleep(self._update_interval_sec)

    def _create_reading(self, gross_override: Optional[float] = None) -> NormalizedReading:
        gross = gross_override if gross_override is not None else self._current_gross_weight_g
        tare = self._tare_weight_g
        net = max(0.0, gross - tare)

        if self._is_overloaded:
            status = ScaleStatus.OVERLOAD
            raw = "OL,GS,+999.999kg\r\n"
        elif not self._connected:
            status = ScaleStatus.DISCONNECTED
            raw = "MOCK: DISCONNECTED"
        else:
            status = ScaleStatus.CONNECTED
            prefix = "ST" if self._is_stable else "US"
            raw = f"{prefix},GS,+{gross/1000.0:07.3f}kg\r\n"

        return NormalizedReading(
            device_id=self.device_id,
            weight_g=round(gross, 3),
            gross_weight_g=round(gross, 3),
            tare_weight_g=round(tare, 3),
            net_weight_g=round(net, 3),
            unit="g",
            stable=self._is_stable and self._connected and not self._is_overloaded,
            status=status,
            received_at=datetime.now(timezone.utc),
            reading_id=str(uuid.uuid4()),
            raw_message=raw,
            is_stale=not self._connected,
        )
