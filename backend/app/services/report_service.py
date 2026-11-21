"""
Reporting and Analytics Service
Generates dashboard metrics, low-stock alerts, stock valuation/weight summaries,
and CSV exports.
"""
import csv
from datetime import datetime, timezone, timedelta
import io
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.hardware.manager import scale_manager
from backend.app.models.product import Product
from backend.app.models.category import Category
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.models.inventory_transaction import InventoryTransaction
from backend.app.schemas.report import (
    DashboardReportResponse,
    LowStockItemResponse,
    StockReportItemResponse,
    ConsumptionReportItemResponse,
)


class ReportService:
    @staticmethod
    def get_dashboard_metrics(db: Session) -> DashboardReportResponse:
        total_products = db.query(Product).filter(Product.is_active == True).count()
        total_categories = db.query(Category).count()

        total_pieces = db.query(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0)).scalar() or 0

        # Low stock and out of stock
        low_stock_count = 0
        out_of_stock_count = 0
        products = db.query(Product).filter(Product.is_active == True).all()
        for p in products:
            on_hand = (
                db.query(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0))
                .filter(InventoryBalance.product_id == p.id)
                .scalar()
                or 0
            )
            if on_hand == 0:
                out_of_stock_count += 1
            elif on_hand <= p.minimum_stock:
                low_stock_count += 1

        # Today's inward and outward transactions
        today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        today_inward = (
            db.query(func.coalesce(func.sum(InventoryTransaction.quantity_delta), 0))
            .filter(
                InventoryTransaction.transaction_type == "INWARD",
                InventoryTransaction.created_at >= today_start,
            )
            .scalar()
            or 0
        )

        today_outward = (
            db.query(func.coalesce(func.sum(func.abs(InventoryTransaction.quantity_delta)), 0))
            .filter(
                InventoryTransaction.transaction_type == "OUTWARD",
                InventoryTransaction.created_at >= today_start,
            )
            .scalar()
            or 0
        )

        # Scale status
        reading = scale_manager.get_latest_reading(1)
        scale_connected = reading.status.value == "CONNECTED" and not reading.is_stale

        return DashboardReportResponse(
            total_products=total_products,
            total_categories=total_categories,
            total_stock_pieces=int(total_pieces),
            low_stock_count=low_stock_count,
            out_of_stock_count=out_of_stock_count,
            today_inward_pieces=int(today_inward),
            today_outward_pieces=int(today_outward),
            scale_connected=scale_connected,
            scale_device_name="PHOENIX SMART 8/20",
            scale_status=reading.status.value,
        )

    @staticmethod
    def get_low_stock_report(db: Session) -> List[LowStockItemResponse]:
        results = []
        products = db.query(Product).filter(Product.is_active == True).all()
        for p in products:
            on_hand = (
                db.query(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0))
                .filter(InventoryBalance.product_id == p.id)
                .scalar()
                or 0
            )
            if on_hand <= p.minimum_stock:
                results.append(
                    LowStockItemResponse(
                        product_id=p.id,
                        sku=p.sku,
                        name=p.name,
                        category_name=p.category.name if p.category else None,
                        total_stock=int(on_hand),
                        minimum_stock=p.minimum_stock,
                        deficit=max(0, p.minimum_stock - int(on_hand)),
                    )
                )
        return results

    @staticmethod
    def get_stock_report(db: Session) -> List[StockReportItemResponse]:
        results = []
        products = db.query(Product).order_by(Product.name.asc()).all()
        for p in products:
            on_hand = (
                db.query(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0))
                .filter(InventoryBalance.product_id == p.id)
                .scalar()
                or 0
            )
            apw = p.active_weight_profile.average_piece_weight_g if p.active_weight_profile else None
            est_wt_kg = round((on_hand * apw) / 1000.0, 3) if apw is not None else None

            if on_hand == 0:
                st = "OUT_OF_STOCK"
            elif on_hand <= p.minimum_stock:
                st = "LOW_STOCK"
            else:
                st = "IN_STOCK"

            results.append(
                StockReportItemResponse(
                    product_id=p.id,
                    sku=p.sku,
                    name=p.name,
                    category_name=p.category.name if p.category else None,
                    unit=p.unit,
                    total_stock=int(on_hand),
                    minimum_stock=p.minimum_stock,
                    apw_g=apw,
                    estimated_total_weight_kg=est_wt_kg,
                    status=st,
                )
            )
        return results

    @staticmethod
    def get_consumption_report(db: Session, days: int = 30) -> List[ConsumptionReportItemResponse]:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        products = db.query(Product).filter(Product.is_active == True).all()
        results = []

        for p in products:
            issued = (
                db.query(func.coalesce(func.sum(func.abs(InventoryTransaction.quantity_delta)), 0))
                .filter(
                    InventoryTransaction.product_id == p.id,
                    InventoryTransaction.transaction_type == "OUTWARD",
                    InventoryTransaction.created_at >= since,
                )
                .scalar()
                or 0
            )

            received = (
                db.query(func.coalesce(func.sum(InventoryTransaction.quantity_delta), 0))
                .filter(
                    InventoryTransaction.product_id == p.id,
                    InventoryTransaction.transaction_type == "INWARD",
                    InventoryTransaction.created_at >= since,
                )
                .scalar()
                or 0
            )

            tx_count = (
                db.query(InventoryTransaction)
                .filter(
                    InventoryTransaction.product_id == p.id,
                    InventoryTransaction.created_at >= since,
                )
                .count()
            )

            results.append(
                ConsumptionReportItemResponse(
                    product_id=p.id,
                    sku=p.sku,
                    name=p.name,
                    total_issued_pieces=int(issued),
                    total_received_pieces=int(received),
                    transaction_count=tx_count,
                )
            )
        return results

    @staticmethod
    def export_stock_csv(db: Session) -> str:
        report = ReportService.get_stock_report(db)
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["SKU", "Product Name", "Category", "Unit", "On Hand", "Min Stock", "APW (g)", "Total Wt (kg)", "Status"])
        for item in report:
            writer.writerow([
                item.sku,
                item.name,
                item.category_name or "",
                item.unit,
                item.total_stock,
                item.minimum_stock,
                f"{item.apw_g:.4f}" if item.apw_g else "",
                f"{item.estimated_total_weight_kg:.3f}" if item.estimated_total_weight_kg else "",
                item.status,
            ])
        return output.getvalue()

    @staticmethod
    def export_transactions_csv(db: Session, product_id: Optional[int] = None, transaction_type: Optional[str] = None) -> str:
        query = db.query(InventoryTransaction)
        if product_id:
            query = query.filter(InventoryTransaction.product_id == product_id)
        if transaction_type:
            query = query.filter(InventoryTransaction.transaction_type == transaction_type.upper())

        txns = query.order_by(InventoryTransaction.created_at.desc()).all()
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow([
            "Transaction Number",
            "Timestamp",
            "SKU",
            "Product Name",
            "Type",
            "Quantity Delta",
            "Gross Weight (g)",
            "Tare Weight (g)",
            "Net Weight (g)",
            "APW (g)",
            "Location",
            "Notes",
            "Operator",
        ])
        for tx in txns:
            writer.writerow([
                tx.transaction_number,
                tx.created_at.isoformat() if tx.created_at else "",
                tx.product.sku if tx.product else "",
                tx.product.name if tx.product else "",
                tx.transaction_type,
                tx.quantity_delta,
                f"{tx.gross_weight_g:.2f}" if tx.gross_weight_g is not None else "",
                f"{tx.tare_weight_g:.2f}" if tx.tare_weight_g is not None else "",
                f"{tx.net_weight_g:.2f}" if tx.net_weight_g is not None else "",
                f"{tx.average_piece_weight_g:.4f}" if tx.average_piece_weight_g is not None else "",
                tx.storage_location.location_code if tx.storage_location else "",
                tx.notes or "",
                tx.operator.name if tx.operator else "",
            ])
        return output.getvalue()
