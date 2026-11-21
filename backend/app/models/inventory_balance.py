"""
Inventory Balance Model
Maintains current on-hand stock balances strictly per product and storage location.
Unique constraint on (product_id, storage_location_id).
"""
from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import relationship

from backend.app.db.session import Base


class InventoryBalance(Base):
    __tablename__ = "inventory_balances"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    storage_location_id = Column(Integer, ForeignKey("storage_locations.id"), nullable=False, index=True)
    quantity_on_hand = Column(Integer, default=0, nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        UniqueConstraint("product_id", "storage_location_id", name="uq_product_location"),
    )

    # Relationships
    product = relationship("Product", back_populates="balances")
    storage_location = relationship("StorageLocation", back_populates="balances")
