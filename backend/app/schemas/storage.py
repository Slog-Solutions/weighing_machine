"""
Warehouse and Storage Location Schemas
"""
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class WarehouseBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    address: Optional[str] = None
    is_active: bool = True


class WarehouseCreate(WarehouseBase):
    pass


class WarehouseBriefResponse(WarehouseBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class StorageLocationBase(BaseModel):
    warehouse_id: int
    parent_location_id: Optional[int] = None
    location_code: str = Field(..., min_length=1, max_length=100)
    location_type: str = Field(default="BIN")  # WAREHOUSE, ZONE, RACK, SHELF, BIN
    description: Optional[str] = None
    is_active: bool = True


class StorageLocationCreate(StorageLocationBase):
    pass


class StorageLocationBriefResponse(StorageLocationBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class WarehouseResponse(WarehouseBase):
    id: int
    created_at: datetime
    locations: List[StorageLocationBriefResponse] = []
    model_config = ConfigDict(from_attributes=True)


class StorageLocationResponse(StorageLocationBase):
    id: int
    created_at: datetime
    warehouse: Optional[WarehouseBriefResponse] = None
    model_config = ConfigDict(from_attributes=True)
