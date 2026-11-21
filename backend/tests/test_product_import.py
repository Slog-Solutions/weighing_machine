"""
Unit tests for Bulk Product & Catalog CSV Import
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.db.base import Base
from backend.app.models.user import User
from backend.app.models.product import Product
from backend.app.models.category import Category
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.services.product_service import ProductService


@pytest.fixture
def import_db():
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()

    admin = User(name="Importer", email="import@test.com", password_hash="hash", role="ADMINISTRATOR")
    db.add(admin)
    db.commit()

    yield db, admin
    db.close()


def test_generate_import_template_csv():
    template = ProductService.generate_import_template_csv()
    assert "SKU,Name,Category,Unit,MinimumStock,InitialStock,LocationCode,APW_g" in template
    assert "M3-SCREW-12" in template


def test_import_products_csv_success(import_db):
    db, admin = import_db

    sample_csv = """SKU,Name,Category,Unit,MinimumStock,InitialStock,LocationCode,APW_g
HEX-M3-10,M3x10 Hex Bolt,Fasteners,Pieces,100,500,BIN-01,1.0500
WASH-M3,M3 Flat Washer,Fasteners,Pieces,200,1000,BIN-02,0.1200
"""
    summary = ProductService.import_products_csv(db=db, csv_text=sample_csv, user_id=admin.id)

    assert summary.imported_count == 2
    assert summary.skipped_count == 0
    assert len(summary.errors) == 0

    # Verify products exist
    bolt = db.query(Product).filter(Product.sku == "HEX-M3-10").first()
    assert bolt is not None
    assert bolt.name == "M3x10 Hex Bolt"
    assert bolt.category.name == "Fasteners"
    assert bolt.active_weight_profile is not None
    assert bolt.active_weight_profile.average_piece_weight_g == 1.05

    # Verify initial stock
    balance = db.query(InventoryBalance).filter(InventoryBalance.product_id == bolt.id).first()
    assert balance is not None
    assert balance.quantity_on_hand == 500


def test_import_products_csv_invalid_header(import_db):
    db, admin = import_db
    bad_csv = "Wrong,Headers,Only\n1,2,3"
    with pytest.raises(ValueError, match="CSV header must contain"):
        ProductService.import_products_csv(db=db, csv_text=bad_csv, user_id=admin.id)
