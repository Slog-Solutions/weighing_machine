"""
Scale Devices API Endpoints
"""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_active_admin, get_current_user, get_db
from backend.app.hardware.base import NormalizedReading
from backend.app.hardware.manager import scale_manager
from backend.app.hardware.mock_provider import MockScaleProvider
from backend.app.models.scale_device import ScaleDevice
from backend.app.models.user import User
from backend.app.schemas.scale_device import (
    ScaleConnectRequest,
    ScaleDeviceCreate,
    ScaleDeviceResponse,
    ScaleDeviceUpdate,
    ScaleStatusResponse,
)

router = APIRouter(prefix="/scales", tags=["Scale Devices"])


class MockWeightRequest(BaseModel):
    weight_g: float
    stable: bool = True
    tare_g: Optional[float] = None
    simulate_overload: bool = False
    simulate_disconnect: bool = False


@router.get("", response_model=List[ScaleDeviceResponse])
def list_scales(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    devices = db.query(ScaleDevice).order_by(ScaleDevice.id.asc()).all()
    if not devices:
        # Seed default Phoenix SMART 8/20 device entry
        default_dev = ScaleDevice(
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
        db.add(default_dev)
        db.commit()
        db.refresh(default_dev)
        devices = [default_dev]
    return devices


@router.get("/ports/scan")
def scan_serial_ports(
    current_user: User = Depends(get_current_user),
) -> Any:
    """Scan all serial/COM ports visible to the backend host."""
    return {"ports": scale_manager.get_available_ports()}


@router.post("", response_model=ScaleDeviceResponse, status_code=status.HTTP_201_CREATED)
def create_scale(
    scale_in: ScaleDeviceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_admin),
) -> Any:
    dev = ScaleDevice(**scale_in.model_dump())
    db.add(dev)
    db.commit()
    db.refresh(dev)
    return dev


@router.get("/{scale_id}", response_model=ScaleDeviceResponse)
def get_scale(
    scale_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Any:
    dev = db.query(ScaleDevice).filter(ScaleDevice.id == scale_id).first()
    if not dev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Scale {scale_id} not found")
    return dev


@router.put("/{scale_id}", response_model=ScaleDeviceResponse)
def update_scale(
    scale_id: int,
    scale_in: ScaleDeviceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_admin),
) -> Any:
    dev = db.query(ScaleDevice).filter(ScaleDevice.id == scale_id).first()
    if not dev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Scale {scale_id} not found")

    update_data = scale_in.model_dump(exclude_unset=True)
    for field, val in update_data.items():
        setattr(dev, field, val)
    db.commit()
    db.refresh(dev)
    return dev


@router.get("/{scale_id}/status", response_model=ScaleStatusResponse)
def get_scale_status(
    scale_id: int,
    current_user: User = Depends(get_current_user),
) -> Any:
    reading = scale_manager.get_latest_reading(scale_id)
    provider = scale_manager.get_provider(scale_id)
    connected = scale_manager.is_remote_active(scale_id) or (provider.is_connected() if provider else False)

    return ScaleStatusResponse(
        device_id=scale_id,
        is_connected=connected,
        status=reading.status.value,
        latest_reading=reading.model_dump(mode="json"),
    )


@router.post("/{scale_id}/push-reading")
def push_scale_reading(
    scale_id: int,
    reading_in: NormalizedReading,
    current_user: User = Depends(get_current_user),
) -> Any:
    """Accept a live reading pushed from a connected browser Web Serial client or local bridge."""
    reading = reading_in.model_copy(update={"device_id": scale_id})
    scale_manager.push_remote_reading(scale_id, reading)
    return {"status": "ok", "scale_id": scale_id}


@router.post("/{scale_id}/connect")
def connect_scale(
    scale_id: int,
    req: ScaleConnectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_admin),
) -> Any:
    dev = db.query(ScaleDevice).filter(ScaleDevice.id == scale_id).first()
    port = req.com_port or (dev.com_port if dev else "AUTO")
    baud = req.baud_rate or (dev.baud_rate if dev else 9600)

    if req.use_mock:
        scale_manager.switch_to_mock(scale_id)
        msg = f"Switched device {scale_id} to MockScaleProvider"
    else:
        provider = scale_manager.switch_to_serial(scale_id, port=port, baudrate=baud)
        active_port = getattr(provider, "port", port)
        msg = f"Switched device {scale_id} to SerialScaleProvider ({active_port} @ {baud} baud)"

    return {"message": msg, "scale_id": scale_id}


@router.post("/{scale_id}/disconnect")
def disconnect_scale(
    scale_id: int,
    current_user: User = Depends(get_current_active_admin),
) -> Any:
    provider = scale_manager.get_provider(scale_id)
    if provider:
        provider.disconnect()
    return {"message": f"Scale {scale_id} disconnected"}


@router.post("/{scale_id}/tare")
def tare_scale(
    scale_id: int,
    tare_g: Optional[float] = Query(None, description="Optional explicit tare weight"),
    current_user: User = Depends(get_current_user),
) -> Any:
    try:
        captured = scale_manager.capture_tare(scale_id, tare_g=tare_g)
        return {"scale_id": scale_id, "captured_tare_g": captured}
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{scale_id}/zero")
def zero_scale(
    scale_id: int,
    current_user: User = Depends(get_current_user),
) -> Any:
    try:
        success = scale_manager.zero(scale_id)
        return {"scale_id": scale_id, "zeroed": success}
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{scale_id}/mock-weight")
def set_mock_scale_weight(
    scale_id: int,
    req: MockWeightRequest,
    current_user: User = Depends(get_current_user),
) -> Any:
    """Development/Testing endpoint to adjust mock scale parameters."""
    provider = scale_manager.get_provider(scale_id)
    if not isinstance(provider, MockScaleProvider):
        # Auto-switch to mock if not already mock
        provider = scale_manager.switch_to_mock(scale_id)

    if req.simulate_disconnect:
        provider.simulate_disconnect()
    elif req.simulate_overload:
        provider.simulate_overload()
    else:
        provider.simulate_reconnect()
        provider.set_weight(req.weight_g, stable=req.stable)
        if req.tare_g is not None:
            provider.set_tare(req.tare_g)

    return {"message": "Mock scale parameters updated", "reading": provider.get_latest_reading().model_dump(mode="json")}
