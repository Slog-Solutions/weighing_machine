"""
API v1 Router Aggregator
"""
from fastapi import APIRouter

from backend.app.api.v1.auth import router as auth_router
from backend.app.api.v1.users import router as users_router
from backend.app.api.v1.products import router as products_router
from backend.app.api.v1.categories import router as categories_router
from backend.app.api.v1.calibration import router as calibration_router
from backend.app.api.v1.scales import router as scales_router
from backend.app.api.v1.weighing import router as weighing_router
from backend.app.api.v1.inventory import router as inventory_router
from backend.app.api.v1.warehouses import router as warehouses_router
from backend.app.api.v1.reports import router as reports_router
from backend.app.api.v1.stream import router as stream_router
from backend.app.api.v1.audit_logs import router as audit_logs_router
from backend.app.api.v1.kits import router as kits_router
from backend.app.api.v1.purchase_orders import router as purchase_orders_router

api_router = APIRouter()

api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(products_router)
api_router.include_router(categories_router)
api_router.include_router(calibration_router)
api_router.include_router(scales_router)
api_router.include_router(weighing_router)
api_router.include_router(inventory_router)
api_router.include_router(warehouses_router)
api_router.include_router(reports_router)
api_router.include_router(stream_router)
api_router.include_router(audit_logs_router)
api_router.include_router(kits_router)
api_router.include_router(purchase_orders_router)
