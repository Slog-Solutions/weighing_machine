"""
Warehouses & Storage Locations API Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload

from backend.app.api.deps import (
    get_current_active_manager_or_admin,
    get_current_user,
    get_db,
)
from backend.app.models.user import User
from backend.app.models.warehouse import Warehouse
from backend.app.models.storage_location import StorageLocation
from backend.app.schemas.storage import (
    StorageLocationCreate,
    StorageLocationResponse,
    WarehouseCreate,
    WarehouseResponse,
)

router = APIRouter(tags=["Warehouses & Locations"])


@router.get("/warehouses", response_model=List[WarehouseResponse])
def list_warehouses(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    warehouses = (
        db.query(Warehouse)
        .options(selectinload(Warehouse.locations))
        .order_by(Warehouse.name.asc())
        .all()
    )
    if not warehouses:
        # Seed default Main Facility warehouse
        wh = Warehouse(name="Main Facility", address="Central Storage Plant", is_active=True)
        db.add(wh)
        db.commit()
        db.refresh(wh)

        # Seed default Receiving & Shipping Bins
        bin1 = StorageLocation(warehouse_id=wh.id, location_code="WH1-REC-01", location_type="BIN", description="Inward Receiving Dock")
        bin2 = StorageLocation(warehouse_id=wh.id, location_code="WH1-RACK-01-A", location_type="BIN", description="Rack 1 Shelf A Fasteners")
        bin3 = StorageLocation(warehouse_id=wh.id, location_code="WH1-SHIP-01", location_type="BIN", description="Outward Dispatch Bin")
        db.add_all([bin1, bin2, bin3])
        db.commit()
        db.refresh(wh)

        warehouses = (
            db.query(Warehouse)
            .options(selectinload(Warehouse.locations))
            .filter(Warehouse.id == wh.id)
            .all()
        )
    return warehouses


@router.post("/warehouses", response_model=WarehouseResponse, status_code=status.HTTP_201_CREATED)
def create_warehouse(
    wh_in: WarehouseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    existing = db.query(Warehouse).filter(Warehouse.name == wh_in.name.strip()).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Warehouse '{wh_in.name}' already exists.")

    wh = Warehouse(name=wh_in.name.strip(), address=wh_in.address, is_active=wh_in.is_active)
    db.add(wh)
    db.commit()
    db.refresh(wh)
    return wh


@router.get("/storage-locations", response_model=List[StorageLocationResponse])
def list_storage_locations(
    warehouse_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    query = db.query(StorageLocation)
    if warehouse_id is not None:
        query = query.filter(StorageLocation.warehouse_id == warehouse_id)
    return query.order_by(StorageLocation.location_code.asc()).all()


@router.post("/storage-locations", response_model=StorageLocationResponse, status_code=status.HTTP_201_CREATED)
def create_storage_location(
    loc_in: StorageLocationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_manager_or_admin),
) -> Any:
    existing = db.query(StorageLocation).filter(StorageLocation.location_code == loc_in.location_code.strip()).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Location code '{loc_in.location_code}' already exists.")

    wh = db.query(Warehouse).filter(Warehouse.id == loc_in.warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Warehouse {loc_in.warehouse_id} not found.")

    loc = StorageLocation(
        warehouse_id=loc_in.warehouse_id,
        parent_location_id=loc_in.parent_location_id,
        location_code=loc_in.location_code.strip(),
        location_type=loc_in.location_type,
        description=loc_in.description,
        is_active=loc_in.is_active,
    )
    db.add(loc)
    db.commit()
    db.refresh(loc)
    return loc
