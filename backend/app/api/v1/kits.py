"""
Assembly Kits & BOM API Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_active_manager_or_admin, get_current_user, get_db
from backend.app.models.user import User
from backend.app.schemas.kit import (
    KitCreate,
    KitUpdate,
    KitResponse,
    KitWeightVerifyRequest,
    KitWeightVerifyResponse,
    KitIssueRequest,
    KitIssueResponse,
)
from backend.app.services.kit_service import KitService

router = APIRouter(prefix="/kits", tags=["Assembly Kits & BOM"])


@router.get("", response_model=List[KitResponse])
def list_kits(
    search: Optional[str] = Query(None, description="Search by SKU or kit name"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """List assembly kits with calculated theoretical BOM weights."""
    kits = KitService.list_kits(db, search=search, is_active=is_active)
    return [KitService.build_kit_response(k) for k in kits]


@router.post("", response_model=KitResponse, status_code=status.HTTP_201_CREATED)
def create_kit(
    kit_in: KitCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    """Create a new assembly kit (BOM)."""
    try:
        kit = KitService.create_kit(db, kit_in, user_id=current_user.id)
        return KitService.build_kit_response(kit)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get("/{kit_id}", response_model=KitResponse)
def get_kit(
    kit_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """Get single kit BOM details."""
    try:
        kit = KitService.get_kit(db, kit_id)
        return KitService.build_kit_response(kit)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.put("/{kit_id}", response_model=KitResponse)
def update_kit(
    kit_id: int,
    kit_in: KitUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    """Update kit BOM definitions."""
    try:
        kit = KitService.update_kit(db, kit_id, kit_in, user_id=current_user.id)
        return KitService.build_kit_response(kit)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{kit_id}/weigh-verify", response_model=KitWeightVerifyResponse)
def verify_kit_weight(
    kit_id: int,
    req: KitWeightVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """
    Verify physical assembled kit package against theoretical BOM weight.
    Detects whether any component is missing or excess based on individual APW comparisons.
    """
    try:
        return KitService.verify_kit_weight(db, kit_id, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{kit_id}/issue", response_model=KitIssueResponse)
def issue_kit(
    kit_id: int,
    req: KitIssueRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    """
    Atomically dispatch kit assemblies and deduct constituent items from stock.
    Enforces idempotency and balance sufficiency across inventory bins.
    """
    try:
        return KitService.issue_kit(db, kit_id, req, user_id=current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
