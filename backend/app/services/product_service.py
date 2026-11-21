"""
Product and Category Management Service
"""
import csv
import io
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.models.category import Category
from backend.app.models.product import Product
from backend.app.models.storage_location import StorageLocation
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.models.inventory_transaction import InventoryTransaction
from backend.app.models.weight_profile import ProductWeightProfile
from backend.app.schemas.category import CategoryCreate, CategoryUpdate
from backend.app.schemas.product import ProductCreate, ProductImportSummary, ProductUpdate
from backend.app.services.audit_service import AuditService


class ProductService:
    @staticmethod
    def get_categories(db: Session) -> List[Category]:
        return db.query(Category).order_by(Category.name.asc()).all()

    @staticmethod
    def get_category(db: Session, category_id: int) -> Optional[Category]:
        return db.query(Category).filter(Category.id == category_id).first()

    @staticmethod
    def create_category(db: Session, category_in: CategoryCreate) -> Category:
        existing = db.query(Category).filter(func.lower(Category.name) == category_in.name.lower()).first()
        if existing:
            raise ValueError(f"Category '{category_in.name}' already exists.")
        cat = Category(name=category_in.name, description=category_in.description)
        db.add(cat)
        db.commit()
        db.refresh(cat)
        return cat

    @staticmethod
    def update_category(db: Session, category_id: int, category_in: CategoryUpdate) -> Category:
        cat = ProductService.get_category(db, category_id)
        if not cat:
            raise ValueError(f"Category {category_id} not found.")
        if category_in.name is not None:
            existing = db.query(Category).filter(
                func.lower(Category.name) == category_in.name.lower(),
                Category.id != category_id
            ).first()
            if existing:
                raise ValueError(f"Category '{category_in.name}' already exists.")
            cat.name = category_in.name
        if category_in.description is not None:
            cat.description = category_in.description
        db.commit()
        db.refresh(cat)
        return cat

    @staticmethod
    def delete_category(db: Session, category_id: int) -> bool:
        cat = ProductService.get_category(db, category_id)
        if not cat:
            raise ValueError(f"Category {category_id} not found.")
        # Check if category has associated products
        prod_count = db.query(Product).filter(Product.category_id == category_id).count()
        if prod_count > 0:
            raise ValueError(f"Cannot delete category: {prod_count} product(s) are assigned to it.")
        db.delete(cat)
        db.commit()
        return True

    @staticmethod
    def get_products(
        db: Session,
        search: Optional[str] = None,
        category_id: Optional[int] = None,
        is_active: Optional[bool] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> Tuple[List[Product], int]:
        query = db.query(Product)
        if is_active is not None:
            query = query.filter(Product.is_active == is_active)
        if category_id is not None:
            query = query.filter(Product.category_id == category_id)
        if search:
            search_pattern = f"%{search.strip()}%"
            query = query.filter(
                (Product.name.ilike(search_pattern)) | (Product.sku.ilike(search_pattern))
            )
        total = query.count()
        products = query.order_by(Product.name.asc()).offset(skip).limit(limit).all()

        # Compute total on-hand stock for each product
        for prod in products:
            total_stock = db.query(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0)).filter(
                InventoryBalance.product_id == prod.id
            ).scalar()
            prod.total_stock_on_hand = int(total_stock or 0)

        return products, total

    @staticmethod
    def get_product(db: Session, product_id: int) -> Optional[Product]:
        prod = db.query(Product).filter(Product.id == product_id).first()
        if prod:
            total_stock = db.query(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0)).filter(
                InventoryBalance.product_id == prod.id
            ).scalar()
            prod.total_stock_on_hand = int(total_stock or 0)
        return prod

    @staticmethod
    def get_product_by_sku(db: Session, sku: str) -> Optional[Product]:
        return db.query(Product).filter(func.lower(Product.sku) == sku.strip().lower()).first()

    @staticmethod
    def create_product(db: Session, product_in: ProductCreate) -> Product:
        existing = ProductService.get_product_by_sku(db, product_in.sku)
        if existing:
            raise ValueError(f"Product with SKU '{product_in.sku}' already exists.")

        prod = Product(
            sku=product_in.sku.strip(),
            name=product_in.name.strip(),
            description=product_in.description,
            category_id=product_in.category_id,
            unit=product_in.unit,
            minimum_stock=product_in.minimum_stock,
            is_active=product_in.is_active,
        )
        db.add(prod)
        db.commit()
        db.refresh(prod)
        prod.total_stock_on_hand = 0
        return prod

    @staticmethod
    def update_product(db: Session, product_id: int, product_in: ProductUpdate) -> Product:
        prod = ProductService.get_product(db, product_id)
        if not prod:
            raise ValueError(f"Product {product_id} not found.")

        if product_in.sku is not None and product_in.sku.strip().lower() != prod.sku.lower():
            existing = ProductService.get_product_by_sku(db, product_in.sku)
            if existing:
                raise ValueError(f"Product with SKU '{product_in.sku}' already exists.")
            prod.sku = product_in.sku.strip()

        if product_in.name is not None:
            prod.name = product_in.name.strip()
        if product_in.description is not None:
            prod.description = product_in.description
        if product_in.category_id is not None:
            prod.category_id = product_in.category_id
        if product_in.unit is not None:
            prod.unit = product_in.unit
        if product_in.minimum_stock is not None:
            prod.minimum_stock = product_in.minimum_stock
        if product_in.is_active is not None:
            prod.is_active = product_in.is_active

        db.commit()
        db.refresh(prod)
        return prod

    @staticmethod
    def deactivate_product(db: Session, product_id: int) -> Product:
        prod = ProductService.get_product(db, product_id)
        if not prod:
            raise ValueError(f"Product {product_id} not found.")
        prod.is_active = False
        db.commit()
        db.refresh(prod)
        return prod

    @staticmethod
    def generate_import_template_csv() -> str:
        """Generates sample CSV template for bulk product import."""
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["SKU", "Name", "Category", "Unit", "MinimumStock", "InitialStock", "LocationCode", "APW_g"])
        writer.writerow(["M3-SCREW-12", "M3x12mm Machine Screw", "Fasteners", "Pieces", "100", "500", "A1-R1-S1-B01", "1.1500"])
        writer.writerow(["M4-HEX-NUT", "M4 Hex Nut Grade 8", "Fasteners", "Pieces", "200", "1000", "A1-R1-S1-B02", "0.8200"])
        writer.writerow(["CAP-10UF-50V", "10uF 50V Electrolytic Capacitor", "Capacitors", "Pieces", "50", "250", "A1-R1-S2-B01", "0.4500"])
        return output.getvalue()

    @staticmethod
    def import_products_csv(db: Session, csv_text: str, user_id: Optional[int] = None) -> ProductImportSummary:
        """
        Parses CSV data, creates or updates products, resolves categories and locations,
        and records initial inventory balances and audit logs.
        """
        reader = csv.DictReader(io.StringIO(csv_text.strip()))
        imported = 0
        updated = 0
        skipped = 0
        errors: List[str] = []

        if not reader.fieldnames:
            raise ValueError("CSV file is empty or missing headers.")

        field_lookup = {col.strip().lower(): col for col in reader.fieldnames}
        sku_col = field_lookup.get("sku")
        name_col = field_lookup.get("name")

        if not sku_col or not name_col:
            raise ValueError("CSV header must contain at least 'SKU' and 'Name' columns.")

        cat_col = field_lookup.get("category")
        unit_col = field_lookup.get("unit")
        min_col = field_lookup.get("minimumstock") or field_lookup.get("min_stock") or field_lookup.get("minimum_stock")
        init_stock_col = field_lookup.get("initialstock") or field_lookup.get("initial_stock")
        loc_col = field_lookup.get("locationcode") or field_lookup.get("location_code")
        apw_col = field_lookup.get("apw_g") or field_lookup.get("apw")

        row_num = 1
        for row in reader:
            row_num += 1
            raw_sku = row.get(sku_col, "").strip()
            raw_name = row.get(name_col, "").strip()

            if not raw_sku or not raw_name:
                skipped += 1
                errors.append(f"Row {row_num}: SKU and Name are required. Skipped.")
                continue

            # Category resolution / auto-creation
            cat_id = None
            if cat_col and row.get(cat_col):
                cat_name = row[cat_col].strip()
                if cat_name:
                    cat = db.query(Category).filter(func.lower(Category.name) == cat_name.lower()).first()
                    if not cat:
                        cat = Category(name=cat_name, description=f"Imported category: {cat_name}")
                        db.add(cat)
                        db.commit()
                        db.refresh(cat)
                    cat_id = cat.id

            unit = row.get(unit_col, "").strip() if unit_col else ""
            if not unit:
                unit = "Pieces"

            min_stock = 0
            if min_col and row.get(min_col):
                try:
                    min_stock = max(0, int(row[min_col].strip()))
                except ValueError:
                    min_stock = 0

            # Find existing product or create new
            prod = db.query(Product).filter(Product.sku == raw_sku).first()
            if prod:
                prod.name = raw_name
                if cat_id:
                    prod.category_id = cat_id
                prod.unit = unit
                prod.minimum_stock = min_stock
                prod.is_active = True
                updated += 1
            else:
                prod = Product(
                    sku=raw_sku,
                    name=raw_name,
                    category_id=cat_id,
                    unit=unit,
                    minimum_stock=min_stock,
                    is_active=True,
                )
                db.add(prod)
                db.commit()
                db.refresh(prod)
                imported += 1

            # Calibrated APW if provided
            if apw_col and row.get(apw_col):
                try:
                    apw_val = float(row[apw_col].strip())
                    if apw_val > 0:
                        db.query(ProductWeightProfile).filter(
                            ProductWeightProfile.product_id == prod.id,
                            ProductWeightProfile.is_active == True,
                        ).update({"is_active": False})

                        prof = ProductWeightProfile(
                            product_id=prod.id,
                            profile_name="CSV Initial APW",
                            average_piece_weight_g=apw_val,
                            reference_quantity=100,
                            reference_net_weight_g=round(apw_val * 100, 4),
                            sample_count=1,
                            is_active=True,
                            created_by=user_id,
                        )
                        db.add(prof)
                        db.commit()
                except ValueError:
                    errors.append(f"Row {row_num} ({raw_sku}): Invalid APW format '{row[apw_col]}'.")

            # Initial stock & location if provided
            init_stock = 0
            if init_stock_col and row.get(init_stock_col):
                try:
                    init_stock = max(0, int(row[init_stock_col].strip()))
                except ValueError:
                    init_stock = 0

            if init_stock > 0 and loc_col and row.get(loc_col):
                loc_code = row[loc_col].strip()
                loc = db.query(StorageLocation).filter(StorageLocation.location_code == loc_code).first()
                if not loc:
                    loc = StorageLocation(
                        warehouse_id=1,
                        location_code=loc_code,
                        location_type="BIN",
                        description="Auto-imported storage bin",
                        is_active=True,
                    )
                    db.add(loc)
                    db.commit()
                    db.refresh(loc)

                balance = (
                    db.query(InventoryBalance)
                    .filter(
                        InventoryBalance.product_id == prod.id,
                        InventoryBalance.storage_location_id == loc.id,
                    )
                    .first()
                )
                if not balance:
                    balance = InventoryBalance(
                        product_id=prod.id,
                        storage_location_id=loc.id,
                        quantity_on_hand=init_stock,
                    )
                    db.add(balance)

                    txn_num = f"TXN-IMP-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
                    txn = InventoryTransaction(
                        transaction_number=txn_num,
                        product_id=prod.id,
                        storage_location_id=loc.id,
                        transaction_type="INWARD",
                        quantity_delta=init_stock,
                        notes="Bulk CSV Catalog Import",
                        idempotency_key=f"IMPORT-{prod.id}-{loc.id}-{datetime.now(timezone.utc).timestamp()}",
                        created_by=user_id,
                    )
                    db.add(txn)
                    db.commit()

        db.commit()
        if user_id:
            AuditService.log(
                db=db,
                action="BULK_PRODUCT_IMPORT",
                entity_type="PRODUCT",
                entity_id="CSV_IMPORT",
                user_id=user_id,
                new_values={"imported": imported, "updated": updated, "skipped": skipped, "errors_count": len(errors)},
            )

        return ProductImportSummary(
            imported_count=imported,
            updated_count=updated,
            skipped_count=skipped,
            errors=errors,
        )
