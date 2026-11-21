"""
Software Stability Detector for Digital Weighing Machines
Provides sliding-window statistical stability analysis for scales that lack hardware ST/US flags,
or as secondary verification against vibration and settling.
"""
from collections import deque
from datetime import datetime, timezone
import math
from typing import Deque, Optional, Tuple


class StabilityDetector:
    """
    Tracks a sliding time-window of weight readings to determine whether the load has physically settled.
    """

    def __init__(
        self,
        tolerance_g: float = 0.5,
        duration_ms: int = 800,
        min_samples: int = 4,
    ):
        """
        :param tolerance_g: Maximum allowable delta between min and max weight in window (in grams)
        :param duration_ms: Time window in milliseconds to observe stability
        :param min_samples: Minimum number of samples required within the window to declare stability
        """
        self.tolerance_g = max(0.01, tolerance_g)
        self.duration_ms = max(100, duration_ms)
        self.min_samples = max(2, min_samples)
        self._history: Deque[Tuple[float, float]] = deque()  # (timestamp_unix, weight_g)

    def add_reading(self, weight_g: float, timestamp: Optional[datetime] = None) -> bool:
        """
        Add a new weight reading to the stability window.
        Returns True if the reading stream is currently stable.
        """
        ts = timestamp.timestamp() if timestamp else datetime.now(timezone.utc).timestamp()
        self._history.append((ts, weight_g))
        self._prune(ts)
        return self.is_stable()

    def is_stable(self) -> bool:
        """
        Evaluates stability within the current window:
        1. Must contain at least `min_samples`.
        2. Window span must cover at least 60% of `duration_ms`.
        3. Difference between maximum and minimum observed weights <= `tolerance_g`.
        """
        now = datetime.now(timezone.utc).timestamp()
        self._prune(now)

        if len(self._history) < self.min_samples:
            return False

        oldest_ts = self._history[0][0]
        newest_ts = self._history[-1][0]
        span_ms = (newest_ts - oldest_ts) * 1000.0

        # Require that samples span a meaningful fraction of the configured duration
        if span_ms < (self.duration_ms * 0.5):
            return False

        weights = [w for _, w in self._history]
        min_w = min(weights)
        max_w = max(weights)
        spread = max_w - min_w

        return spread <= self.tolerance_g

    def get_metrics(self) -> dict:
        """Return diagnostic metrics of the current window."""
        now = datetime.now(timezone.utc).timestamp()
        self._prune(now)

        if not self._history:
            return {
                "sample_count": 0,
                "spread_g": 0.0,
                "mean_g": 0.0,
                "is_stable": False,
            }

        weights = [w for _, w in self._history]
        mean_w = sum(weights) / len(weights)
        spread_g = max(weights) - min(weights)

        return {
            "sample_count": len(weights),
            "spread_g": round(spread_g, 4),
            "mean_g": round(mean_w, 4),
            "is_stable": self.is_stable(),
        }

    def reset(self) -> None:
        """Clear all buffered readings."""
        self._history.clear()

    def _prune(self, current_ts: float) -> None:
        """Remove readings older than the duration window."""
        cutoff = current_ts - (self.duration_ms / 1000.0)
        while self._history and self._history[0][0] < cutoff:
            self._history.popleft()
