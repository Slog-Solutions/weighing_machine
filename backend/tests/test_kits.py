"""
Unit Tests for Assembly Kits & Bill of Materials (BOM)
"""
from datetime import datetime, timezone
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from backend.app.db.base import Base
from backend.app.models.product import Product
from backend.app.models.weight_profile import ProductWeightProfile
from backend.app.models.warehouse import Warehouse
from backend.app.models.storage_location import StorageLocation
from backend.app.models.user import User
from backend.app.schemas.kit import (
    KitCreate,
    KitItemCreate,
    KitUpdate,
    KitWeightVerifyRequest,
    KitIssueRequest,
)
from backend.app.schemas.inventory import StockInwardRequest
from backend.app.services.kit_service import KitService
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
def test_setup_kits(db_session: Session):
    """Set up products with calibrated weights and inventory balance."""
    # Create test user
    user = User(
        email="test_kitter@example.com",
        name="Kit Assembler",
        password_hash="hash",
        role="ADMINISTRATOR",
    )
    db_session.add(user)

    # Warehouse & Bin
    wh = Warehouse(name="Kitting Warehouse")
    db_session.add(wh)
    db_session.flush()

    bin_loc = StorageLocation(
        warehouse_id=wh.id,
        location_code="KIT-BIN-01",
        location_type="BIN",
    )
    db_session.add(bin_loc)
    db_session.flush()

    # Product 1: M3x10 Screw (APW 1.25g)
    p1 = Product(sku="M3X10-SCREW", name="M3x10 Machine Screw", unit="Pieces")
    db_session.add(p1)
    db_session.flush()
    wp1 = ProductWeightProfile(
        product_id=p1.id,
        average_piece_weight_g=1.25,
        reference_quantity=100,
        reference_net_weight_g=125.0,
        is_active=True,
    )
    db_session.add(wp1)

    # Product 2: M3 Hex Nut (APW 0.38g)
    p2 = Product(sku="M3-HEX-NUT", name="M3 Hex Nut", unit="Pieces")
    db_session.add(p2)
    db_session.flush()
    wp2 = ProductWeightProfile(
        product_id=p2.id,
        average_piece_weight_g=0.38,
        reference_quantity=100,
        reference_net_weight_g=38.0,
        is_active=True,
    )
    db_session.add(wp2)

    # Product 3: M3 Washer (APW 0.12g)
    p3 = Product(sku="M3-WASHER", name="M3 Flat Washer", unit="Pieces")
    db_session.add(p3)
    db_session.flush()
    wp3 = ProductWeightProfile(
        product_id=p3.id,
        average_piece_weight_g=0.12,
        reference_quantity=100,
        reference_net_weight_g=12.0,
        is_active=True,
    )
    db_session.add(wp3)

    db_session.commit()

    # Inward stock for products
    InventoryService.receive_stock(
        db_session,
        StockInwardRequest(
            product_id=p1.id,
            storage_location_id=bin_loc.id,
            quantity=500,
            notes="Initial screws stock",
            idempotency_key="inward-screw-500",
        ),
        user_id=user.id,
    )
    InventoryService.receive_stock(
        db_session,
        StockInwardRequest(
            product_id=p2.id,
            storage_location_id=bin_loc.id,
            quantity=500,
            notes="Initial nuts stock",
            idempotency_key="inward-nut-500",
        ),
        user_id=user.id,
    )
    InventoryService.receive_stock(
        db_session,
        StockInwardRequest(
            product_id=p3.id,
            storage_location_id=bin_loc.id,
            quantity=500,
            notes="Initial washers stock",
            idempotency_key="inward-washer-500",
        ),
        user_id=user.id,
    )

    return {
        "user": user,
        "location": bin_loc,
        "p1": p1,
        "p2": p2,
        "p3": p3,
    }


def test_create_kit_and_theoretical_weight(db_session: Session, test_setup_kits):
    """
    Test creating a kit:
    Kit contains: 4x M3x10 screws (4*1.25 = 5.0g) + 4x M3 nuts (4*0.38 = 1.52g) + 4x M3 washers (4*0.12 = 0.48g)
    Theoretical unit weight = 5.0 + 1.52 + 0.48 = 7.00g.
    """
    data = test_setup_kits
    req = KitCreate(
        sku="KIT-MOUNT-01",
        name="Standard Mounting Kit",
        description="4 screws, 4 nuts, 4 washers",
        packaging_tare_g=2.5,
        tolerance_percentage=1.5,
        items=[
            KitItemCreate(product_id=data["p1"].id, quantity=4),
            KitItemCreate(product_id=data["p2"].id, quantity=4),
            KitItemCreate(product_id=data["p3"].id, quantity=4),
        ],
    )

    kit = KitService.create_kit(db_session, req, user_id=data["user"].id)
    assert kit.id is not None
    assert kit.sku == "KIT-MOUNT-01"

    unit_weight, all_calibrated = KitService.calculate_theoretical_weight(kit)
    assert all_calibrated is True
    assert round(unit_weight, 2) == 7.00

    resp = KitService.build_kit_response(kit)
    assert resp.theoretical_unit_weight_g == 7.00
    assert len(resp.items) == 3


def test_kit_weight_verification_passed(db_session: Session, test_setup_kits):
    """Test weight verification passes within tolerance."""
    data = test_setup_kits
    kit = KitService.create_kit(
        db_session,
        KitCreate(
            sku="KIT-TEST-PASS",
            name="Pass Kit",
            packaging_tare_g=2.0,
            tolerance_percentage=1.0,  # +/- 1%
            items=[
                KitItemCreate(product_id=data["p1"].id, quantity=4),  # 5.0g
                KitItemCreate(product_id=data["p2"].id, quantity=4),  # 1.52g
            ],
        ),
        user_id=data["user"].id,
    )
    # Theoretical = 6.52g + 2.0g tare = 8.52g gross
    verify_req = KitWeightVerifyRequest(
        measured_gross_g=8.53,  # 8.53 - 2.0 = 6.53 net (0.01g error = 0.15% < 1.0%)
        packaging_tare_g=2.0,
        kits_count=1,
    )
    result = KitService.verify_kit_weight(db_session, kit.id, verify_req)
    assert result.is_verified is True
    assert result.status == "PASSED"
    assert result.error_percentage < 1.0


def test_kit_weight_verification_missing_part_diagnostic(db_session: Session, test_setup_kits):
    """
    Test diagnostic detects missing screw:
    Assembly should be 7.0g net + 2.0g tare = 9.0g gross.
    Missing 1 screw (1.25g) -> Gross measured is 7.75g (net 5.75g, delta -1.25g).
    """
    data = test_setup_kits
    kit = KitService.create_kit(
        db_session,
        KitCreate(
            sku="KIT-TEST-DIAG",
            name="Diagnostic Kit",
            packaging_tare_g=2.0,
            tolerance_percentage=1.0,
            items=[
                KitItemCreate(product_id=data["p1"].id, quantity=4),  # 1.25g each
                KitItemCreate(product_id=data["p2"].id, quantity=4),  # 0.38g each
            ],
        ),
        user_id=data["user"].id,
    )

    verify_req = KitWeightVerifyRequest(
        measured_gross_g=7.27,  # 7.27 - 2.0 = 5.27g net (missing exactly 1.25g)
        packaging_tare_g=2.0,
        kits_count=1,
    )
    result = KitService.verify_kit_weight(db_session, kit.id, verify_req)
    assert result.is_verified is False
    assert result.status == "UNDERWEIGHT"
    assert "M3x10 Machine Screw" in result.suspected_part
    assert "Missing" in result.suspected_part


def test_kit_atomic_issuance_and_stock_deduction(db_session: Session, test_setup_kits):
    """
    Test issuing 10 kits:
    Requires 40 screws, 40 nuts, 40 washers.
    Verifies that all three inventory balances decrease by exactly 40 units atomically.
    """
    data = test_setup_kits
    kit = KitService.create_kit(
        db_session,
        KitCreate(
            sku="KIT-ISSUE-10",
            name="Bulk Issue Kit",
            items=[
                KitItemCreate(product_id=data["p1"].id, quantity=4),
                KitItemCreate(product_id=data["p2"].id, quantity=4),
                KitItemCreate(product_id=data["p3"].id, quantity=4),
            ],
        ),
        user_id=data["user"].id,
    )

    issue_req = KitIssueRequest(
        kits_count=10,
        storage_location_id=data["location"].id,
        idempotency_key="issue-kit-10-run-001",
    )

    resp = KitService.issue_kit(db_session, kit.id, issue_req, user_id=data["user"].id)
    assert resp.success is True
    assert resp.transactions_created == 3

    # Check updated balances
    bal_p1 = InventoryService.get_or_create_balance(db_session, data["p1"].id, data["location"].id)
    bal_p2 = InventoryService.get_or_create_balance(db_session, data["p2"].id, data["location"].id)
    bal_p3 = InventoryService.get_or_create_balance(db_session, data["p3"].id, data["location"].id)

    # 500 initial - 40 = 460
    assert bal_p1.quantity_on_hand == 460
    assert bal_p2.quantity_on_hand == 460
    assert bal_p3.quantity_on_hand == 460
