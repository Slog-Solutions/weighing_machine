"""
Product Model
"""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from backend.app.db.session import Base


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(100), unique=True, index=True, nullable=False)
    name = Column(String(200), index=True, nullable=False)
    description = Column(Text, nullable=True)
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=True)
    unit = Column(String(50), default="Pieces", nullable=False)
    minimum_stock = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    # Relationships
    category = relationship("Category", back_populates="products")
    weight_profiles = relationship("ProductWeightProfile", back_populates="product", cascade="all, delete-orphan")
    balances = relationship("InventoryBalance", back_populates="product")
    transactions = relationship("InventoryTransaction", back_populates="product")
    sessions = relationship("WeighingSession", back_populates="product")

    @property
    def active_weight_profile(self):
        """Returns the active weight profile if present."""
        for profile in self.weight_profiles:
            if profile.is_active:
                return profile
        return None
