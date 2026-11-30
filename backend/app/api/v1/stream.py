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
    pushed_remote = False

    async def sender_loop():
        initial_reading = scale_manager.get_latest_reading(device_id)
        await websocket.send_text(initial_reading.model_dump_json())
        while True:
            reading = await q.get()
            await websocket.send_text(reading.model_dump_json())

    async def receiver_loop():
        nonlocal pushed_remote
        while True:
            raw_text = await websocket.receive_text()
            try:
                payload = json.loads(raw_text)
                msg_type = payload.get("type")
                if msg_type == "client_reading" and isinstance(payload.get("reading"), dict):
                    reading_data = payload["reading"]
                    reading_data["device_id"] = device_id
                    normalized = NormalizedReading(**reading_data)
                    scale_manager.push_remote_reading(device_id, normalized)
                    pushed_remote = True
                elif msg_type == "client_disconnect":
                    scale_manager.clear_remote_reading(device_id)
                    pushed_remote = False
            except Exception as parse_err:
                logger.debug(f"Ignored invalid WS message from client: {parse_err}")

    try:
        send_task = asyncio.create_task(sender_loop())
        recv_task = asyncio.create_task(receiver_loop())
        done, pending = await asyncio.wait(
            [send_task, recv_task],
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
        for task in done:
            exc = task.exception()
            if exc and not isinstance(exc, WebSocketDisconnect):
                raise exc

    except WebSocketDisconnect:
        logger.info(f"WebSocket client disconnected for scale {device_id}")
    except Exception as e:
        logger.warning(f"WebSocket stream error for scale {device_id}: {e}")
    finally:
        scale_manager.remove_listener(on_new_reading)
        if pushed_remote:
            scale_manager.clear_remote_reading(device_id)
