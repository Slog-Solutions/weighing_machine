"""
Inventory Management Service
Handles Stock Inward, Outward, Adjustments, and Transfers.
Enforces atomic balance updates and permanent ledger entries.
Prevents negative stock and prevents duplicate transactions via idempotency keys.
"""
from datetime import datetime, timezone
from typing import List, Optional, Tuple
import uuid
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.models.product import Product
from backend.app.models.storage_location import StorageLocation
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.models.inventory_transaction import InventoryTransaction
from backend.app.schemas.inventory import (
    StockInwardRequest,
    StockOutwardRequest,
    StockAdjustmentRequest,
    StockTransferRequest,
)
from backend.app.services.audit_service import AuditService


class InventoryService:
    @staticmethod
    def get_or_create_balance(db: Session, product_id: int, storage_location_id: int) -> InventoryBalance:
        """Find or initialize an inventory balance row for a product and location."""
        balance = (
            db.query(InventoryBalance)
            .filter(
                InventoryBalance.product_id == product_id,
                InventoryBalance.storage_location_id == storage_location_id,
            )
            .with_for_update()
            .first()
        )
        if not balance:
            balance = InventoryBalance(
                product_id=product_id,
                storage_location_id=storage_location_id,
                quantity_on_hand=0,
            )
            db.add(balance)
            db.flush()
        return balance

    @staticmethod
    def check_idempotency(db: Session, idempotency_key: str) -> Optional[InventoryTransaction]:
        """Check if a transaction with the same idempotency key already exists."""
        return (
            db.query(InventoryTransaction)
            .filter(InventoryTransaction.idempotency_key == idempotency_key.strip())
            .first()
        )

    @staticmethod
    def receive_stock(
        db: Session,
        req: StockInwardRequest,
        user_id: int,
        session_id: Optional[int] = None,
    ) -> InventoryTransaction:
        """
        Stock Inward operation: increases inventory balance and writes ledger record.
        """
        # 1. Idempotency check
        existing = InventoryService.check_idempotency(db, req.idempotency_key)
        if existing:
            return existing

        # 2. Validate product and location
        prod = db.query(Product).filter(Product.id == req.product_id).first()
        if not prod:
            raise ValueError(f"Product {req.product_id} not found.")

        loc = db.query(StorageLocation).filter(StorageLocation.id == req.storage_location_id).first()
        if not loc:
            raise ValueError(f"Storage location {req.storage_location_id} not found.")

        if req.quantity <= 0:
            raise ValueError("Inward quantity must be strictly greater than 0.")

        # 3. Update balance atomically
        balance = InventoryService.get_or_create_balance(db, req.product_id, req.storage_location_id)
        balance.quantity_on_hand += req.quantity
        balance.updated_at = datetime.now(timezone.utc)

        # 4. Record ledger transaction
        txn_number = f"TXN-IN-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        apw = prod.active_weight_profile.average_piece_weight_g if prod.active_weight_profile else None
        ref_profile_id = prod.active_weight_profile.id if prod.active_weight_profile else None

        txn = InventoryTransaction(
            transaction_number=txn_number,
            product_id=req.product_id,
            storage_location_id=req.storage_location_id,
            weighing_session_id=session_id,
            transaction_type="INWARD",
            quantity_delta=req.quantity,
            gross_weight_g=req.gross_weight_g,
            tare_weight_g=req.tare_weight_g,
            net_weight_g=req.net_weight_g,
            average_piece_weight_g=apw,
            reference_profile_id=ref_profile_id,
            supplier_reference=req.supplier_reference,
            notes=req.notes,
            idempotency_key=req.idempotency_key.strip(),
            created_by=user_id,
        )
        db.add(txn)
        db.commit()
        db.refresh(txn)
        return txn

    @staticmethod
    def issue_stock(
        db: Session,
        req: StockOutwardRequest,
        user_id: int,
        session_id: Optional[int] = None,
        allow_negative: bool = False,
    ) -> InventoryTransaction:
        """
        Stock Outward operation: decreases inventory balance and writes ledger record.
        Prevents negative stock unless explicitly allowed.
        """
        existing = InventoryService.check_idempotency(db, req.idempotency_key)
        if existing:
            return existing

        prod = db.query(Product).filter(Product.id == req.product_id).first()
        if not prod:
            raise ValueError(f"Product {req.product_id} not found.")

        loc = db.query(StorageLocation).filter(StorageLocation.id == req.storage_location_id).first()
        if not loc:
            raise ValueError(f"Storage location {req.storage_location_id} not found.")

        if req.quantity <= 0:
            raise ValueError("Outward quantity must be strictly greater than 0.")

        existing_balance = (
            db.query(InventoryBalance)
            .filter(
                InventoryBalance.product_id == req.product_id,
                InventoryBalance.storage_location_id == req.storage_location_id,
            )
            .with_for_update()
            .first()
        )
        available_qty = existing_balance.quantity_on_hand if existing_balance else 0

        # Check sufficient stock before inserting a balance record
        if not allow_negative and available_qty < req.quantity:
            raise ValueError(
                f"Insufficient stock for '{prod.name}' at location '{loc.location_code}'. "
                f"Available: {available_qty}, Requested: {req.quantity}."
            )

        balance = existing_balance or InventoryService.get_or_create_balance(
            db, req.product_id, req.storage_location_id
        )

        balance.quantity_on_hand -= req.quantity
        balance.updated_at = datetime.now(timezone.utc)

        txn_number = f"TXN-OUT-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        apw = prod.active_weight_profile.average_piece_weight_g if prod.active_weight_profile else None
        ref_profile_id = prod.active_weight_profile.id if prod.active_weight_profile else None

        txn = InventoryTransaction(
            transaction_number=txn_number,
            product_id=req.product_id,
            storage_location_id=req.storage_location_id,
            weighing_session_id=session_id,
            transaction_type="OUTWARD",
            quantity_delta=-req.quantity,
            gross_weight_g=req.gross_weight_g,
            tare_weight_g=req.tare_weight_g,
            net_weight_g=req.net_weight_g,
            average_piece_weight_g=apw,
            reference_profile_id=ref_profile_id,
            notes=req.notes,
            idempotency_key=req.idempotency_key.strip(),
            created_by=user_id,
        )
        db.add(txn)
        db.commit()
        db.refresh(txn)
        return txn

    @staticmethod
    def adjust_stock(
        db: Session,
        req: StockAdjustmentRequest,
        user_id: int,
        session_id: Optional[int] = None,
    ) -> InventoryTransaction:
        """
        Stock Adjustment: reconciles physical stock with system balance.
        Requires reason for audit logs.
        """
        existing = InventoryService.check_idempotency(db, req.idempotency_key)
        if existing:
            return existing

        prod = db.query(Product).filter(Product.id == req.product_id).first()
        if not prod:
            raise ValueError(f"Product {req.product_id} not found.")

        loc = db.query(StorageLocation).filter(StorageLocation.id == req.storage_location_id).first()
        if not loc:
            raise ValueError(f"Storage location {req.storage_location_id} not found.")

        if req.physical_quantity < 0:
            raise ValueError("Physical quantity cannot be negative.")

        if not req.reason or len(req.reason.strip()) < 3:
            raise ValueError("A clear adjustment reason is mandatory for stock reconciliation.")

        balance = InventoryService.get_or_create_balance(db, req.product_id, req.storage_location_id)
        old_qty = balance.quantity_on_hand
        delta = req.physical_quantity - old_qty

        balance.quantity_on_hand = req.physical_quantity
        balance.updated_at = datetime.now(timezone.utc)

        txn_number = f"TXN-ADJ-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"

        txn = InventoryTransaction(
            transaction_number=txn_number,
            product_id=req.product_id,
            storage_location_id=req.storage_location_id,
            weighing_session_id=session_id,
            transaction_type="ADJUSTMENT",
            quantity_delta=delta,
            notes=f"Adjustment: {req.reason.strip()}",
            idempotency_key=req.idempotency_key.strip(),
            created_by=user_id,
        )
        db.add(txn)
        db.commit()
        db.refresh(txn)

        # Log audit trail
        AuditService.log(
            db=db,
            action="STOCK_ADJUSTMENT",
            entity_type="INVENTORY",
            entity_id=str(txn.id),
            user_id=user_id,
            old_values={"product_id": req.product_id, "location_id": req.storage_location_id, "quantity": old_qty},
            new_values={"quantity": req.physical_quantity, "delta": delta, "reason": req.reason.strip()},
        )
        return txn

    @staticmethod
    def verify_stock(
        db: Session,
        product_id: int,
        storage_location_id: int,
        measured_quantity: int,
        gross_weight_g: float,
        tare_weight_g: float,
        net_weight_g: float,
        notes: Optional[str],
        idempotency_key: str,
        user_id: int,
        session_id: Optional[int] = None,
    ) -> InventoryTransaction:
        """
        Stock Verification (Cycle Count):
        Compares measured quantity with recorded balance, reconciles balance, and writes
        permanent VERIFICATION ledger entry and audit log.
        """
        existing = InventoryService.check_idempotency(db, idempotency_key)
        if existing:
            return existing

        prod = db.query(Product).filter(Product.id == product_id).first()
        if not prod:
            raise ValueError(f"Product {product_id} not found.")

        loc = db.query(StorageLocation).filter(StorageLocation.id == storage_location_id).first()
        if not loc:
            raise ValueError(f"Storage location {storage_location_id} not found.")

        balance = InventoryService.get_or_create_balance(db, product_id, storage_location_id)
        old_qty = balance.quantity_on_hand
        delta = measured_quantity - old_qty

        balance.quantity_on_hand = measured_quantity
        balance.updated_at = datetime.now(timezone.utc)

        txn_number = f"TXN-VER-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        apw = prod.active_weight_profile.average_piece_weight_g if prod.active_weight_profile else None
        ref_profile_id = prod.active_weight_profile.id if prod.active_weight_profile else None

        txn = InventoryTransaction(
            transaction_number=txn_number,
            product_id=product_id,
            storage_location_id=storage_location_id,
            weighing_session_id=session_id,
            transaction_type="VERIFICATION",
            quantity_delta=delta,
            gross_weight_g=gross_weight_g,
            tare_weight_g=tare_weight_g,
            net_weight_g=net_weight_g,
            average_piece_weight_g=apw,
            reference_profile_id=ref_profile_id,
            notes=notes or f"Cycle count verification (Discrepancy: {delta:+d})",
            idempotency_key=idempotency_key.strip(),
            created_by=user_id,
        )
        db.add(txn)
        db.commit()
        db.refresh(txn)

        # Audit log verification
        AuditService.log(
            db=db,
            action="CYCLE_COUNT_VERIFICATION",
            entity_type="INVENTORY",
            entity_id=str(txn.id),
            user_id=user_id,
            old_values={"product_id": product_id, "location_id": storage_location_id, "book_quantity": old_qty},
            new_values={"measured_quantity": measured_quantity, "discrepancy": delta, "notes": notes},
        )
        return txn

    @staticmethod
    def transfer_stock(
        db: Session,
        req: StockTransferRequest,
        user_id: int,
    ) -> Tuple[InventoryTransaction, InventoryTransaction]:
        """
        Transfers stock between two storage locations with full validation,
        idempotency protection, human-readable location codes, and audit logging.
        """
        idem_base = req.idempotency_key.strip()
        existing_out = InventoryService.check_idempotency(db, f"{idem_base}-OUT")
        existing_in = InventoryService.check_idempotency(db, f"{idem_base}-IN")
        if existing_out and existing_in:
            return existing_out, existing_in

        if req.from_location_id == req.to_location_id:
            raise ValueError("Source and destination storage locations cannot be identical.")

        if req.quantity <= 0:
            raise ValueError("Transfer quantity must be strictly greater than 0.")

        prod = db.query(Product).filter(Product.id == req.product_id).first()
        if not prod:
            raise ValueError(f"Product {req.product_id} not found.")

        from_loc = db.query(StorageLocation).filter(StorageLocation.id == req.from_location_id).first()
        if not from_loc:
            raise ValueError(f"Source storage location {req.from_location_id} not found.")

        to_loc = db.query(StorageLocation).filter(StorageLocation.id == req.to_location_id).first()
        if not to_loc:
            raise ValueError(f"Destination storage location {req.to_location_id} not found.")

        # Check source balance without creating an empty row if nothing exists
        from_balance = (
            db.query(InventoryBalance)
            .filter(
                InventoryBalance.product_id == req.product_id,
                InventoryBalance.storage_location_id == req.from_location_id,
            )
            .with_for_update()
            .first()
        )
        available = from_balance.quantity_on_hand if from_balance else 0
        if available < req.quantity:
            raise ValueError(
                f"Insufficient stock at '{from_loc.location_code}'. Available: {available}, Requested: {req.quantity}"
            )

        to_balance = InventoryService.get_or_create_balance(db, req.product_id, req.to_location_id)

        from_balance.quantity_on_hand -= req.quantity
        from_balance.updated_at = datetime.now(timezone.utc)

        to_balance.quantity_on_hand += req.quantity
        to_balance.updated_at = datetime.now(timezone.utc)

        timestamp_str = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        suffix = uuid.uuid4().hex[:6].upper()
        user_notes = f" ({req.notes.strip()})" if req.notes and req.notes.strip() else ""

        txn_out = InventoryTransaction(
            transaction_number=f"TXN-XFER-OUT-{timestamp_str}-{suffix}",
            product_id=req.product_id,
            storage_location_id=req.from_location_id,
            transaction_type="TRANSFER_OUT",
            quantity_delta=-req.quantity,
            notes=f"Transferred {req.quantity} pcs to {to_loc.location_code}{user_notes}",
            idempotency_key=f"{idem_base}-OUT",
            created_by=user_id,
        )

        txn_in = InventoryTransaction(
            transaction_number=f"TXN-XFER-IN-{timestamp_str}-{suffix}",
            product_id=req.product_id,
            storage_location_id=req.to_location_id,
            transaction_type="TRANSFER_IN",
            quantity_delta=req.quantity,
            notes=f"Received {req.quantity} pcs from {from_loc.location_code}{user_notes}",
            idempotency_key=f"{idem_base}-IN",
            created_by=user_id,
        )

        db.add(txn_out)
        db.add(txn_in)
        db.commit()
        db.refresh(txn_out)
        db.refresh(txn_in)

        AuditService.log(
            db=db,
            action="STOCK_TRANSFER",
            entity_type="INVENTORY",
            entity_id=str(txn_out.id),
            user_id=user_id,
            old_values={"product_id": req.product_id, "from_location": from_loc.location_code, "from_qty_before": available},
            new_values={"to_location": to_loc.location_code, "quantity": req.quantity, "from_qty_after": from_balance.quantity_on_hand},
        )
        return txn_out, txn_in

    @staticmethod
    def get_product_totals(db: Session) -> dict[int, int]:
        """Return total on-hand stock per product across all storage bins."""
        rows = (
            db.query(
                InventoryBalance.product_id,
                func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0),
            )
            .group_by(InventoryBalance.product_id)
            .all()
        )
        return {int(pid): int(total) for pid, total in rows}

    @staticmethod
    def get_balances(
        db: Session,
        product_id: Optional[int] = None,
        warehouse_id: Optional[int] = None,
        storage_location_id: Optional[int] = None,
    ) -> List[InventoryBalance]:
        query = db.query(InventoryBalance)
        if product_id is not None:
            query = query.filter(InventoryBalance.product_id == product_id)
        if storage_location_id is not None:
            query = query.filter(InventoryBalance.storage_location_id == storage_location_id)
        if warehouse_id is not None:
            query = query.join(StorageLocation).filter(StorageLocation.warehouse_id == warehouse_id)

        return query.order_by(
            InventoryBalance.quantity_on_hand.desc(),
            InventoryBalance.updated_at.desc(),
        ).all()

    @staticmethod
    def get_transactions(
        db: Session,
        product_id: Optional[int] = None,
        transaction_type: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> Tuple[List[InventoryTransaction], int]:
        query = db.query(InventoryTransaction)
        if product_id is not None:
            query = query.filter(InventoryTransaction.product_id == product_id)
        if transaction_type is not None:
            query = query.filter(InventoryTransaction.transaction_type == transaction_type.upper())

        total = query.count()
        txns = query.order_by(InventoryTransaction.created_at.desc()).offset(skip).limit(limit).all()
        return txns, total
