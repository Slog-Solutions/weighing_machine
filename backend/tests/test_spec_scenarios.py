"""
Master Specification Section 17: End-to-End Automated Verification Suite
========================================================================
Implements the 4 core real-world scenarios outlined in the master implementation
specification:
  - Scenario 1: Complete Inward Counting Workflow (250 pcs)
  - Scenario 2: Complete Outward Dispensing with Container Tare (50 pcs)
  - Scenario 3: Scale Disconnect & Stale Weight Protection
  - Scenario 4: Idempotency Key Replay Protection
"""
import pytest
from datetime import datetime, timezone, timedelta
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.db.base import Base
from backend.app.hardware.base import NormalizedReading, ScaleStatus
from backend.app.hardware.manager import scale_manager
from backend.app.hardware.mock_provider import MockScaleProvider
from backend.app.models.user import User
from backend.app.models.warehouse import Warehouse
from backend.app.models.storage_location import StorageLocation
from backend.app.models.product import Product
from backend.app.models.weight_profile import ProductWeightProfile
from backend.app.models.inventory_transaction import InventoryTransaction
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.schemas.weighing import (
    SessionCreateRequest,
    SessionConfirmRequest,
)
from backend.app.services.weighing_service import WeighingService
from backend.app.services.inventory_service import InventoryService


@pytest.fixture
def spec_env():
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()

    # Setup User (Operator)
    op = User(
        name="Verification Operator",
        email="operator@smartscale.com",
        password_hash="hashed_pw",
        role="OPERATOR",
        is_active=True,
    )
    db.add(op)
    db.flush()

    # Setup Warehouse & Bin
    wh = Warehouse(name="Primary Depot")
    db.add(wh)
    db.flush()
    bin_loc = StorageLocation(warehouse_id=wh.id, location_code="A1-R1-S1-B01")
    db.add(bin_loc)
    db.flush()

    # Setup Product: M3 Bolt with APW = 1.0000g (calibrated from 100 pcs sample)
    product = Product(
        sku="BLT-M3-010",
        name="M3x10 Bolt",
        unit="Pieces",
        minimum_stock=100,
        is_active=True,
    )
    db.add(product)
    db.flush()

    profile = ProductWeightProfile(
        product_id=product.id,
        profile_name="Batch Calibration 2026",
        average_piece_weight_g=1.0000,
        reference_quantity=100,
        reference_net_weight_g=100.0,
        is_active=True,
    )
    db.add(profile)
    db.commit()

    # Configure Mock Scale on device 1
    mock = scale_manager.switch_to_mock(1)

    yield db, op, product, bin_loc, mock
    db.close()


def test_scenario_1_full_inward_workflow(spec_env):
    """
    Scenario 1:
      1. Operator starts Inward session.
      2. Scale streams 250.0g stable net weight.
      3. System calculates exactly 250 pieces.
      4. Session is confirmed with unique idempotency key.
      5. Ledger commits +250 pieces; balance becomes 250.
    """
    db, op, product, bin_loc, mock = spec_env

    # 1. Create Inward session
    create_req = SessionCreateRequest(
        product_id=product.id,
        storage_location_id=bin_loc.id,
        transaction_type="INWARD",
        device_id=1,
    )
    session = WeighingService.create_session(db, create_req, operator_id=op.id)
    assert session.status == "WAITING_FOR_WEIGHT"

    # 2. Scale reports stable 250.0g
    mock.set_weight(250.0, stable=True)

    # 3. Preview verification
    preview = WeighingService.generate_preview(db, session.id)
    assert preview.net_weight_g == 250.0
    assert preview.estimated_quantity == 250
    assert preview.stable is True
    assert preview.is_confirmable is True
    assert preview.projected_location_stock == 250

    # 4. Confirm session
    confirm_req = SessionConfirmRequest(
        idempotency_key="SPEC-SCENARIO-1-KEY",
        supplier_reference="PO-INWARD-8801",
        notes="Receiving 250 M3 bolts from supplier",
    )
    txn = WeighingService.confirm_session(db, session.id, confirm_req, user_id=op.id)
    assert txn.quantity_delta == 250
    assert txn.transaction_type == "INWARD"

    # 5. Check balance
    balance = (
        db.query(InventoryBalance)
        .filter(
            InventoryBalance.product_id == product.id,
            InventoryBalance.storage_location_id == bin_loc.id,
        )
        .first()
    )
    assert balance is not None
    assert balance.quantity_on_hand == 250


def test_scenario_2_outward_workflow_with_tare(spec_env):
    """
    Scenario 2:
      1. Pre-condition: 250 pieces already in stock.
      2. Operator starts Outward session.
      3. Operator places container on scale (tare = 50.0g) and captures tare.
      4. Operator places components into container (gross = 100.0g -> net = 50.0g).
      5. Calculated quantity = 50 pieces.
      6. Confirm session -> Stock decreases from 250 to 200 pieces.
      7. Ledger records -50 pieces with container tare 50.0g.
    """
    db, op, product, bin_loc, mock = spec_env

    # Setup initial balance = 250
    init_balance = InventoryBalance(
        product_id=product.id,
        storage_location_id=bin_loc.id,
        quantity_on_hand=250,
    )
    db.add(init_balance)
    db.commit()

    # 1. Start Outward session
    create_req = SessionCreateRequest(
        product_id=product.id,
        storage_location_id=bin_loc.id,
        transaction_type="OUTWARD",
        device_id=1,
    )
    session = WeighingService.create_session(db, create_req, operator_id=op.id)

    # 2. Capture tare (empty bin = 50.0g)
    mock.set_weight(50.0, stable=True)
    session = WeighingService.capture_tare(db, session.id, tare_g=50.0)
    assert session.tare_weight_g == 50.0

    # 3. Add 50 bolts: gross weight becomes 100.0g -> net = 50.0g
    mock.set_weight(100.0, stable=True)

    # 4. Preview verification
    preview = WeighingService.generate_preview(db, session.id)
    assert preview.gross_weight_g == 100.0
    assert preview.tare_weight_g == 50.0
    assert preview.net_weight_g == 50.0
    assert preview.estimated_quantity == 50
    assert preview.current_location_stock == 250
    assert preview.projected_location_stock == 200

    # 5. Confirm Outward
    confirm_req = SessionConfirmRequest(
        idempotency_key="SPEC-SCENARIO-2-KEY",
        notes="Dispensed 50 pcs to assembly line B",
    )
    txn = WeighingService.confirm_session(db, session.id, confirm_req, user_id=op.id)
    assert txn.quantity_delta == -50
    assert txn.transaction_type == "OUTWARD"

    # 6. Check stock balance is 200
    db.refresh(init_balance)
    assert init_balance.quantity_on_hand == 200

    # 7. Check ledger record
    saved_txn = (
        db.query(InventoryTransaction)
        .filter(InventoryTransaction.id == txn.id)
        .first()
    )
    assert saved_txn.tare_weight_g == 50.0
    assert saved_txn.quantity_delta == -50


def test_scenario_3_scale_disconnect_and_stale_weight_protection(spec_env):
    """
    Scenario 3:
      1. Create weighing session.
      2. Simulate scale disconnect.
      3. Verify session preview indicates scale is not ready / unconfirmable.
      4. Verify confirmation is rejected with clear validation error.
    """
    db, op, product, bin_loc, mock = spec_env

    create_req = SessionCreateRequest(
        product_id=product.id,
        storage_location_id=bin_loc.id,
        transaction_type="INWARD",
        device_id=1,
    )
    session = WeighingService.create_session(db, create_req, operator_id=op.id)

    # Disconnect the scale
    mock.simulate_disconnect()

    assert mock.get_latest_reading().status == ScaleStatus.DISCONNECTED

    preview = WeighingService.generate_preview(db, session.id)
    assert preview.is_confirmable is False

    confirm_req = SessionConfirmRequest(
        idempotency_key="SPEC-SCENARIO-3-KEY",
        notes="Should fail due to disconnected scale",
    )
    with pytest.raises(ValueError, match="Cannot confirm"):
        WeighingService.confirm_session(db, session.id, confirm_req, user_id=op.id)


def test_scenario_4_idempotency_replay_protection(spec_env):
    """
    Scenario 4:
      1. Start and confirm session.
      2. Client / network retries identical confirmation with same idempotency key.
      3. System detects session is already confirmed and rejects duplicate execution.
      4. Inventory balance remains strictly unaltered by the retry.
    """
    db, op, product, bin_loc, mock = spec_env

    create_req = SessionCreateRequest(
        product_id=product.id,
        storage_location_id=bin_loc.id,
        transaction_type="INWARD",
        device_id=1,
    )
    session = WeighingService.create_session(db, create_req, operator_id=op.id)
    mock.set_weight(100.0, stable=True)

    confirm_req = SessionConfirmRequest(
        idempotency_key="REPLAY-SAFE-KEY-7788",
        notes="First attempt",
    )
    txn1 = WeighingService.confirm_session(db, session.id, confirm_req, user_id=op.id)
    assert txn1.quantity_delta == 100

    # Check balance after first confirmation
    balance = (
        db.query(InventoryBalance)
        .filter(
            InventoryBalance.product_id == product.id,
            InventoryBalance.storage_location_id == bin_loc.id,
        )
        .first()
    )
    assert balance.quantity_on_hand == 100

    # Attempt second confirmation (replay)
    with pytest.raises(ValueError, match="already been confirmed"):
        WeighingService.confirm_session(db, session.id, confirm_req, user_id=op.id)

    # Verify balance did NOT increment to 200
    db.refresh(balance)
    assert balance.quantity_on_hand == 100

    # Verify only 1 transaction exists in ledger
    txns = (
        db.query(InventoryTransaction)
        .filter(InventoryTransaction.product_id == product.id)
        .all()
    )
    assert len(txns) == 1


def test_scenario_5_cycle_count_verification_workflow(spec_env):
    """
    Scenario 5: Section 8 C Stock Verification (Cycle Count):
      1. Pre-condition: Recorded stock is 200 pieces.
      2. Operator starts VERIFICATION session.
      3. Scale reads 210.0g stable -> measured count = 210 pieces.
      4. System calculates variance Delta = +10 pieces.
      5. Operator confirms verification with explanation note.
      6. Stock balance is updated to 210 pieces.
      7. Ledger commits VERIFICATION transaction with quantity_delta = +10.
    """
    db, op, product, bin_loc, mock = spec_env

    # Setup initial balance = 200
    init_balance = InventoryBalance(
        product_id=product.id,
        storage_location_id=bin_loc.id,
        quantity_on_hand=200,
    )
    db.add(init_balance)
    db.commit()

    # 1. Start VERIFICATION session
    create_req = SessionCreateRequest(
        product_id=product.id,
        storage_location_id=bin_loc.id,
        transaction_type="VERIFICATION",
        device_id=1,
    )
    session = WeighingService.create_session(db, create_req, operator_id=op.id)
    assert session.transaction_type == "VERIFICATION"

    # 2. Place components: 210.0g stable -> 210 pieces
    mock.set_weight(210.0, stable=True)

    preview = WeighingService.generate_preview(db, session.id)
    assert preview.estimated_quantity == 210
    assert preview.current_location_stock == 200
    assert preview.projected_location_stock == 210
    assert preview.is_confirmable is True

    # 3. Confirm verification
    confirm_req = SessionConfirmRequest(
        idempotency_key="SPEC-SCENARIO-5-KEY",
        notes="Q4 Annual Cycle Count - found 10 extra screws in tote",
    )
    txn = WeighingService.confirm_session(db, session.id, confirm_req, user_id=op.id)
    assert txn.transaction_type == "VERIFICATION"
    assert txn.quantity_delta == 10  # 210 - 200

    # 4. Verify balance is now 210
    db.refresh(init_balance)
    assert init_balance.quantity_on_hand == 210

