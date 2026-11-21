"""
Import all models so that Base has them registered before being imported by Alembic or runtime.
"""
from backend.app.db.session import Base
from backend.app.models import (
    User,
    Category,
    Product,
    ProductWeightProfile,
    ScaleDevice,
    Warehouse,
    StorageLocation,
    WeighingSession,
    InventoryTransaction,
    InventoryBalance,
    AuditLog,
)

__all__ = [
    "Base",
    "User",
    "Category",
    "Product",
    "ProductWeightProfile",
    "ScaleDevice",
    "Warehouse",
    "StorageLocation",
    "WeighingSession",
    "InventoryTransaction",
    "InventoryBalance",
    "AuditLog",
]
