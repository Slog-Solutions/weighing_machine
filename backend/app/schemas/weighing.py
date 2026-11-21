"""
Weighing Session Schemas
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class SessionCreateRequest(BaseModel):
    product_id: int
    transaction_type: str = Field(..., description="INWARD, OUTWARD, ADJUSTMENT, or VERIFICATION")
    storage_location_id: int
    device_id: int = Field(default=1)


class SessionTareRequest(BaseModel):
    tare_weight_g: Optional[float] = Field(default=None, ge=0)


class SessionPreviewResponse(BaseModel):
    session_id: int
    session_number: str
    product_id: int
    product_name: str
    sku: str
    apw_g: float
    gross_weight_g: float
    tare_weight_g: float
    net_weight_g: float
    raw_estimated_quantity: float
    estimated_quantity: int
    stable: bool
    status: str
    transaction_type: str
    current_location_stock: int
    projected_location_stock: int
    quality_warning: Optional[str] = None
    is_confirmable: bool


class SessionConfirmRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=4, max_length=150)
    supplier_reference: Optional[str] = None
    notes: Optional[str] = None


class SessionResponse(BaseModel):
    id: int
    session_number: str
    product_id: int
    weight_profile_id: Optional[int] = None
    device_id: Optional[int] = None
    transaction_type: str
    storage_location_id: Optional[int] = None
    tare_weight_g: float
    gross_weight_g: float
    net_weight_g: float
    estimated_quantity: int
    stable: bool
    status: str
    operator_id: int
    created_at: datetime
    confirmed_at: Optional[datetime] = None
    model_config = ConfigDict(from_attributes=True)
