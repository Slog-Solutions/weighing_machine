"""
Reports & Analytics API Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, get_db
from backend.app.models.user import User
from backend.app.schemas.report import (
    ConsumptionReportItemResponse,
    DashboardReportResponse,
    LowStockItemResponse,
    StockReportItemResponse,
)
from backend.app.services.report_service import ReportService

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get("/dashboard", response_model=DashboardReportResponse)
def get_dashboard_metrics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    return ReportService.get_dashboard_metrics(db)


@router.get("/low-stock", response_model=List[LowStockItemResponse])
def get_low_stock_report(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    return ReportService.get_low_stock_report(db)


@router.get("/stock", response_model=List[StockReportItemResponse])
def get_stock_report(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    return ReportService.get_stock_report(db)


@router.get("/product-consumption", response_model=List[ConsumptionReportItemResponse])
def get_consumption_report(
    days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    return ReportService.get_consumption_report(db, days=days)


@router.get("/export/stock.csv")
def export_stock_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    csv_content = ReportService.export_stock_csv(db)
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=stock_report.csv"},
    )


@router.get("/export/transactions.csv")
def export_transactions_csv(
    product_id: Optional[int] = Query(None, description="Optional product filter"),
    transaction_type: Optional[str] = Query(None, description="Optional transaction type filter"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    csv_content = ReportService.export_transactions_csv(db, product_id=product_id, transaction_type=transaction_type)
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=transaction_ledger.csv"},
    )
