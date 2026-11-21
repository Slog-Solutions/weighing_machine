"""
Reports and Dashboard Analytics Schemas
"""
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel


class DashboardReportResponse(BaseModel):
    total_products: int
    total_categories: int
    total_stock_pieces: int
    low_stock_count: int
    out_of_stock_count: int
    today_inward_pieces: int
    today_outward_pieces: int
    scale_connected: bool
    scale_device_name: str
    scale_status: str


class LowStockItemResponse(BaseModel):
    product_id: int
    sku: str
    name: str
    category_name: Optional[str] = None
    total_stock: int
    minimum_stock: int
    deficit: int


class StockReportItemResponse(BaseModel):
    product_id: int
    sku: str
    name: str
    category_name: Optional[str] = None
    unit: str
    total_stock: int
    minimum_stock: int
    apw_g: Optional[float] = None
    estimated_total_weight_kg: Optional[float] = None
    status: str  # IN_STOCK, LOW_STOCK, OUT_OF_STOCK


class ConsumptionReportItemResponse(BaseModel):
    product_id: int
    sku: str
    name: str
    total_issued_pieces: int
    total_received_pieces: int
    transaction_count: int
