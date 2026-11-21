"""
Sample Data Seeder for SmartScale Inventory Management System
Populates initial categories, components, calibrated APWs, warehouses, and bins.
"""
import os
import sys

# Ensure repository root is in python path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.app.core.security import get_password_hash
from backend.app.db.base import Base
from backend.app.db.session import SessionLocal, engine
from backend.app.models.user import User
from backend.app.models.category import Category
from backend.app.models.product import Product
from backend.app.models.weight_profile import ProductWeightProfile
from backend.app.models.scale_device import ScaleDevice
from backend.app.models.warehouse import Warehouse
from backend.app.models.storage_location import StorageLocation
from backend.app.models.inventory_balance import InventoryBalance
from backend.app.models.inventory_transaction import InventoryTransaction
from backend.app.models.kit import Kit, KitItem
from backend.app.models.purchase_order import PurchaseOrder, PurchaseOrderItem


def seed_data():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # 1. Admin User
        admin = db.query(User).filter(User.email == "admin@smartscale.com").first()
        if not admin:
            admin = User(
                name="System Administrator",
                email="admin@smartscale.com",
                password_hash=get_password_hash("admin123"),
                role="ADMINISTRATOR",
                is_active=True,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
            print("Created default admin user: admin@smartscale.com / admin123")

        # 2. Scale Device
        scale = db.query(ScaleDevice).filter(ScaleDevice.id == 1).first()
        if not scale:
            scale = ScaleDevice(
                device_name="Primary Phoenix SMART Scale",
                manufacturer="Phoenix",
                model="SMART 8/20",
                connection_type="MOCK",
                com_port="COM3",
                baud_rate=9600,
                capacity_g=20000.0,
                minimum_load_g=20.0,
                division_g=1.0,
                stability_tolerance_g=0.5,
                stability_duration_ms=800,
                is_active=True,
            )
            db.add(scale)
            db.commit()
            print("Registered Phoenix SMART 8/20 scale device")

        # 3. Warehouse & Bins
        wh = db.query(Warehouse).first()
        if not wh:
            wh = Warehouse(name="Main Central Facility", address="Industrial Plant Area 2", is_active=True)
            db.add(wh)
            db.commit()
            db.refresh(wh)

            loc1 = StorageLocation(warehouse_id=wh.id, location_code="WH1-FASTEN-BIN01", location_type="BIN", description="M3/M4 Small Screws Bin")
            loc2 = StorageLocation(warehouse_id=wh.id, location_code="WH1-BOLTS-BIN02", location_type="BIN", description="M5/M6 Heavy Bolts Bin")
            loc3 = StorageLocation(warehouse_id=wh.id, location_code="WH1-ELECTR-BIN03", location_type="BIN", description="Small Electronic Components")
            db.add_all([loc1, loc2, loc3])
            db.commit()
            print("Created default warehouse and storage locations")

        # 4. Categories
        cats = {
            "Fasteners": "Screws, bolts, nuts, and washers",
            "Hardware": "Brackets, standoffs, and metal spacers",
            "Electronics": "Passive components, SMD parts, resistors",
        }
        cat_objs = {}
        for cname, cdesc in cats.items():
            c = db.query(Category).filter(Category.name == cname).first()
            if not c:
                c = Category(name=cname, description=cdesc)
                db.add(c)
                db.commit()
                db.refresh(c)
            cat_objs[cname] = c

        # 5. Products & Active Calibration Profiles
        sample_prods = [
            {
                "sku": "M3-SCREW-10MM",
                "name": "M3 Steel Screw 10mm",
                "cat": "Fasteners",
                "unit": "Pieces",
                "min_stock": 200,
                "apw": 1.000,
                "ref_qty": 100,
                "ref_wt": 100.0,
                "initial_stock": 1000,
                "bin": "WH1-FASTEN-BIN01",
            },
            {
                "sku": "M5-HEX-BOLT",
                "name": "M5 Hex Head Bolt 25mm",
                "cat": "Fasteners",
                "unit": "Pieces",
                "min_stock": 150,
                "apw": 4.520,
                "ref_qty": 50,
                "ref_wt": 226.0,
                "initial_stock": 450,
                "bin": "WH1-BOLTS-BIN02",
            },
            {
                "sku": "BRASS-STANDOFF-6MM",
                "name": "M3 Brass Standoff 6mm M-F",
                "cat": "Hardware",
                "unit": "Pieces",
                "min_stock": 100,
                "apw": 2.150,
                "ref_qty": 100,
                "ref_wt": 215.0,
                "initial_stock": 300,
                "bin": "WH1-FASTEN-BIN01",
            },
            {
                "sku": "RES-10K-0805",
                "name": "10k Ohm 0805 Resistor Pack",
                "cat": "Electronics",
                "unit": "Pieces",
                "min_stock": 500,
                "apw": 0.050,
                "ref_qty": 200,
                "ref_wt": 10.0,
                "initial_stock": 2500,
                "bin": "WH1-ELECTR-BIN03",
            },
        ]

        for p_data in sample_prods:
            p = db.query(Product).filter(Product.sku == p_data["sku"]).first()
            if not p:
                p = Product(
                    sku=p_data["sku"],
                    name=p_data["name"],
                    category_id=cat_objs[p_data["cat"]].id,
                    unit=p_data["unit"],
                    minimum_stock=p_data["min_stock"],
                    is_active=True,
                )
                db.add(p)
                db.commit()
                db.refresh(p)

                # Weight profile
                prof = ProductWeightProfile(
                    product_id=p.id,
                    profile_name="Standard Batch Calibration",
                    average_piece_weight_g=p_data["apw"],
                    reference_quantity=p_data["ref_qty"],
                    reference_net_weight_g=p_data["ref_wt"],
                    is_active=True,
                    sample_count=1,
                    created_by=admin.id,
                )
                db.add(prof)
                db.commit()

                # Initial inventory balance and ledger entry
                loc = db.query(StorageLocation).filter(StorageLocation.location_code == p_data["bin"]).first()
                if loc:
                    bal = InventoryBalance(
                        product_id=p.id,
                        storage_location_id=loc.id,
                        quantity_on_hand=p_data["initial_stock"],
                    )
                    db.add(bal)
                    txn = InventoryTransaction(
                        transaction_number=f"TXN-INIT-{p.id}",
                        product_id=p.id,
                        storage_location_id=loc.id,
                        transaction_type="INWARD",
                        quantity_delta=p_data["initial_stock"],
                        gross_weight_g=p_data["initial_stock"] * p_data["apw"],
                        tare_weight_g=0.0,
                        net_weight_g=p_data["initial_stock"] * p_data["apw"],
                        average_piece_weight_g=p_data["apw"],
                        notes="Initial system inventory setup",
                        idempotency_key=f"SEED-{p.id}",
                        created_by=admin.id,
                    )
                    db.add(txn)
                    db.commit()
                    print(f"Seeded product: {p.name} with {p_data['initial_stock']} pieces")

        # 6. Sample Assembly Kit (BOM)
        sample_kit = db.query(Kit).filter(Kit.sku == "KIT-CHASSIS-01").first()
        if not sample_kit:
            p_m3 = db.query(Product).filter(Product.sku == "M3-SCREW-10MM").first()
            p_m5 = db.query(Product).filter(Product.sku == "M5-HEX-BOLT").first()
            p_standoff = db.query(Product).filter(Product.sku == "BRASS-STANDOFF-6MM").first()

            if p_m3 and p_m5 and p_standoff:
                kit = Kit(
                    sku="KIT-CHASSIS-01",
                    name="Chassis Mounting & Standoff Pack",
                    description="Standard PCB mounting pack: 8x M3 screws, 4x brass standoffs, 4x M5 bolts",
                    packaging_tare_g=3.5,
                    tolerance_percentage=1.0,
                    is_active=True,
                )
                db.add(kit)
                db.flush()

                db.add_all([
                    KitItem(kit_id=kit.id, product_id=p_m3.id, quantity=8),
                    KitItem(kit_id=kit.id, product_id=p_standoff.id, quantity=4),
                    KitItem(kit_id=kit.id, product_id=p_m5.id, quantity=4),
                ])
                db.commit()
                print("Seeded sample assembly kit: Chassis Mounting & Standoff Pack")

        # 7. Sample Purchase Order (PO)
        sample_po = db.query(PurchaseOrder).filter(PurchaseOrder.po_number == "PO-2026-101").first()
        if not sample_po:
            p_m3 = db.query(Product).filter(Product.sku == "M3-SCREW-10MM").first()
            p_m5 = db.query(Product).filter(Product.sku == "M5-HEX-BOLT").first()
            if p_m3 and p_m5:
                po = PurchaseOrder(
                    po_number="PO-2026-101",
                    vendor_name="Apex Fasteners Global Ltd",
                    status="OPEN",
                    notes="Q4 replenishment order for assembly line 1",
                    created_by=admin.id,
                )
                db.add(po)
                db.flush()

                db.add_all([
                    PurchaseOrderItem(po_id=po.id, product_id=p_m3.id, expected_quantity=5000, unit_price=0.08),
                    PurchaseOrderItem(po_id=po.id, product_id=p_m5.id, expected_quantity=2000, unit_price=0.22),
                ])
                db.commit()
                print("Seeded sample purchase order: PO-2026-101")

        print("Sample data seeded successfully!")
    finally:
        db.close()


if __name__ == "__main__":
    seed_data()
