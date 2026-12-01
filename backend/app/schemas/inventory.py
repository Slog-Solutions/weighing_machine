"""
Inventory Management Schemas
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class StockInwardRequest(BaseModel):
    product_id: int
    storage_location_id: int
    quantity: int = Field(..., gt=0)
    gross_weight_g: Optional[float] = None
    tare_weight_g: Optional[float] = None
    net_weight_g: Optional[float] = None
    supplier_reference: Optional[str] = None
    notes: Optional[str] = None
    idempotency_key: str = Field(..., min_length=4, max_length=150)


class StockOutwardRequest(BaseModel):
    product_id: int
    storage_location_id: int
    quantity: int = Field(..., gt=0)
    gross_weight_g: Optional[float] = None
    tare_weight_g: Optional[float] = None
    net_weight_g: Optional[float] = None
    notes: Optional[str] = None
    idempotency_key: str = Field(..., min_length=4, max_length=150)


class StockAdjustmentRequest(BaseModel):
    product_id: int
    storage_location_id: int
    physical_quantity: int = Field(..., ge=0, description="Actual physical count counted on shelf")
    reason: str = Field(..., min_length=3, max_length=300, description="Audit reason for discrepancy adjustment")
    idempotency_key: str = Field(..., min_length=4, max_length=150)


class StockTransferRequest(BaseModel):
    product_id: int
    from_location_id: int
    to_location_id: int
    quantity: int = Field(..., gt=0)
    notes: Optional[str] = None
    idempotency_key: str = Field(..., min_length=4, max_length=150)


class InventoryBalanceResponse(BaseModel):
    id: int
    product_id: int
    product_name: str
    product_sku: str
    storage_location_id: int
    location_code: str
    warehouse_name: str
    quantity_on_hand: int
    total_product_stock: int = 0
    minimum_stock: int
    apw_g: Optional[float] = None
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class InventoryTransactionResponse(BaseModel):
    id: int
    transaction_number: str
    product_id: int
    product_name: Optional[str] = None
    product_sku: Optional[str] = None
    storage_location_id: int
    location_code: Optional[str] = None
    transaction_type: str
    quantity_delta: int
    gross_weight_g: Optional[float] = None
    tare_weight_g: Optional[float] = None
    net_weight_g: Optional[float] = None
    average_piece_weight_g: Optional[float] = None
    supplier_reference: Optional[str] = None
    notes: Optional[str] = None
    idempotency_key: str
    created_by: int
    creator_name: Optional[str] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
