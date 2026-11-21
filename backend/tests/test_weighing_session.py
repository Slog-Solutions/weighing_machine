"""
Integration Tests for Weighing Session Workflow
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.db.base import Base
from backend.app.hardware.manager import scale_manager
from backend.app.hardware.mock_provider import MockScaleProvider
from backend.app.models.user import User
from backend.app.models.warehouse import Warehouse
from backend.app.models.storage_location import StorageLocation
from backend.app.models.product import Product
from backend.app.models.weight_profile import ProductWeightProfile
from backend.app.schemas.weighing import (
    SessionCreateRequest,
    SessionConfirmRequest,
    SessionTareRequest,
)
from backend.app.services.weighing_service import WeighingService
from backend.app.services.inventory_service import InventoryService


@pytest.fixture
def session_db():
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()

    # User
    user = User(name="Operator One", email="op@test.local", password_hash="hash", role="OPERATOR")
    db.add(user)

    # Warehouse and Bin
    wh = Warehouse(name="Main Facility")
    db.add(wh)
    db.flush()
    loc = StorageLocation(warehouse_id=wh.id, location_code="BIN-SCREWS")
    db.add(loc)

    # Product M3 Screw with APW = 1.0g
    prod = Product(sku="M3-SCREW", name="M3 Screw", unit="Pieces", minimum_stock=50)
    db.add(prod)
    db.flush()

    prof = ProductWeightProfile(
        product_id=prod.id,
        profile_name="Standard",
        average_piece_weight_g=1.0,
        reference_quantity=100,
        reference_net_weight_g=100.0,
        is_active=True,
    )
    db.add(prof)
    db.commit()

    yield db
    db.close()


class TestWeighingSessionWorkflow:
    def test_complete_inward_weighing_session(self, session_db):
        prod = session_db.query(Product).first()
        loc = session_db.query(StorageLocation).first()

        # Switch scale manager to mock scale
        mock = scale_manager.switch_to_mock(1)

        # 1. Create Weighing Session
        create_req = SessionCreateRequest(
            product_id=prod.id,
            transaction_type="INWARD",
            storage_location_id=loc.id,
            device_id=1,
        )
        session = WeighingService.create_session(session_db, create_req, operator_id=1)
        assert session.id is not None
        assert session.status == "WAITING_FOR_WEIGHT"

        # 2. Place empty container on scale (tare weight = 50.0g) and capture tare
        mock.set_weight(50.0, stable=True)
        session = WeighingService.capture_tare(session_db, session.id, tare_g=50.0)
        assert session.tare_weight_g == 50.0

        # 3. Place screws into container (gross weight = 300.0g -> net = 250.0g)
        mock.set_weight(300.0, stable=True)

        # 4. Generate live preview
        preview = WeighingService.generate_preview(session_db, session.id)
        assert preview.gross_weight_g == 300.0
        assert preview.tare_weight_g == 50.0
        assert preview.net_weight_g == 250.0
        assert preview.apw_g == 1.0
        assert preview.estimated_quantity == 250
        assert preview.stable is True
        assert preview.is_confirmable is True
        assert preview.projected_location_stock == 250

        # 5. Confirm session
        confirm_req = SessionConfirmRequest(
            idempotency_key="SESS-CONFIRM-KEY-001",
            supplier_reference="PO-9921",
            notes="Received box of M3 screws",
        )
        txn = WeighingService.confirm_session(session_db, session.id, confirm_req, user_id=1)
        assert txn.quantity_delta == 250

        # Verify session status is CONFIRMED
        session_db.refresh(session)
        assert session.status == "CONFIRMED"
        assert session.confirmed_at is not None

        # Verify inventory balance updated to 250
        balances = InventoryService.get_balances(session_db, product_id=prod.id)
        assert balances[0].quantity_on_hand == 250

        # 6. Attempt duplicate confirmation -> must be rejected
        with pytest.raises(ValueError, match="already been confirmed"):
            WeighingService.confirm_session(session_db, session.id, confirm_req, user_id=1)

    def test_cancel_weighing_session(self, session_db):
        prod = session_db.query(Product).first()
        loc = session_db.query(StorageLocation).first()

        create_req = SessionCreateRequest(
            product_id=prod.id,
            transaction_type="INWARD",
            storage_location_id=loc.id,
            device_id=1,
        )
        session = WeighingService.create_session(session_db, create_req, operator_id=1)
        cancelled = WeighingService.cancel_session(session_db, session.id)
        assert cancelled.status == "CANCELLED"
