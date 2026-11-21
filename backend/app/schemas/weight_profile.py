"""
Weight Profile and Calibration Schemas
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class WeightProfileBase(BaseModel):
    profile_name: str = Field(default="Standard Profile", min_length=1, max_length=100)
    average_piece_weight_g: float = Field(..., gt=0, description="Average Piece Weight in grams")
    reference_quantity: int = Field(..., gt=0, description="Count of reference pieces in sample")
    reference_net_weight_g: float = Field(..., gt=0, description="Net weight of the reference sample in grams")
    lot_number: Optional[str] = None
    sample_count: int = Field(default=1, ge=1)
    is_active: bool = False


class WeightProfileCreate(WeightProfileBase):
    pass


class WeightProfileUpdate(BaseModel):
    profile_name: Optional[str] = None
    is_active: Optional[bool] = None
    lot_number: Optional[str] = None


class WeightProfileResponse(WeightProfileBase):
    id: int
    product_id: int
    created_by: Optional[int] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class CalibrationCalculateRequest(BaseModel):
    reference_quantity: int = Field(..., gt=0, description="Number of sample pieces")
    reference_net_weight_g: float = Field(..., gt=0, description="Net sample weight in grams")
    scale_division_g: float = Field(default=1.0, gt=0, description="Scale division in grams")


class CalibrationCalculateResponse(BaseModel):
    reference_quantity: int
    reference_net_weight_g: float
    average_piece_weight_g: float
    resolution_ratio_pct: float
    quality_warning: Optional[str] = None
    is_suitable: bool
