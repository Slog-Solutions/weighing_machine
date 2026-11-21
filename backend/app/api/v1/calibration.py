"""
Weight Calibration & Profile API Endpoints
"""
from typing import Any, List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_active_manager_or_admin, get_current_user, get_db
from backend.app.models.user import User
from backend.app.schemas.weight_profile import (
    CalibrationCalculateRequest,
    CalibrationCalculateResponse,
    WeightProfileCreate,
    WeightProfileResponse,
)
from backend.app.services.calibration_service import CalibrationService
from backend.app.services.counting_service import CountingEngine

router = APIRouter(tags=["Calibration"])


@router.post("/calibration/calculate", response_model=CalibrationCalculateResponse)
def calculate_calibration_preview(
    req: CalibrationCalculateRequest,
    current_user: User = Depends(get_current_user),
) -> Any:
    """
    Preview APW and resolution ratio suitability before saving.
    """
    try:
        apw = CountingEngine.calculate_apw(req.reference_net_weight_g, req.reference_quantity)
        ratio, warning, is_suitable = CountingEngine.check_calibration_quality(apw, req.scale_division_g)
        return CalibrationCalculateResponse(
            reference_quantity=req.reference_quantity,
            reference_net_weight_g=req.reference_net_weight_g,
            average_piece_weight_g=apw,
            resolution_ratio_pct=ratio,
            quality_warning=warning,
            is_suitable=is_suitable,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get("/products/{product_id}/weight-profiles", response_model=List[WeightProfileResponse])
def list_product_weight_profiles(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    return CalibrationService.get_profiles_for_product(db, product_id)


@router.post("/products/{product_id}/weight-profiles", response_model=WeightProfileResponse, status_code=status.HTTP_201_CREATED)
def create_product_weight_profile(
    product_id: int,
    profile_in: WeightProfileCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    try:
        return CalibrationService.create_profile(
            db=db,
            product_id=product_id,
            profile_in=profile_in,
            created_by_user_id=current_user.id,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/weight-profiles/{profile_id}/activate", response_model=WeightProfileResponse)
def activate_weight_profile(
    profile_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    try:
        return CalibrationService.activate_profile(db, profile_id, user_id=current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
