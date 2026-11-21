"""
Unit Tests for Purchase Orders & Goods Receiving
"""
from datetime import datetime, timezone
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from backend.app.db.base import Base
from backend.app.models.product import Product
from backend.app.models.warehouse import Warehouse
from backend.app.models.storage_location import StorageLocation
from backend.app.models.user import User
from backend.app.schemas.purchase_order import (
    PurchaseOrderCreate,
    PurchaseOrderItemCreate,
    PurchaseOrderReceiveItemRequest,
)
from backend.app.services.purchase_order_service import PurchaseOrderService
from backend.app.services.inventory_service import InventoryService


@pytest.fixture
def db_session():
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()
    yield db
    db.close()


@pytest.fixture
def test_setup_po(db_session: Session):
    user = User(
        email="test_buyer@example.com",
        name="Procurement Officer",
        password_hash="hash",
        role="ADMINISTRATOR",
    )
    db_session.add(user)

    wh = Warehouse(name="Receiving Warehouse")
    db_session.add(wh)
    db_session.flush()

    bin_loc = StorageLocation(
        warehouse_id=wh.id,
        location_code="PO-DOCK-01",
        location_type="BIN",
    )
    db_session.add(bin_loc)
    db_session.flush()

    p1 = Product(sku="PO-BOLT-M6", name="M6 Flange Bolt", unit="Pieces")
    p2 = Product(sku="PO-NUT-M6", name="M6 Flange Nut", unit="Pieces")
    db_session.add_all([p1, p2])
    db_session.commit()

    return {"user": user, "location": bin_loc, "p1": p1, "p2": p2}


def test_create_and_receive_purchase_order(db_session: Session, test_setup_po):
    data = test_setup_po

    # 1. Create PO
    po_in = PurchaseOrderCreate(
        po_number="PO-2026-9001",
        vendor_name="Acme Fastener Corp",
        notes="Urgent shipment for line 2",
        items=[
            PurchaseOrderItemCreate(product_id=data["p1"].id, expected_quantity=1000, unit_price=0.25),
            PurchaseOrderItemCreate(product_id=data["p2"].id, expected_quantity=2000, unit_price=0.10),
        ],
    )
    po = PurchaseOrderService.create_purchase_order(db_session, po_in, user_id=data["user"].id)
    assert po.id is not None
    assert po.status == "OPEN"

    resp = PurchaseOrderService.build_po_response(po)
    assert resp.total_expected_units == 3000
    assert resp.total_received_units == 0
    assert resp.completion_percentage == 0.0

    # 2. Receive first partial batch (400 bolts)
    bolt_item = po.items[0]
    rec_resp1 = PurchaseOrderService.receive_po_item(
        db_session,
        po.id,
        bolt_item.id,
        PurchaseOrderReceiveItemRequest(
            storage_location_id=data["location"].id,
            received_quantity=400,
            gross_weight_g=1200.0,
            tare_weight_g=50.0,
            net_weight_g=1150.0,
            idempotency_key="po-rec-bolt-part1",
        ),
        user_id=data["user"].id,
    )
    assert rec_resp1.success is True
    assert rec_resp1.total_received == 400
    assert rec_resp1.remaining_quantity == 600
    assert rec_resp1.po_status == "PARTIALLY_RECEIVED"

    # Check inventory balance
    bal = InventoryService.get_or_create_balance(db_session, data["p1"].id, data["location"].id)
    assert bal.quantity_on_hand == 400

    # 3. Receive remaining bolts (600) and all nuts (2000)
    nut_item = po.items[1]
    PurchaseOrderService.receive_po_item(
        db_session,
        po.id,
        bolt_item.id,
        PurchaseOrderReceiveItemRequest(
            storage_location_id=data["location"].id,
            received_quantity=600,
            idempotency_key="po-rec-bolt-part2",
        ),
        user_id=data["user"].id,
    )
    rec_nuts = PurchaseOrderService.receive_po_item(
        db_session,
        po.id,
        nut_item.id,
        PurchaseOrderReceiveItemRequest(
            storage_location_id=data["location"].id,
            received_quantity=2000,
            idempotency_key="po-rec-nuts-full",
        ),
        user_id=data["user"].id,
    )
    assert rec_nuts.po_status == "COMPLETED"

    # Re-fetch PO
    po_fresh = PurchaseOrderService.get_purchase_order(db_session, po.id)
    resp_fresh = PurchaseOrderService.build_po_response(po_fresh)
    assert resp_fresh.status == "COMPLETED"
    assert resp_fresh.total_received_units == 3000
    assert resp_fresh.completion_percentage == 100.0
