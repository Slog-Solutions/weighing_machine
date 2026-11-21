"""
Hardware Communication Layer - Base Interfaces and Contracts
"""
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from enum import Enum
from typing import Optional
import uuid
from pydantic import BaseModel, Field


class ScaleStatus(str, Enum):
    CONNECTED = "CONNECTED"
    DISCONNECTED = "DISCONNECTED"
    CONNECTING = "CONNECTING"
    ERROR = "ERROR"
    OVERLOAD = "OVERLOAD"
    UNDERLOAD = "UNDERLOAD"


class ReadingUnit(str, Enum):
    GRAM = "g"
    KILOGRAM = "kg"
    POUND = "lb"
    OUNCE = "oz"


class NormalizedReading(BaseModel):
    """
    Standard normalized scale reading contract used across the entire system.
    Regardless of scale brand or output protocol, all readings are converted to this format.
    Internal weight calculations are strictly in grams.
    """
    device_id: int = Field(default=1, description="Unique identifier of the scale device")
    weight_g: float = Field(..., description="Current primary measured weight in grams")
    gross_weight_g: float = Field(..., description="Gross weight in grams (weight on platform)")
    tare_weight_g: float = Field(default=0.0, description="Tare weight in grams")
    net_weight_g: float = Field(..., description="Calculated or reported net weight in grams")
    unit: str = Field(default="g", description="Standardized unit (always 'g' internally)")
    stable: bool = Field(default=False, description="True if reading is physically stable")
    status: ScaleStatus = Field(default=ScaleStatus.CONNECTED, description="Scale connection / hardware status")
    received_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc), description="UTC timestamp")
    reading_id: str = Field(default_factory=lambda: str(uuid.uuid4()), description="Unique reading tracking ID")
    raw_message: Optional[str] = Field(default=None, description="Original raw ASCII string from hardware")
    is_stale: bool = Field(default=False, description="True if no new hardware data received within timeout")


class ScaleProvider(ABC):
    """
    Abstract interface for hardware scale communication.
    Implemented by SerialScaleProvider (physical RS232/USB) and MockScaleProvider (testing).
    """

    @abstractmethod
    def connect(self) -> bool:
        """Establish connection to the weighing machine."""
        pass

    @abstractmethod
    def disconnect(self) -> None:
        """Safely terminate scale connection."""
        pass

    @abstractmethod
    def is_connected(self) -> bool:
        """Return True if scale is currently connected and operational."""
        pass

    @abstractmethod
    def get_latest_reading(self) -> NormalizedReading:
        """Return the most recent normalized reading."""
        pass

    @abstractmethod
    def zero(self) -> bool:
        """Zero the scale if supported by hardware command."""
        pass

    @abstractmethod
    def tare(self, tare_g: Optional[float] = None) -> bool:
        """Set container tare weight."""
        pass
