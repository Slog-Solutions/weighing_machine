"""
Product Pydantic Schemas
"""
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field

from backend.app.schemas.category import CategoryResponse
from backend.app.schemas.weight_profile import WeightProfileResponse


class ProductBase(BaseModel):
    sku: str = Field(..., min_length=1, max_length=100)
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    category_id: Optional[int] = None
    unit: str = Field(default="Pieces")
    minimum_stock: int = Field(default=0, ge=0)
    is_active: bool = True


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    sku: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
    category_id: Optional[int] = None
    unit: Optional[str] = None
    minimum_stock: Optional[int] = None
    is_active: Optional[bool] = None


class ProductResponse(ProductBase):
    id: int
    created_at: datetime
    updated_at: datetime
    category: Optional[CategoryResponse] = None
    active_weight_profile: Optional[WeightProfileResponse] = None
    total_stock_on_hand: Optional[int] = 0
    model_config = ConfigDict(from_attributes=True)


class ProductImportSummary(BaseModel):
    imported_count: int
    updated_count: int
    skipped_count: int
    errors: List[str] = []
