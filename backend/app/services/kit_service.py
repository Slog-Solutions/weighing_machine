"""
Kit & Bill of Materials (BOM) Service
Calculates theoretical assembly weights, verifies physical assembled kits against digital scales,
and atomically issues kit component inventories.
"""
from datetime import datetime, timezone
from typing import List, Optional, Tuple
import uuid
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.models.kit import Kit, KitItem
from backend.app.models.product import Product
from backend.app.models.storage_location import StorageLocation
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.models.inventory_transaction import InventoryTransaction
from backend.app.schemas.kit import (
    KitCreate,
    KitUpdate,
    KitResponse,
    KitItemResponse,
    KitWeightVerifyRequest,
    KitWeightVerifyResponse,
    KitIssueRequest,
    KitIssueResponse,
)
from backend.app.schemas.inventory import StockOutwardRequest
from backend.app.services.inventory_service import InventoryService
from backend.app.services.audit_service import AuditService


class KitService:
    @staticmethod
    def calculate_theoretical_weight(kit: Kit) -> Tuple[float, bool]:
        """
        Calculates theoretical unit weight of one assembled kit (sum of qty * APW).
        Returns (weight_in_grams, all_items_have_active_calibration).
        """
        total_g = 0.0
        all_calibrated = True

        for item in kit.items:
            prod = item.product
            if prod and prod.active_weight_profile:
                total_g += prod.active_weight_profile.average_piece_weight_g * item.quantity
            else:
                all_calibrated = False

        return round(total_g, 4), all_calibrated

    @staticmethod
    def build_kit_response(kit: Kit) -> KitResponse:
        """Constructs detailed KitResponse schema with calculated weights."""
        theoretical_unit_weight, all_calibrated = KitService.calculate_theoretical_weight(kit)
        items_resp = []
        for item in kit.items:
            prod = item.product
            apw = prod.active_weight_profile.average_piece_weight_g if (prod and prod.active_weight_profile) else None
            item_weight = round(apw * item.quantity, 4) if apw else None
            items_resp.append(
                KitItemResponse(
                    id=item.id,
                    product_id=item.product_id,
                    product_sku=prod.sku if prod else "",
                    product_name=prod.name if prod else "",
                    apw_g=apw,
                    quantity=item.quantity,
                    item_theoretical_weight_g=item_weight,
                )
            )

        return KitResponse(
            id=kit.id,
            sku=kit.sku,
            name=kit.name,
            description=kit.description,
            packaging_tare_g=kit.packaging_tare_g,
            tolerance_percentage=kit.tolerance_percentage,
            is_active=kit.is_active,
            created_at=kit.created_at,
            updated_at=kit.updated_at,
            items=items_resp,
            theoretical_unit_weight_g=theoretical_unit_weight,
            has_calibrated_items=all_calibrated,
        )

    @staticmethod
    def create_kit(db: Session, req: KitCreate, user_id: int) -> Kit:
        """Creates a new Bill of Materials Assembly Kit."""
        existing = db.query(Kit).filter(Kit.sku == req.sku.strip().upper()).first()
        if existing:
            raise ValueError(f"Kit with SKU '{req.sku}' already exists.")

        # Validate products exist
        for item_in in req.items:
            p = db.query(Product).filter(Product.id == item_in.product_id).first()
            if not p:
                raise ValueError(f"Product ID {item_in.product_id} not found.")

        kit = Kit(
            sku=req.sku.strip().upper(),
            name=req.name.strip(),
            description=req.description.strip() if req.description else None,
            packaging_tare_g=req.packaging_tare_g,
            tolerance_percentage=req.tolerance_percentage,
            is_active=req.is_active,
        )
        db.add(kit)
        db.flush()

        for item_in in req.items:
            kit_item = KitItem(
                kit_id=kit.id,
                product_id=item_in.product_id,
                quantity=item_in.quantity,
            )
            db.add(kit_item)

        db.commit()
        db.refresh(kit)

        AuditService.log(
            db,
            action="CREATE_KIT",
            entity_type="KIT",
            entity_id=str(kit.id),
            user_id=user_id,
            new_values={"sku": kit.sku, "name": kit.name, "item_count": len(req.items)},
        )

        return kit

    @staticmethod
    def update_kit(db: Session, kit_id: int, req: KitUpdate, user_id: int) -> Kit:
        """Updates an existing Kit and its BOM items."""
        kit = db.query(Kit).filter(Kit.id == kit_id).first()
        if not kit:
            raise ValueError(f"Kit with ID {kit_id} not found.")

        if req.sku:
            existing = db.query(Kit).filter(Kit.sku == req.sku.strip().upper(), Kit.id != kit_id).first()
            if existing:
                raise ValueError(f"Another kit with SKU '{req.sku}' already exists.")
            kit.sku = req.sku.strip().upper()

        if req.name is not None:
            kit.name = req.name.strip()
        if req.description is not None:
            kit.description = req.description.strip() if req.description else None
        if req.packaging_tare_g is not None:
            kit.packaging_tare_g = req.packaging_tare_g
        if req.tolerance_percentage is not None:
            kit.tolerance_percentage = req.tolerance_percentage
        if req.is_active is not None:
            kit.is_active = req.is_active

        if req.items is not None:
            # Replace items
            db.query(KitItem).filter(KitItem.kit_id == kit.id).delete()
            for item_in in req.items:
                p = db.query(Product).filter(Product.id == item_in.product_id).first()
                if not p:
                    raise ValueError(f"Product ID {item_in.product_id} not found.")
                db.add(KitItem(kit_id=kit.id, product_id=item_in.product_id, quantity=item_in.quantity))

        kit.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(kit)

        AuditService.log(
            db,
            action="UPDATE_KIT",
            entity_type="KIT",
            entity_id=str(kit.id),
            user_id=user_id,
            new_values={"sku": kit.sku, "name": kit.name},
        )
        return kit

    @staticmethod
    def get_kit(db: Session, kit_id: int) -> Kit:
        kit = db.query(Kit).filter(Kit.id == kit_id).first()
        if not kit:
            raise ValueError(f"Kit ID {kit_id} not found.")
        return kit

    @staticmethod
    def list_kits(db: Session, search: Optional[str] = None, is_active: Optional[bool] = None) -> List[Kit]:
        q = db.query(Kit)
        if search and isinstance(search, str):
            term = f"%{search.strip()}%"
            q = q.filter((Kit.sku.ilike(term)) | (Kit.name.ilike(term)))
        if is_active is not None:
            q = q.filter(Kit.is_active == is_active)
        return q.order_by(Kit.name).all()

    @staticmethod
    def verify_kit_weight(db: Session, kit_id: int, req: KitWeightVerifyRequest) -> KitWeightVerifyResponse:
        """
        Verifies a physical kit (or multiple kits) placed on the weighing scale against
        the mathematical theoretical BOM weight and identifies probable missing/extra components.
        """
        kit = KitService.get_kit(db, kit_id)
        tare = req.packaging_tare_g if req.packaging_tare_g is not None else kit.packaging_tare_g
        net_weight = max(0.0, round(req.measured_gross_g - tare, 4))

        unit_theoretical_weight, all_calibrated = KitService.calculate_theoretical_weight(kit)
        if not all_calibrated or unit_theoretical_weight <= 0:
            raise ValueError(f"Kit '{kit.name}' has uncalibrated components. Calibration required before weighing.")

        expected_total_net = round(unit_theoretical_weight * req.kits_count, 4)
        delta_g = round(net_weight - expected_total_net, 4)
        abs_delta = abs(delta_g)

        error_percentage = round((abs_delta / expected_total_net * 100), 2) if expected_total_net > 0 else 0.0
        is_verified = error_percentage <= kit.tolerance_percentage

        # Diagnostic identification
        suspected_part = None
        if is_verified:
            status = "PASSED"
            diagnostic = f"Weight verified within ±{kit.tolerance_percentage}% tolerance."
        elif delta_g < 0:
            status = "UNDERWEIGHT"
            # Look for which component APW is closest to the missing weight
            best_match = None
            min_diff = float("inf")
            for item in kit.items:
                if item.product and item.product.active_weight_profile:
                    apw = item.product.active_weight_profile.average_piece_weight_g
                    for count in [1, 2, 3]:
                        diff = abs(abs_delta - (apw * count))
                        if diff < min_diff:
                            min_diff = diff
                            best_match = (item.product.name, count, apw * count)

            if best_match and min_diff < 1.0:  # within 1 gram closeness
                p_name, p_cnt, p_wt = best_match
                suspected_part = f"Missing ~{p_cnt}x {p_name} (~{p_wt:.2f}g)"
                diagnostic = f"Assembly is underweight by {abs_delta:.2f}g ({error_percentage:.1f}% deviation). Likely {suspected_part}."
            else:
                diagnostic = f"Assembly is underweight by {abs_delta:.2f}g ({error_percentage:.1f}% deviation). Possible missing parts or under-tare."
        else:
            status = "OVERWEIGHT"
            best_match = None
            min_diff = float("inf")
            for item in kit.items:
                if item.product and item.product.active_weight_profile:
                    apw = item.product.active_weight_profile.average_piece_weight_g
                    for count in [1, 2, 3]:
                        diff = abs(abs_delta - (apw * count))
                        if diff < min_diff:
                            min_diff = diff
                            best_match = (item.product.name, count, apw * count)

            if best_match and min_diff < 1.0:
                p_name, p_cnt, p_wt = best_match
                suspected_part = f"Extra ~{p_cnt}x {p_name} (~{p_wt:.2f}g)"
                diagnostic = f"Assembly is overweight by {delta_g:.2f}g ({error_percentage:.1f}% deviation). Likely {suspected_part}."
            else:
                diagnostic = f"Assembly is overweight by {delta_g:.2f}g ({error_percentage:.1f}% deviation). Possible packaging discrepancy or duplicate components."

        return KitWeightVerifyResponse(
            kit_id=kit.id,
            kit_sku=kit.sku,
            kit_name=kit.name,
            kits_count=req.kits_count,
            packaging_tare_g=round(tare, 3),
            measured_gross_g=round(req.measured_gross_g, 3),
            measured_net_g=net_weight,
            theoretical_unit_weight_g=unit_theoretical_weight,
            expected_total_net_g=expected_total_net,
            weight_delta_g=delta_g,
            error_percentage=error_percentage,
            tolerance_percentage=kit.tolerance_percentage,
            is_verified=is_verified,
            status=status,
            diagnostic_message=diagnostic,
            suspected_part=suspected_part,
        )

    @staticmethod
    def issue_kit(db: Session, kit_id: int, req: KitIssueRequest, user_id: int) -> KitIssueResponse:
        """
        Atomically deducts constituent kit parts from inventory balances across bins.
        Enforces idempotency and prevents partial dispatches on stock shortfall.
        """
        kit = KitService.get_kit(db, kit_id)
        if not kit.is_active:
            raise ValueError(f"Kit '{kit.name}' is inactive and cannot be issued.")

        # Build location mapping lookup
        loc_map = {}
        if req.location_mappings:
            for mapping in req.location_mappings:
                loc_map[mapping.product_id] = mapping.storage_location_id

        # Phase 1: Pre-validation of inventory sufficiency for ALL components
        allocation_plan = []
        for item in kit.items:
            needed_qty = item.quantity * req.kits_count
            loc_id = loc_map.get(item.product_id) or req.storage_location_id

            if not loc_id:
                # Find storage location that has the highest balance of this product
                bal = (
                    db.query(InventoryBalance)
                    .filter(
                        InventoryBalance.product_id == item.product_id,
                        InventoryBalance.quantity_on_hand >= needed_qty,
                    )
                    .order_by(InventoryBalance.quantity_on_hand.desc())
                    .first()
                )
                if not bal:
                    # Check total across all bins
                    total_avail = (
                        db.query(func.sum(InventoryBalance.quantity_on_hand))
                        .filter(InventoryBalance.product_id == item.product_id)
                        .scalar()
                        or 0
                    )
                    raise ValueError(
                        f"Insufficient stock for kit component '{item.product.name}'. "
                        f"Required: {needed_qty}, Total Available Across Bins: {total_avail}."
                    )
                loc_id = bal.storage_location_id
            else:
                # Specific location specified - check balance
                bal = (
                    db.query(InventoryBalance)
                    .filter(
                        InventoryBalance.product_id == item.product_id,
                        InventoryBalance.storage_location_id == loc_id,
                    )
                    .first()
                )
                avail = bal.quantity_on_hand if bal else 0
                if avail < needed_qty:
                    raise ValueError(
                        f"Insufficient stock for kit component '{item.product.name}' in selected location. "
                        f"Required: {needed_qty}, Available: {avail}."
                    )

            allocation_plan.append((item.product_id, loc_id, needed_qty))

        # Phase 2: Execute atomic outward stock deductions
        txns_created = []
        notes = req.notes or f"Assembly Kit Dispatch: {kit.sku} x{req.kits_count} kits"

        for idx, (prod_id, loc_id, qty) in enumerate(allocation_plan):
            item_idempotency = f"{req.idempotency_key.strip()}-P{prod_id}-{idx}"
            outward_req = StockOutwardRequest(
                product_id=prod_id,
                storage_location_id=loc_id,
                quantity=qty,
                notes=notes,
                idempotency_key=item_idempotency,
            )
            txn = InventoryService.issue_stock(db, outward_req, user_id=user_id)
            txns_created.append(txn.id)

        AuditService.log(
            db,
            action="DISPATCH_KIT",
            entity_type="KIT",
            entity_id=str(kit.id),
            user_id=user_id,
            new_values={
                "kit_sku": kit.sku,
                "kits_count": req.kits_count,
                "transactions_created": len(txns_created),
            },
        )

        return KitIssueResponse(
            success=True,
            kit_id=kit.id,
            kits_count=req.kits_count,
            transactions_created=len(txns_created),
            message=f"Successfully issued {req.kits_count}x '{kit.name}'. Deducted {len(txns_created)} components from inventory.",
            transaction_ids=txns_created,
        )
