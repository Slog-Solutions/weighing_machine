"""
Storage Location Model (Hierarchy: Warehouse -> Zone -> Rack -> Shelf -> Bin)
"""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from backend.app.db.session import Base


class StorageLocation(Base):
    __tablename__ = "storage_locations"

    id = Column(Integer, primary_key=True, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False, index=True)
    parent_location_id = Column(Integer, ForeignKey("storage_locations.id"), nullable=True)
    location_code = Column(String(100), unique=True, nullable=False, index=True)
    location_type = Column(String(50), default="BIN", nullable=False)  # WAREHOUSE, ZONE, RACK, SHELF, BIN
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    warehouse = relationship("Warehouse", back_populates="locations")
    parent_location = relationship("StorageLocation", remote_side=[id], backref="child_locations")
    balances = relationship("InventoryBalance", back_populates="storage_location")
    transactions = relationship("InventoryTransaction", back_populates="storage_location")
