"""
WebSocket Real-time Scale Stream Endpoint
Stream live normalized weight readings, stability, and connection status.
"""
import asyncio
import json
import logging
from typing import Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from backend.app.hardware.base import NormalizedReading
from backend.app.hardware.manager import scale_manager

logger = logging.getLogger(__name__)
router = APIRouter(tags=["WebSocket Stream"])


@router.websocket("/scales/{device_id}/stream")
async def websocket_scale_stream(websocket: WebSocket, device_id: int):
    """
    Continuous WebSocket stream of live scale readings for the Live Weighing screen.
    Streams normalized weight in grams, gross/tare/net, stability flag, and status at ~10 Hz.
    """
    await websocket.accept()
    logger.info(f"Client connected to WebSocket stream for scale {device_id}")

    # Use a local asyncio queue fed by the ScaleManager callback
    loop = asyncio.get_running_loop()
    q: asyncio.Queue = asyncio.Queue(maxsize=20)

    def on_new_reading(reading: NormalizedReading):
        if reading.device_id == device_id:
            try:
                loop.call_soon_threadsafe(
                    lambda: q.put_nowait(reading) if not q.full() else None
                )
            except Exception:
                pass

    scale_manager.add_listener(on_new_reading)

    try:
        # Immediately send current state
        initial_reading = scale_manager.get_latest_reading(device_id)
        await websocket.send_text(initial_reading.model_dump_json())

        while True:
            # Wait for next reading from queue
            reading = await q.get()
            await websocket.send_text(reading.model_dump_json())

    except WebSocketDisconnect:
        logger.info(f"WebSocket client disconnected for scale {device_id}")
    except Exception as e:
        logger.warning(f"WebSocket stream error for scale {device_id}: {e}")
    finally:
        scale_manager.remove_listener(on_new_reading)
