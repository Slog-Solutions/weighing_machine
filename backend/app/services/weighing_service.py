"""
Weighing Session Service
Manages real-time weighing sessions, tare capture, live count previews,
and idempotent confirmation into inventory balances.
"""
from datetime import datetime, timezone
from typing import Optional
import uuid
from sqlalchemy.orm import Session

from backend.app.hardware.manager import scale_manager
from backend.app.models.product import Product
from backend.app.models.storage_location import StorageLocation
from backend.app.models.weighing_session import WeighingSession
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.models.inventory_transaction import InventoryTransaction
from backend.app.schemas.weighing import (
    SessionCreateRequest,
    SessionPreviewResponse,
    SessionConfirmRequest,
)
from backend.app.schemas.inventory import StockInwardRequest, StockOutwardRequest
from backend.app.services.counting_service import CountingEngine
from backend.app.services.inventory_service import InventoryService


class WeighingService:
    @staticmethod
    def create_session(db: Session, req: SessionCreateRequest, operator_id: int) -> WeighingSession:
        prod = db.query(Product).filter(Product.id == req.product_id).first()
        if not prod:
            raise ValueError(f"Product {req.product_id} not found.")

        if not prod.is_active:
            raise ValueError(f"Product '{prod.name}' is inactive.")

        if not prod.active_weight_profile:
            raise ValueError(f"Product '{prod.name}' has no active weight profile. Calibrate APW first.")

        loc = db.query(StorageLocation).filter(StorageLocation.id == req.storage_location_id).first()
        if not loc:
            raise ValueError(f"Storage location {req.storage_location_id} not found.")

        session_num = f"SESS-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:4].upper()}"

        session = WeighingSession(
            session_number=session_num,
            product_id=req.product_id,
            weight_profile_id=prod.active_weight_profile.id,
            device_id=req.device_id,
            transaction_type=req.transaction_type.upper(),
            storage_location_id=req.storage_location_id,
            tare_weight_g=0.0,
            gross_weight_g=0.0,
            net_weight_g=0.0,
            estimated_quantity=0,
            stable=False,
            status="WAITING_FOR_WEIGHT",
            operator_id=operator_id,
        )
        db.add(session)
        db.commit()
        db.refresh(session)
        return session

    @staticmethod
    def get_session(db: Session, session_id: int) -> Optional[WeighingSession]:
        return db.query(WeighingSession).filter(WeighingSession.id == session_id).first()

    @staticmethod
    def capture_tare(db: Session, session_id: int, tare_g: Optional[float] = None) -> WeighingSession:
        session = WeighingService.get_session(db, session_id)
        if not session:
            raise ValueError(f"Weighing session {session_id} not found.")

        if session.status in ("CONFIRMED", "CANCELLED", "EXPIRED"):
            raise ValueError(f"Cannot capture tare: session is {session.status}.")

        # If tare_g not passed, read current weight from hardware scale
        if tare_g is None:
            reading = scale_manager.get_latest_reading(session.device_id)
            tare_g = reading.gross_weight_g

        session.tare_weight_g = max(0.0, float(tare_g))
        db.commit()
        db.refresh(session)
        return session

    @staticmethod
    def generate_preview(db: Session, session_id: int) -> SessionPreviewResponse:
        session = WeighingService.get_session(db, session_id)
        if not session:
            raise ValueError(f"Weighing session {session_id} not found.")

        prod = session.product
        apw = prod.active_weight_profile.average_piece_weight_g if prod.active_weight_profile else 0.0
        if apw <= 0:
            raise ValueError("No valid APW found for product.")

        # Query current scale reading
        reading = scale_manager.get_latest_reading(session.device_id)
        gross = reading.gross_weight_g
        tare = session.tare_weight_g
        net = max(0.0, gross - tare)

        # Count calculation
        raw_qty, rounded_qty, quality_warn = CountingEngine.calculate_quantity(
            gross_weight_g=gross,
            tare_weight_g=tare,
            apw_g=apw,
            scale_division_g=1.0,
        )

        # Current stock at location
        current_balance = (
            db.query(InventoryBalance.quantity_on_hand)
            .filter(
                InventoryBalance.product_id == session.product_id,
                InventoryBalance.storage_location_id == session.storage_location_id,
            )
            .scalar()
            or 0
        )

        # Projected stock
        if session.transaction_type == "INWARD":
            projected = current_balance + rounded_qty
        elif session.transaction_type == "OUTWARD":
            projected = current_balance - rounded_qty
        elif session.transaction_type in ("ADJUSTMENT", "VERIFICATION"):
            projected = rounded_qty
        else:
            projected = current_balance

        # Confirmation readiness check:
        # 1. Must be stable
        # 2. Net weight > 0
        # 3. Session must not already be confirmed/cancelled
        # 4. Outward must not produce negative stock
        is_confirmable = (
            reading.stable
            and net > 0
            and session.status not in ("CONFIRMED", "CANCELLED", "EXPIRED")
            and (session.transaction_type != "OUTWARD" or projected >= 0)
        )

        # Update session with latest numbers
        session.gross_weight_g = gross
        session.net_weight_g = net
        session.estimated_quantity = rounded_qty
        session.stable = reading.stable
        if session.status not in ("CONFIRMED", "CANCELLED"):
            session.status = "READY" if is_confirmable else "WAITING_FOR_WEIGHT"
        db.commit()

        loc = session.storage_location
        sku_str = prod.sku
        name_str = prod.name

        return SessionPreviewResponse(
            session_id=session.id,
            session_number=session.session_number,
            product_id=prod.id,
            product_name=name_str,
            sku=sku_str,
            apw_g=apw,
            gross_weight_g=round(gross, 2),
            tare_weight_g=round(tare, 2),
            net_weight_g=round(net, 2),
            raw_estimated_quantity=round(raw_qty, 2),
            estimated_quantity=rounded_qty,
            stable=reading.stable,
            status=session.status,
            transaction_type=session.transaction_type,
            current_location_stock=current_balance,
            projected_location_stock=projected,
            quality_warning=quality_warn,
            is_confirmable=is_confirmable,
        )

    @staticmethod
    def confirm_session(
        db: Session,
        session_id: int,
        req: SessionConfirmRequest,
        user_id: int,
    ) -> InventoryTransaction:
        session = WeighingService.get_session(db, session_id)
        if not session:
            raise ValueError(f"Weighing session {session_id} not found.")

        if session.status == "CONFIRMED":
            raise ValueError("This weighing session has already been confirmed.")

        if session.status in ("CANCELLED", "EXPIRED"):
            raise ValueError(f"Cannot confirm session: session is {session.status}.")

        # Check latest preview values
        preview = WeighingService.generate_preview(db, session_id)
        if not preview.is_confirmable:
            raise ValueError("Cannot confirm: reading is unstable, net weight is zero, or stock is insufficient.")

        # Execute stock movement
        if session.transaction_type == "INWARD":
            inward_req = StockInwardRequest(
                product_id=session.product_id,
                storage_location_id=session.storage_location_id,
                quantity=preview.estimated_quantity,
                gross_weight_g=preview.gross_weight_g,
                tare_weight_g=preview.tare_weight_g,
                net_weight_g=preview.net_weight_g,
                supplier_reference=req.supplier_reference,
                notes=req.notes,
                idempotency_key=req.idempotency_key,
            )
            txn = InventoryService.receive_stock(db, inward_req, user_id=user_id, session_id=session.id)

        elif session.transaction_type == "OUTWARD":
            outward_req = StockOutwardRequest(
                product_id=session.product_id,
                storage_location_id=session.storage_location_id,
                quantity=preview.estimated_quantity,
                gross_weight_g=preview.gross_weight_g,
                tare_weight_g=preview.tare_weight_g,
                net_weight_g=preview.net_weight_g,
                notes=req.notes,
                idempotency_key=req.idempotency_key,
            )
            txn = InventoryService.issue_stock(db, outward_req, user_id=user_id, session_id=session.id)

        elif session.transaction_type in ("VERIFICATION", "ADJUSTMENT"):
            txn = InventoryService.verify_stock(
                db=db,
                product_id=session.product_id,
                storage_location_id=session.storage_location_id,
                measured_quantity=preview.estimated_quantity,
                gross_weight_g=preview.gross_weight_g,
                tare_weight_g=preview.tare_weight_g,
                net_weight_g=preview.net_weight_g,
                notes=req.notes,
                idempotency_key=req.idempotency_key,
                user_id=user_id,
                session_id=session.id,
            )

        else:
            raise ValueError(f"Transaction type '{session.transaction_type}' confirmation not supported via session confirm.")

        session.status = "CONFIRMED"
        session.confirmed_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(session)
        return txn

    @staticmethod
    def cancel_session(db: Session, session_id: int) -> WeighingSession:
        session = WeighingService.get_session(db, session_id)
        if not session:
            raise ValueError(f"Weighing session {session_id} not found.")
        if session.status == "CONFIRMED":
            raise ValueError("Cannot cancel an already confirmed session.")
        session.status = "CANCELLED"
        db.commit()
        db.refresh(session)
        return session
