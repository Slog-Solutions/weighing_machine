"""
Scale Device Schemas
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class ScaleDeviceBase(BaseModel):
    device_name: str = Field(..., min_length=1, max_length=100)
    manufacturer: str = Field(default="Phoenix")
    model: str = Field(default="SMART 8/20")
    connection_type: str = Field(default="SERIAL_COM")
    com_port: str = Field(default="COM3")
    baud_rate: int = Field(default=9600)
    data_bits: int = Field(default=8)
    parity: str = Field(default="N")
    stop_bits: float = Field(default=1.0)
    flow_control: str = Field(default="None")
    capacity_g: float = Field(default=20000.0, gt=0)
    minimum_load_g: float = Field(default=20.0, ge=0)
    division_g: float = Field(default=1.0, gt=0)
    stability_tolerance_g: float = Field(default=0.5, gt=0)
    stability_duration_ms: int = Field(default=800, gt=0)
    is_active: bool = True


class ScaleDeviceCreate(ScaleDeviceBase):
    pass


class ScaleDeviceUpdate(BaseModel):
    device_name: Optional[str] = None
    manufacturer: Optional[str] = None
    model: Optional[str] = None
    connection_type: Optional[str] = None
    com_port: Optional[str] = None
    baud_rate: Optional[int] = None
    data_bits: Optional[int] = None
    parity: Optional[str] = None
    stop_bits: Optional[float] = None
    flow_control: Optional[str] = None
    capacity_g: Optional[float] = None
    minimum_load_g: Optional[float] = None
    division_g: Optional[float] = None
    stability_tolerance_g: Optional[float] = None
    stability_duration_ms: Optional[int] = None
    is_active: Optional[bool] = None


class ScaleDeviceResponse(ScaleDeviceBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class ScaleConnectRequest(BaseModel):
    use_mock: bool = False
    com_port: Optional[str] = None
    baud_rate: Optional[int] = None


class ScaleStatusResponse(BaseModel):
    device_id: int
    is_connected: bool
    status: str
    latest_reading: Optional[dict] = None
