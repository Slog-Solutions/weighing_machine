"""
Pydantic Schemas for Assembly Kits & Bill of Materials (BOM)
"""
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class KitItemBase(BaseModel):
    product_id: int
    quantity: int = Field(gt=0, description="Quantity of component in single kit")


class KitItemCreate(KitItemBase):
    pass


class KitItemResponse(KitItemBase):
    id: int
    product_sku: Optional[str] = None
    product_name: Optional[str] = None
    apw_g: Optional[float] = None
    item_theoretical_weight_g: Optional[float] = None

    model_config = ConfigDict(from_attributes=True)


class KitBase(BaseModel):
    sku: str = Field(..., min_length=2, max_length=100)
    name: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = None
    packaging_tare_g: float = Field(ge=0.0, default=0.0)
    tolerance_percentage: float = Field(gt=0.0, le=25.0, default=1.0)
    is_active: bool = True


class KitCreate(KitBase):
    items: List[KitItemCreate] = Field(..., min_length=1)


class KitUpdate(BaseModel):
    sku: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
    packaging_tare_g: Optional[float] = Field(default=None, ge=0.0)
    tolerance_percentage: Optional[float] = Field(default=None, gt=0.0, le=25.0)
    is_active: Optional[bool] = None
    items: Optional[List[KitItemCreate]] = None


class KitResponse(KitBase):
    id: int
    created_at: datetime
    updated_at: datetime
    items: List[KitItemResponse] = []
    theoretical_unit_weight_g: float = 0.0
    has_calibrated_items: bool = True

    model_config = ConfigDict(from_attributes=True)


class KitWeightVerifyRequest(BaseModel):
    measured_gross_g: float = Field(ge=0.0, description="Gross scale reading in grams")
    packaging_tare_g: Optional[float] = Field(default=None, ge=0.0, description="Container/bag tare weight")
    kits_count: int = Field(gt=0, default=1, description="Number of assembled kits placed on scale")


class KitWeightVerifyResponse(BaseModel):
    kit_id: int
    kit_sku: str
    kit_name: str
    kits_count: int
    packaging_tare_g: float
    measured_gross_g: float
    measured_net_g: float
    theoretical_unit_weight_g: float
    expected_total_net_g: float
    weight_delta_g: float
    error_percentage: float
    tolerance_percentage: float
    is_verified: bool
    status: str  # "PASSED", "UNDERWEIGHT", "OVERWEIGHT"
    diagnostic_message: str
    suspected_part: Optional[str] = None


class KitIssueItemLocation(BaseModel):
    product_id: int
    storage_location_id: int


class KitIssueRequest(BaseModel):
    kits_count: int = Field(gt=0, default=1)
    idempotency_key: str = Field(..., min_length=4)
    storage_location_id: Optional[int] = None
    location_mappings: Optional[List[KitIssueItemLocation]] = None
    notes: Optional[str] = None


class KitIssueResponse(BaseModel):
    success: bool
    kit_id: int
    kits_count: int
    transactions_created: int
    message: str
    transaction_ids: List[int] = []
