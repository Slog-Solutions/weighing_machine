"""
Integration Tests for Inventory Service, Calibration, and Product Management
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.db.base import Base
from backend.app.models.user import User
from backend.app.models.warehouse import Warehouse
from backend.app.models.storage_location import StorageLocation
from backend.app.schemas.category import CategoryCreate
from backend.app.schemas.product import ProductCreate
from backend.app.schemas.weight_profile import WeightProfileCreate
from backend.app.schemas.inventory import (
    StockInwardRequest,
    StockOutwardRequest,
    StockAdjustmentRequest,
    StockTransferRequest,
)
from backend.app.services.product_service import ProductService
from backend.app.services.calibration_service import CalibrationService
from backend.app.services.inventory_service import InventoryService


@pytest.fixture
def db_session():
    # Use SQLite in-memory for fast isolated testing
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()

    # Seed test user
    user = User(name="Test Admin", email="admin@test.local", password_hash="hash", role="ADMINISTRATOR")
    db.add(user)

    # Seed test warehouse and bins
    wh = Warehouse(name="Main Facility")
    db.add(wh)
    db.flush()

    loc1 = StorageLocation(warehouse_id=wh.id, location_code="BIN-A1")
    loc2 = StorageLocation(warehouse_id=wh.id, location_code="BIN-B2")
    db.add_all([loc1, loc2])
    db.commit()

    yield db
    db.close()


class TestInventoryOperations:
    def test_product_and_calibration_lifecycle(self, db_session):
        # 1. Create Category
        cat = ProductService.create_category(db_session, CategoryCreate(name="Fasteners", description="Screws & Bolts"))
        assert cat.id is not None

        # 2. Create Product
        prod = ProductService.create_product(
            db_session,
            ProductCreate(
                sku="M3-SCREW-01",
                name="M3 Screw 10mm",
                category_id=cat.id,
                unit="Pieces",
                minimum_stock=100,
            ),
        )
        assert prod.id is not None
        assert prod.sku == "M3-SCREW-01"

        # 3. Create Calibration Profile 1
        prof1 = CalibrationService.create_profile(
            db_session,
            product_id=prod.id,
            profile_in=WeightProfileCreate(
                profile_name="Batch 1 Calibration",
                reference_quantity=100,
                reference_net_weight_g=100.0,
                average_piece_weight_g=1.0,
                is_active=True,
            ),
        )
        assert prof1.average_piece_weight_g == 1.0
        assert prof1.is_active is True

        # 4. Create Calibration Profile 2 (New lot with slight variation) and activate
        prof2 = CalibrationService.create_profile(
            db_session,
            product_id=prod.id,
            profile_in=WeightProfileCreate(
                profile_name="Batch 2 Calibration",
                reference_quantity=100,
                reference_net_weight_g=102.0,
                average_piece_weight_g=1.02,
                is_active=True,
            ),
        )
        assert prof2.average_piece_weight_g == 1.02
        assert prof2.is_active is True

        # Re-fetch prof1 to verify it was automatically deactivated
        db_session.refresh(prof1)
        assert prof1.is_active is False

    def test_stock_inward_and_outward_flow(self, db_session):
        prod = ProductService.create_product(
            db_session,
            ProductCreate(sku="BOLT-M5", name="M5 Bolt", unit="Pieces", minimum_stock=50),
        )
        loc = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-A1").first()

        # Stock Inward: 500 pieces
        in_req = StockInwardRequest(
            product_id=prod.id,
            storage_location_id=loc.id,
            quantity=500,
            gross_weight_g=550.0,
            tare_weight_g=50.0,
            net_weight_g=500.0,
            idempotency_key="IN-001",
        )
        txn_in = InventoryService.receive_stock(db_session, in_req, user_id=1)
        assert txn_in.quantity_delta == 500

        # Check balance
        balances = InventoryService.get_balances(db_session, product_id=prod.id)
        assert len(balances) == 1
        assert balances[0].quantity_on_hand == 500

        # Stock Outward: 200 pieces
        out_req = StockOutwardRequest(
            product_id=prod.id,
            storage_location_id=loc.id,
            quantity=200,
            idempotency_key="OUT-001",
        )
        txn_out = InventoryService.issue_stock(db_session, out_req, user_id=1)
        assert txn_out.quantity_delta == -200

        # Verify updated balance is 300
        balances = InventoryService.get_balances(db_session, product_id=prod.id)
        assert balances[0].quantity_on_hand == 300

    def test_negative_stock_prevention(self, db_session):
        prod = ProductService.create_product(
            db_session,
            ProductCreate(sku="NUT-M3", name="M3 Nut", unit="Pieces"),
        )
        loc = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-A1").first()

        # Inward 100 pieces
        InventoryService.receive_stock(
            db_session,
            StockInwardRequest(product_id=prod.id, storage_location_id=loc.id, quantity=100, idempotency_key="IN-NUT-1"),
            user_id=1,
        )

        # Attempt to issue 150 pieces (exceeds 100 on-hand)
        with pytest.raises(ValueError, match="Insufficient stock"):
            InventoryService.issue_stock(
                db_session,
                StockOutwardRequest(product_id=prod.id, storage_location_id=loc.id, quantity=150, idempotency_key="OUT-NUT-OVER"),
                user_id=1,
            )

        # Ensure balance remains intact at 100
        balances = InventoryService.get_balances(db_session, product_id=prod.id)
        assert balances[0].quantity_on_hand == 100

    def test_stock_adjustment(self, db_session):
        prod = ProductService.create_product(
            db_session,
            ProductCreate(sku="WASHER-M4", name="M4 Washer"),
        )
        loc = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-A1").first()

        # Inward 200
        InventoryService.receive_stock(
            db_session,
            StockInwardRequest(product_id=prod.id, storage_location_id=loc.id, quantity=200, idempotency_key="IN-W1"),
            user_id=1,
        )

        # Physical count discovered 190 (shortage of 10)
        adj_req = StockAdjustmentRequest(
            product_id=prod.id,
            storage_location_id=loc.id,
            physical_quantity=190,
            reason="Physical cycle count discrepancy audit",
            idempotency_key="ADJ-W1",
        )
        txn_adj = InventoryService.adjust_stock(db_session, adj_req, user_id=1)
        assert txn_adj.quantity_delta == -10

        balances = InventoryService.get_balances(db_session, product_id=prod.id)
        assert balances[0].quantity_on_hand == 190

    def test_stock_transfer_between_bins(self, db_session):
        prod = ProductService.create_product(
            db_session,
            ProductCreate(sku="STANDOFF-10", name="Brass Standoff"),
        )
        loc1 = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-A1").first()
        loc2 = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-B2").first()

        # Inward 300 to Bin A1
        InventoryService.receive_stock(
            db_session,
            StockInwardRequest(product_id=prod.id, storage_location_id=loc1.id, quantity=300, idempotency_key="IN-ST-1"),
            user_id=1,
        )

        # Transfer 100 from Bin A1 to Bin B2
        xfer_req = StockTransferRequest(
            product_id=prod.id,
            from_location_id=loc1.id,
            to_location_id=loc2.id,
            quantity=100,
            idempotency_key="XFER-ST-1",
        )
        InventoryService.transfer_stock(db_session, xfer_req, user_id=1)

        b1 = InventoryService.get_balances(db_session, product_id=prod.id, storage_location_id=loc1.id)[0]
        b2 = InventoryService.get_balances(db_session, product_id=prod.id, storage_location_id=loc2.id)[0]
        assert b1.quantity_on_hand == 200
        assert b2.quantity_on_hand == 100

    def test_idempotency_key_duplicate_prevention(self, db_session):
        prod = ProductService.create_product(
            db_session,
            ProductCreate(sku="RES-10K", name="10k Resistor"),
        )
        loc = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-A1").first()

        req = StockInwardRequest(
            product_id=prod.id,
            storage_location_id=loc.id,
            quantity=1000,
            idempotency_key="IDEM-UNIQUE-KEY-001",
        )

        # First request
        txn1 = InventoryService.receive_stock(db_session, req, user_id=1)
        # Repeated identical request (e.g. network retry or double-click)
        txn2 = InventoryService.receive_stock(db_session, req, user_id=1)

        assert txn1.id == txn2.id
        # Verify balance only increased once (1000, NOT 2000)
        balances = InventoryService.get_balances(db_session, product_id=prod.id)
        assert balances[0].quantity_on_hand == 1000

    def test_transfer_idempotency_and_totals(self, db_session):
        prod = ProductService.create_product(
            db_session,
            ProductCreate(sku="CAP-100UF", name="100uF Capacitor"),
        )
        loc1 = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-A1").first()
        loc2 = db_session.query(StorageLocation).filter(StorageLocation.location_code == "BIN-B2").first()

        # Attempt issue on empty bin should raise without creating a 0 balance row
        with pytest.raises(ValueError, match="Insufficient stock"):
            InventoryService.issue_stock(
                db_session,
                StockOutwardRequest(product_id=prod.id, storage_location_id=loc1.id, quantity=5, idempotency_key="OUT-EMPTY-1"),
                user_id=1,
            )
        assert len(InventoryService.get_balances(db_session, product_id=prod.id)) == 0

        # Receive 100 and transfer 40 twice with same idempotency key
        InventoryService.receive_stock(
            db_session,
            StockInwardRequest(product_id=prod.id, storage_location_id=loc1.id, quantity=100, idempotency_key="IN-CAP-1"),
            user_id=1,
        )
        xfer = StockTransferRequest(
            product_id=prod.id,
            from_location_id=loc1.id,
            to_location_id=loc2.id,
            quantity=40,
            idempotency_key="XFER-IDEM-1",
        )
        out1, in1 = InventoryService.transfer_stock(db_session, xfer, user_id=1)
        out2, in2 = InventoryService.transfer_stock(db_session, xfer, user_id=1)
        assert out1.id == out2.id
        assert in1.id == in2.id
        assert "BIN-B2" in out1.notes

        totals = InventoryService.get_product_totals(db_session)
        assert totals[prod.id] == 100
