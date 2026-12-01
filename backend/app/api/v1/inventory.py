"""
Inventory Operations API Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.app.api.deps import (
    get_current_active_manager_or_admin,
    get_current_user,
    get_db,
)
from backend.app.models.user import User
from backend.app.schemas.inventory import (
    InventoryBalanceResponse,
    InventoryTransactionResponse,
    StockAdjustmentRequest,
    StockInwardRequest,
    StockOutwardRequest,
    StockTransferRequest,
)
from backend.app.services.inventory_service import InventoryService

router = APIRouter(prefix="/inventory", tags=["Inventory"])


@router.get("/balances", response_model=List[InventoryBalanceResponse])
def get_inventory_balances(
    product_id: Optional[int] = Query(None),
    warehouse_id: Optional[int] = Query(None),
    storage_location_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    balances = InventoryService.get_balances(
        db=db,
        product_id=product_id,
        warehouse_id=warehouse_id,
        storage_location_id=storage_location_id,
    )
    product_totals = InventoryService.get_product_totals(db)
    res = []
    for b in balances:
        prod = b.product
        loc = b.storage_location
        apw = prod.active_weight_profile.average_piece_weight_g if prod.active_weight_profile else None
        res.append(
            InventoryBalanceResponse(
                id=b.id,
                product_id=prod.id,
                product_name=prod.name,
                product_sku=prod.sku,
                storage_location_id=loc.id,
                location_code=loc.location_code,
                warehouse_name=loc.warehouse.name if loc.warehouse else "Main",
                quantity_on_hand=b.quantity_on_hand,
                total_product_stock=product_totals.get(prod.id, b.quantity_on_hand),
                minimum_stock=prod.minimum_stock,
                apw_g=apw,
                updated_at=b.updated_at,
            )
        )
    return res


@router.get("/balances/{product_id}", response_model=List[InventoryBalanceResponse])
def get_product_balances(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    return get_inventory_balances(product_id=product_id, db=db, current_user=current_user)


@router.post("/receive", response_model=InventoryTransactionResponse, status_code=status.HTTP_201_CREATED)
def receive_stock(
    req: StockInwardRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    try:
        return InventoryService.receive_stock(db, req, user_id=current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/issue", response_model=InventoryTransactionResponse, status_code=status.HTTP_201_CREATED)
def issue_stock(
    req: StockOutwardRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    try:
        return InventoryService.issue_stock(db, req, user_id=current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/adjust", response_model=InventoryTransactionResponse)
def adjust_stock(
    req: StockAdjustmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    try:
        return InventoryService.adjust_stock(db, req, user_id=current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/transfer")
def transfer_stock(
    req: StockTransferRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    try:
        out_txn, in_txn = InventoryService.transfer_stock(db, req, user_id=current_user.id)
        return {"outward_transaction": out_txn.transaction_number, "inward_transaction": in_txn.transaction_number}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get("/transactions", response_model=List[InventoryTransactionResponse])
def get_inventory_transactions(
    product_id: Optional[int] = Query(None),
    transaction_type: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    txns, _ = InventoryService.get_transactions(
        db=db,
        product_id=product_id,
        transaction_type=transaction_type,
        skip=skip,
        limit=limit,
    )
    res = []
    for t in txns:
        res.append(
            InventoryTransactionResponse(
                id=t.id,
                transaction_number=t.transaction_number,
                product_id=t.product_id,
                product_name=t.product.name if t.product else None,
                product_sku=t.product.sku if t.product else None,
                storage_location_id=t.storage_location_id,
                location_code=t.storage_location.location_code if t.storage_location else None,
                transaction_type=t.transaction_type,
                quantity_delta=t.quantity_delta,
                gross_weight_g=t.gross_weight_g,
                tare_weight_g=t.tare_weight_g,
                net_weight_g=t.net_weight_g,
                average_piece_weight_g=t.average_piece_weight_g,
                supplier_reference=t.supplier_reference,
                notes=t.notes,
                idempotency_key=t.idempotency_key,
                created_by=t.created_by,
                creator_name=t.creator.name if t.creator else None,
                created_at=t.created_at,
            )
        )
    return res
