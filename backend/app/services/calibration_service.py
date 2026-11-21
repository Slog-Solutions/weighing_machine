"""
Weight Calibration Service
Handles APW calibration sampling, versioned weight profiles, and profile activation.
"""
from typing import List, Optional
from sqlalchemy.orm import Session

from backend.app.models.product import Product
from backend.app.models.weight_profile import ProductWeightProfile
from backend.app.schemas.weight_profile import WeightProfileCreate
from backend.app.services.counting_service import CountingEngine
from backend.app.services.audit_service import AuditService


class CalibrationService:
    @staticmethod
    def get_profiles_for_product(db: Session, product_id: int) -> List[ProductWeightProfile]:
        return (
            db.query(ProductWeightProfile)
            .filter(ProductWeightProfile.product_id == product_id)
            .order_by(ProductWeightProfile.created_at.desc())
            .all()
        )

    @staticmethod
    def get_profile(db: Session, profile_id: int) -> Optional[ProductWeightProfile]:
        return db.query(ProductWeightProfile).filter(ProductWeightProfile.id == profile_id).first()

    @staticmethod
    def create_profile(
        db: Session,
        product_id: int,
        profile_in: WeightProfileCreate,
        created_by_user_id: Optional[int] = None,
    ) -> ProductWeightProfile:
        prod = db.query(Product).filter(Product.id == product_id).first()
        if not prod:
            raise ValueError(f"Product {product_id} not found.")

        # Re-verify APW formula mathematically
        computed_apw = CountingEngine.calculate_apw(
            profile_in.reference_net_weight_g,
            profile_in.reference_quantity,
        )

        # If incoming profile requests activation immediately, deactivate older profiles
        if profile_in.is_active:
            db.query(ProductWeightProfile).filter(
                ProductWeightProfile.product_id == product_id,
                ProductWeightProfile.is_active == True,
            ).update({"is_active": False})

        profile = ProductWeightProfile(
            product_id=product_id,
            profile_name=profile_in.profile_name,
            average_piece_weight_g=computed_apw,
            reference_quantity=profile_in.reference_quantity,
            reference_net_weight_g=profile_in.reference_net_weight_g,
            lot_number=profile_in.lot_number,
            sample_count=profile_in.sample_count,
            is_active=profile_in.is_active,
            created_by=created_by_user_id,
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)

        AuditService.log(
            db=db,
            action="CREATE_CALIBRATION_PROFILE",
            entity_type="CALIBRATION",
            entity_id=str(profile.id),
            user_id=created_by_user_id,
            new_values={
                "product_id": product_id,
                "profile_name": profile.profile_name,
                "apw_g": profile.average_piece_weight_g,
                "is_active": profile.is_active,
            },
        )
        return profile

    @staticmethod
    def activate_profile(db: Session, profile_id: int, user_id: Optional[int] = None) -> ProductWeightProfile:
        """
        Activates the specified weight profile and deactivates all other profiles for the same product.
        """
        profile = CalibrationService.get_profile(db, profile_id)
        if not profile:
            raise ValueError(f"Weight profile {profile_id} not found.")

        # Deactivate all active profiles for this product
        db.query(ProductWeightProfile).filter(
            ProductWeightProfile.product_id == profile.product_id,
            ProductWeightProfile.is_active == True,
        ).update({"is_active": False})

        profile.is_active = True
        db.commit()
        db.refresh(profile)

        AuditService.log(
            db=db,
            action="ACTIVATE_CALIBRATION_PROFILE",
            entity_type="CALIBRATION",
            entity_id=str(profile.id),
            user_id=user_id,
            new_values={
                "product_id": profile.product_id,
                "profile_id": profile.id,
                "apw_g": profile.average_piece_weight_g,
            },
        )
        return profile
