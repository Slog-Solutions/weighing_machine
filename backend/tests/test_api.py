"""
Direct Route Handler Tests (FastAPI Endpoints)
Validates request parsing, role checks, business logic, and response schemas.
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.core.security import get_password_hash
from backend.app.db.base import Base
from backend.app.models.user import User
from backend.app.schemas.user import LoginRequest
from backend.app.schemas.category import CategoryCreate
from backend.app.schemas.product import ProductCreate
from backend.app.schemas.weight_profile import CalibrationCalculateRequest
from backend.app.api.v1.auth import login
from backend.app.api.v1.categories import create_category, list_categories
from backend.app.api.v1.products import create_product, list_products
from backend.app.api.v1.calibration import calculate_calibration_preview
from backend.app.api.v1.reports import get_dashboard_metrics
from backend.app.api.v1.warehouses import list_warehouses
from backend.app.schemas.storage import WarehouseResponse
from backend.app.main import health_check


@pytest.fixture
def api_db():
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSession()

    admin = User(
        name="Admin Test",
        email="admin@example.com",
        password_hash=get_password_hash("password123"),
        role="ADMINISTRATOR",
        is_active=True,
    )
    db.add(admin)
    db.commit()

    yield db
    db.close()


class TestAPIRouteHandlers:
    def test_health_check(self):
        res = health_check()
        assert res["status"] == "healthy"
        assert "scale_status" in res

    def test_auth_login_success(self, api_db):
        req = LoginRequest(email="admin@example.com", password="password123")
        res = login(login_data=req, db=api_db)
        assert res["access_token"] is not None
        assert res["user"].email == "admin@example.com"

    def test_auth_login_invalid_password(self, api_db):
        from fastapi import HTTPException
        req = LoginRequest(email="admin@example.com", password="wrongpassword")
        with pytest.raises(HTTPException) as exc_info:
            login(login_data=req, db=api_db)
        assert exc_info.value.status_code == 401

    def test_category_and_product_api(self, api_db):
        admin = api_db.query(User).first()

        # Create Category
        cat_req = CategoryCreate(name="Fasteners", description="Screws")
        cat = create_category(category_in=cat_req, db=api_db, current_user=admin)
        assert cat.id is not None
        assert cat.name == "Fasteners"

        # Create Product
        prod_req = ProductCreate(
            sku="M3-20MM",
            name="M3 20mm Screw",
            category_id=cat.id,
            unit="Pieces",
            minimum_stock=100,
        )
        prod = create_product(product_in=prod_req, db=api_db, current_user=admin)
        assert prod.id is not None
        assert prod.sku == "M3-20MM"

        # List Products
        products = list_products(
            search=None,
            category_id=None,
            is_active=None,
            skip=0,
            limit=50,
            db=api_db,
            current_user=admin,
        )
        assert len(products) == 1
        assert products[0].sku == "M3-20MM"

    def test_calibration_calculate_api(self):
        req = CalibrationCalculateRequest(
            reference_quantity=100,
            reference_net_weight_g=100.0,
            scale_division_g=0.1,
        )
        res = calculate_calibration_preview(req=req)
        assert res.average_piece_weight_g == 1.0
        assert res.is_suitable is True

    def test_reports_dashboard_api(self, api_db):
        admin = api_db.query(User).first()
        res = get_dashboard_metrics(db=api_db, current_user=admin)
        assert res.total_products >= 0
        assert res.scale_status is not None

    def test_list_warehouses_includes_locations(self, api_db):
        admin = api_db.query(User).first()
        warehouses = list_warehouses(db=api_db, current_user=admin)
        assert len(warehouses) == 1
        serialized = WarehouseResponse.model_validate(warehouses[0])
        assert len(serialized.locations) == 3
        codes = {loc.location_code for loc in serialized.locations}
        assert "WH1-REC-01" in codes
        assert "WH1-SHIP-01" in codes
