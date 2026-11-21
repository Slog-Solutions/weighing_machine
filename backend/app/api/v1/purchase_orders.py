"""
Purchase Orders & Goods Inward Receiving Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_active_manager_or_admin, get_current_user, get_db
from backend.app.models.user import User
from backend.app.schemas.purchase_order import (
    PurchaseOrderCreate,
    PurchaseOrderResponse,
    PurchaseOrderReceiveItemRequest,
    PurchaseOrderReceiveItemResponse,
)
from backend.app.services.purchase_order_service import PurchaseOrderService

router = APIRouter(prefix="/purchase-orders", tags=["Purchase Orders"])


@router.get("", response_model=List[PurchaseOrderResponse])
def list_purchase_orders(
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status (OPEN, PARTIALLY_RECEIVED, COMPLETED, CANCELLED)"),
    search: Optional[str] = Query(None, description="Search by PO number or vendor name"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """List purchase orders with fulfillment progress metrics."""
    pos = PurchaseOrderService.list_purchase_orders(db, status=status_filter, search=search)
    return [PurchaseOrderService.build_po_response(po) for po in pos]


@router.post("", response_model=PurchaseOrderResponse, status_code=status.HTTP_201_CREATED)
def create_purchase_order(
    po_in: PurchaseOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    """Create a new purchase order."""
    try:
        po = PurchaseOrderService.create_purchase_order(db, po_in, user_id=current_user.id)
        return PurchaseOrderService.build_po_response(po)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get("/{po_id}", response_model=PurchaseOrderResponse)
def get_purchase_order(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """Get purchase order details and line items."""
    try:
        po = PurchaseOrderService.get_purchase_order(db, po_id)
        return PurchaseOrderService.build_po_response(po)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.post("/{po_id}/items/{item_id}/receive", response_model=PurchaseOrderReceiveItemResponse)
def receive_po_item(
    po_id: int,
    item_id: int,
    req: PurchaseOrderReceiveItemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """
    Receive inward batch against a PO line item using verified scale weight.
    Updates PO line item progress and commits atomic stock transaction to the inventory bin.
    """
    try:
        return PurchaseOrderService.receive_po_item(db, po_id, item_id, req, user_id=current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
