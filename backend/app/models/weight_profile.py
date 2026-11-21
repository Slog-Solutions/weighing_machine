"""
Product Weight Profile Model (Calibration Data & APW)
"""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from backend.app.db.session import Base


class ProductWeightProfile(Base):
    __tablename__ = "product_weight_profiles"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    profile_name = Column(String(100), nullable=False, default="Default Profile")
    average_piece_weight_g = Column(Float, nullable=False)
    reference_quantity = Column(Integer, nullable=False)
    reference_net_weight_g = Column(Float, nullable=False)
    lot_number = Column(String(100), nullable=True)
    sample_count = Column(Integer, default=1, nullable=False)
    is_active = Column(Boolean, default=False, nullable=False, index=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    product = relationship("Product", back_populates="weight_profiles")
    creator = relationship("User")
