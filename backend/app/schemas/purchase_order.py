"""
Pydantic Schemas for Purchase Orders & Goods Receiving
"""
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class PurchaseOrderItemBase(BaseModel):
    product_id: int
    expected_quantity: int = Field(gt=0, description="Expected quantity from vendor")
    unit_price: Optional[float] = Field(default=None, ge=0.0)


class PurchaseOrderItemCreate(PurchaseOrderItemBase):
    pass


class PurchaseOrderItemResponse(PurchaseOrderItemBase):
    id: int
    po_id: int
    product_sku: Optional[str] = None
    product_name: Optional[str] = None
    received_quantity: int = 0
    remaining_quantity: int = 0

    model_config = ConfigDict(from_attributes=True)


class PurchaseOrderBase(BaseModel):
    po_number: str = Field(..., min_length=2, max_length=100)
    vendor_name: str = Field(..., min_length=2, max_length=200)
    notes: Optional[str] = None


class PurchaseOrderCreate(PurchaseOrderBase):
    items: List[PurchaseOrderItemCreate] = Field(..., min_length=1)


class PurchaseOrderUpdate(BaseModel):
    vendor_name: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class PurchaseOrderResponse(PurchaseOrderBase):
    id: int
    status: str
    created_by: Optional[int] = None
    created_at: datetime
    updated_at: datetime
    items: List[PurchaseOrderItemResponse] = []
    total_expected_units: int = 0
    total_received_units: int = 0
    completion_percentage: float = 0.0

    model_config = ConfigDict(from_attributes=True)


class PurchaseOrderReceiveItemRequest(BaseModel):
    storage_location_id: int
    received_quantity: int = Field(gt=0, description="Quantity received and counted")
    gross_weight_g: Optional[float] = None
    tare_weight_g: Optional[float] = None
    net_weight_g: Optional[float] = None
    idempotency_key: str = Field(..., min_length=4)
    notes: Optional[str] = None


class PurchaseOrderReceiveItemResponse(BaseModel):
    success: bool
    po_id: int
    po_number: str
    po_status: str
    item_id: int
    product_id: int
    received_delta: int
    total_received: int
    remaining_quantity: int
    inventory_transaction_id: int
    message: str
