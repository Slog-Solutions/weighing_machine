"""
Weighing Session Model
Captures active and historical weighing operations prior to inventory commitment.
"""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from backend.app.db.session import Base


class WeighingSession(Base):
    __tablename__ = "weighing_sessions"

    id = Column(Integer, primary_key=True, index=True)
    session_number = Column(String(100), unique=True, index=True, nullable=False)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    weight_profile_id = Column(Integer, ForeignKey("product_weight_profiles.id"), nullable=True)
    device_id = Column(Integer, ForeignKey("scale_devices.id"), nullable=True)
    transaction_type = Column(String(50), nullable=False)  # INWARD, OUTWARD, ADJUSTMENT, VERIFICATION
    storage_location_id = Column(Integer, ForeignKey("storage_locations.id"), nullable=True)
    tare_weight_g = Column(Float, default=0.0, nullable=False)
    gross_weight_g = Column(Float, default=0.0, nullable=False)
    net_weight_g = Column(Float, default=0.0, nullable=False)
    estimated_quantity = Column(Integer, default=0, nullable=False)
    stable = Column(Boolean, default=False, nullable=False)
    status = Column(String(50), default="CREATED", nullable=False)  # CREATED, WAITING_FOR_WEIGHT, READY, CONFIRMED, CANCELLED, EXPIRED
    operator_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    product = relationship("Product", back_populates="sessions")
    weight_profile = relationship("ProductWeightProfile")
    device = relationship("ScaleDevice")
    storage_location = relationship("StorageLocation")
    operator = relationship("User", back_populates="sessions")
    transaction = relationship("InventoryTransaction", back_populates="weighing_session", uselist=False)
