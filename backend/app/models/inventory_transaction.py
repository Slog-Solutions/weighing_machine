"""
Inventory Transaction Model (Permanent Transaction Ledger)
Every inventory addition, subtraction, adjustment, or transfer is indelibly recorded here.
"""
from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from backend.app.db.session import Base


class InventoryTransaction(Base):
    __tablename__ = "inventory_transactions"

    id = Column(Integer, primary_key=True, index=True)
    transaction_number = Column(String(100), unique=True, index=True, nullable=False)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    storage_location_id = Column(Integer, ForeignKey("storage_locations.id"), nullable=False, index=True)
    weighing_session_id = Column(Integer, ForeignKey("weighing_sessions.id"), nullable=True, unique=True)
    transaction_type = Column(String(50), nullable=False, index=True)  # INWARD, OUTWARD, ADJUSTMENT, TRANSFER_IN, TRANSFER_OUT
    quantity_delta = Column(Integer, nullable=False)  # Positive for INWARD/TRANSFER_IN, Negative for OUTWARD/TRANSFER_OUT
    gross_weight_g = Column(Float, nullable=True)
    tare_weight_g = Column(Float, nullable=True)
    net_weight_g = Column(Float, nullable=True)
    average_piece_weight_g = Column(Float, nullable=True)
    reference_profile_id = Column(Integer, ForeignKey("product_weight_profiles.id"), nullable=True)
    supplier_reference = Column(String(150), nullable=True)
    notes = Column(Text, nullable=True)
    idempotency_key = Column(String(150), unique=True, index=True, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    product = relationship("Product", back_populates="transactions")
    storage_location = relationship("StorageLocation", back_populates="transactions")
    weighing_session = relationship("WeighingSession", back_populates="transaction")
    reference_profile = relationship("ProductWeightProfile")
    creator = relationship("User", back_populates="transactions")
