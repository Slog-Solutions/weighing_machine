"""
Purchase Order & Goods Receiving Service
Manages Purchase Orders and provides digital scale receiving integration for line items.
"""
from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from backend.app.models.product import Product
from backend.app.models.storage_location import StorageLocation
from backend.app.schemas.purchase_order import (
    PurchaseOrderCreate,
    PurchaseOrderUpdate,
    PurchaseOrderResponse,
    PurchaseOrderItemResponse,
    PurchaseOrderReceiveItemRequest,
    PurchaseOrderReceiveItemResponse,
)
from backend.app.schemas.inventory import StockInwardRequest
from backend.app.services.inventory_service import InventoryService
from backend.app.services.audit_service import AuditService


class PurchaseOrderService:
    @staticmethod
    def build_po_response(po: PurchaseOrder) -> PurchaseOrderResponse:
        """Calculates line item metrics and overall completion percentage."""
        total_exp = 0
        total_rec = 0
        items_resp = []

        for it in po.items:
            prod = it.product
            rem = max(0, it.expected_quantity - it.received_quantity)
            total_exp += it.expected_quantity
            total_rec += it.received_quantity
            items_resp.append(
                PurchaseOrderItemResponse(
                    id=it.id,
                    po_id=it.po_id,
                    product_id=it.product_id,
                    product_sku=prod.sku if prod else "",
                    product_name=prod.name if prod else "",
                    expected_quantity=it.expected_quantity,
                    received_quantity=it.received_quantity,
                    remaining_quantity=rem,
                    unit_price=it.unit_price,
                )
            )

        pct = round((total_rec / total_exp * 100), 1) if total_exp > 0 else 0.0

        return PurchaseOrderResponse(
            id=po.id,
            po_number=po.po_number,
            vendor_name=po.vendor_name,
            status=po.status,
            notes=po.notes,
            created_by=po.created_by,
            created_at=po.created_at,
            updated_at=po.updated_at,
            items=items_resp,
            total_expected_units=total_exp,
            total_received_units=total_rec,
            completion_percentage=pct,
        )

    @staticmethod
    def create_purchase_order(db: Session, req: PurchaseOrderCreate, user_id: int) -> PurchaseOrder:
        """Creates a new Purchase Order with expected product quantities."""
        existing = db.query(PurchaseOrder).filter(PurchaseOrder.po_number == req.po_number.strip().upper()).first()
        if existing:
            raise ValueError(f"Purchase order with number '{req.po_number}' already exists.")

        for item_in in req.items:
            p = db.query(Product).filter(Product.id == item_in.product_id).first()
            if not p:
                raise ValueError(f"Product ID {item_in.product_id} not found.")

        po = PurchaseOrder(
            po_number=req.po_number.strip().upper(),
            vendor_name=req.vendor_name.strip(),
            status="OPEN",
            notes=req.notes.strip() if req.notes else None,
            created_by=user_id,
        )
        db.add(po)
        db.flush()

        for item_in in req.items:
            po_item = PurchaseOrderItem(
                po_id=po.id,
                product_id=item_in.product_id,
                expected_quantity=item_in.expected_quantity,
                received_quantity=0,
                unit_price=item_in.unit_price,
            )
            db.add(po_item)

        db.commit()
        db.refresh(po)

        AuditService.log(
            db,
            action="CREATE_PURCHASE_ORDER",
            entity_type="PURCHASE_ORDER",
            entity_id=str(po.id),
            user_id=user_id,
            new_values={"po_number": po.po_number, "vendor": po.vendor_name, "items_count": len(req.items)},
        )
        return po

    @staticmethod
    def get_purchase_order(db: Session, po_id: int) -> PurchaseOrder:
        po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id).first()
        if not po:
            raise ValueError(f"Purchase Order ID {po_id} not found.")
        return po

    @staticmethod
    def list_purchase_orders(
        db: Session,
        status: Optional[str] = None,
        search: Optional[str] = None,
    ) -> List[PurchaseOrder]:
        q = db.query(PurchaseOrder)
        if status and isinstance(status, str):
            q = q.filter(PurchaseOrder.status == status.strip().upper())
        if search and isinstance(search, str):
            term = f"%{search.strip()}%"
            q = q.filter((PurchaseOrder.po_number.ilike(term)) | (PurchaseOrder.vendor_name.ilike(term)))
        return q.order_by(PurchaseOrder.created_at.desc()).all()

    @staticmethod
    def receive_po_item(
        db: Session,
        po_id: int,
        item_id: int,
        req: PurchaseOrderReceiveItemRequest,
        user_id: int,
    ) -> PurchaseOrderReceiveItemResponse:
        """
        Receives an inward shipment of a PO item, records scale weight parameters,
        increments inventory balance in the bin, and updates PO fulfillment status.
        """
        po = PurchaseOrderService.get_purchase_order(db, po_id)
        if po.status in ("CANCELLED", "COMPLETED"):
            raise ValueError(f"Cannot receive against purchase order '{po.po_number}' with status '{po.status}'.")

        item = (
            db.query(PurchaseOrderItem)
            .filter(PurchaseOrderItem.id == item_id, PurchaseOrderItem.po_id == po.id)
            .first()
        )
        if not item:
            raise ValueError(f"Purchase order item ID {item_id} not found in PO '{po.po_number}'.")

        if req.received_quantity <= 0:
            raise ValueError("Received quantity must be greater than 0.")

        loc = db.query(StorageLocation).filter(StorageLocation.id == req.storage_location_id).first()
        if not loc:
            raise ValueError(f"Storage location ID {req.storage_location_id} not found.")

        # 1. Atomic inventory inward
        inward_notes = f"PO {po.po_number} Receipt. {req.notes or ''}".strip()
        inward_req = StockInwardRequest(
            product_id=item.product_id,
            storage_location_id=req.storage_location_id,
            quantity=req.received_quantity,
            gross_weight_g=req.gross_weight_g,
            tare_weight_g=req.tare_weight_g,
            net_weight_g=req.net_weight_g,
            notes=inward_notes,
            idempotency_key=req.idempotency_key.strip(),
        )
        txn = InventoryService.receive_stock(db, inward_req, user_id=user_id)

        # 2. Update PO line item received quantity
        item.received_quantity += req.received_quantity

        # 3. Re-evaluate PO overall status
        all_completed = True
        any_received = False
        for it in po.items:
            if it.received_quantity < it.expected_quantity:
                all_completed = False
            if it.received_quantity > 0:
                any_received = True

        if all_completed:
            po.status = "COMPLETED"
        elif any_received:
            po.status = "PARTIALLY_RECEIVED"
        else:
            po.status = "OPEN"

        po.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(po)
        db.refresh(item)

        AuditService.log(
            db,
            action="RECEIVE_PO_ITEM",
            entity_type="PURCHASE_ORDER",
            entity_id=str(po.id),
            user_id=user_id,
            new_values={
                "po_number": po.po_number,
                "item_id": item.id,
                "product_id": item.product_id,
                "received_qty": req.received_quantity,
                "new_status": po.status,
            },
        )

        remaining = max(0, item.expected_quantity - item.received_quantity)
        return PurchaseOrderReceiveItemResponse(
            success=True,
            po_id=po.id,
            po_number=po.po_number,
            po_status=po.status,
            item_id=item.id,
            product_id=item.product_id,
            received_delta=req.received_quantity,
            total_received=item.received_quantity,
            remaining_quantity=remaining,
            inventory_transaction_id=txn.id,
            message=f"Received {req.received_quantity} units against {po.po_number}. Remaining: {remaining}.",
        )
