"""
Scale Device Model
Stores configuration parameters for connected physical or mock digital weighing machines.
"""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String

from backend.app.db.session import Base


class ScaleDevice(Base):
    __tablename__ = "scale_devices"

    id = Column(Integer, primary_key=True, index=True)
    device_name = Column(String(100), nullable=False)
    manufacturer = Column(String(100), default="Phoenix", nullable=False)
    model = Column(String(100), default="SMART 8/20", nullable=False)
    connection_type = Column(String(50), default="SERIAL_COM", nullable=False)  # SERIAL_COM, MOCK, TCP
    com_port = Column(String(50), default="COM3", nullable=False)
    baud_rate = Column(Integer, default=9600, nullable=False)
    data_bits = Column(Integer, default=8, nullable=False)
    parity = Column(String(10), default="N", nullable=False)
    stop_bits = Column(Float, default=1.0, nullable=False)
    flow_control = Column(String(20), default="None", nullable=False)
    capacity_g = Column(Float, default=20000.0, nullable=False)
    minimum_load_g = Column(Float, default=20.0, nullable=False)
    division_g = Column(Float, default=1.0, nullable=False)
    stability_tolerance_g = Column(Float, default=0.5, nullable=False)
    stability_duration_ms = Column(Integer, default=800, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
