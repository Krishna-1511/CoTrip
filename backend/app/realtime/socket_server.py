from __future__ import annotations

import logging
from typing import Any, Optional

import socketio
from socketio.exceptions import ConnectionRefusedError as SocketConnectionRefusedError

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import decode_access_token
from app.core.serializers import to_object_id
from app.repositories import trip_repository
from app.services import activity_service

logger = logging.getLogger("tripper.realtime")

_settings = get_settings()

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=_settings.allowed_origins,
    logger=False,
    engineio_logger=False,
)


async def emit_to_trip(trip_id: str, event: str, data: Any = None) -> None:
    """Broadcast an event to every connected client in a trip room."""
    room = str(trip_id)
    if data is None:
        await sio.emit(event, room=room)
    else:
        await sio.emit(event, data, room=room)


async def emit_receive_message(trip_id: str, activity: dict[str, Any]) -> None:
    await emit_to_trip(trip_id, "receive_message", activity)


async def emit_budget_updated(trip_id: str, payload: Optional[dict[str, Any]] = None) -> None:
    await emit_to_trip(trip_id, "budget_updated", payload)


async def emit_trip_members_updated(trip_id: str) -> None:
    await emit_to_trip(trip_id, "trip_members_updated")


async def emit_trip_ended(trip_id: str) -> None:
    await emit_to_trip(trip_id, "trip_ended")


async def emit_user_kicked(trip_id: str, user_id: str) -> None:
    await emit_to_trip(trip_id, "user_kicked", {"userId": str(user_id)})


async def emit_itinerary_updated(trip_id: str) -> None:
    await emit_to_trip(trip_id, "itinerary_updated")


async def emit_stop_suggestions_updated(trip_id: str) -> None:
    await emit_to_trip(trip_id, "stop_suggestions_updated")


async def emit_optimizer_result(trip_id: str, opt_result: dict[str, Any]) -> None:
    """Broadcast optimizer changes (`itinerary_updated` + any new system activities)."""
    if not opt_result.get("optimized"):
        return
    await emit_itinerary_updated(trip_id)
    for act in opt_result.get("activities", []):
        await emit_receive_message(trip_id, act)


@sio.event
async def connect(sid: str, environ: dict[str, Any], auth: Optional[dict[str, Any]] = None):
    """Authenticate Socket.IO handshake using `auth.token` (same contract as Node server)."""
    token = (auth or {}).get("token") if isinstance(auth, dict) else None
    if not token:
        logger.warning("Socket rejected (%s): missing token", sid)
        raise SocketConnectionRefusedError("Authentication error: No token provided")

    try:
        decoded = decode_access_token(str(token))
    except AppError as exc:
        logger.warning("Socket rejected (%s): invalid token", sid)
        raise SocketConnectionRefusedError("Authentication error: Invalid token") from exc

    user_id = decoded.get("id")
    if not user_id:
        raise SocketConnectionRefusedError("Authentication error: Invalid token")

    await sio.save_session(sid, {"user_id": str(user_id)})
    logger.info("Socket connected: sid=%s user=%s", sid, user_id)


@sio.event
async def join_trip_room(sid: str, trip_id: str):
    """Join a trip room only after confirming the authenticated user is a trip member."""
    try:
        session = await sio.get_session(sid)
        user_id = str(session.get("user_id", ""))
        t_oid = to_object_id(trip_id)
        if not user_id or t_oid is None:
            return

        trip = await trip_repository.find_by_id(t_oid, projection={"members": 1})
        if not trip:
            return

        member_ids = {str(m) for m in trip.get("members", [])}
        if user_id not in member_ids:
            logger.warning("Blocked unauthorized room join: sid=%s user=%s trip=%s", sid, user_id, trip_id)
            return

        await sio.enter_room(sid, str(t_oid))
        logger.info("Socket %s joined trip room %s", sid, t_oid)
    except Exception as exc:  # noqa: BLE001
        logger.error("join_trip_room error: %s", exc)


@sio.event
async def leave_room(sid: str, trip_id: str):
    """Remove socket from a trip room (e.g., after receiving `user_kicked`)."""
    if trip_id:
        await sio.leave_room(sid, str(trip_id))
        logger.info("Socket %s left trip room %s", sid, trip_id)


@sio.event
async def send_message(sid: str, data: Optional[dict[str, Any]] = None):
    """Persist chat message under the authenticated socket user and broadcast to the room."""
    try:
        if not isinstance(data, dict):
            return
        trip_id = str(data.get("tripId") or "").strip()
        text = str(data.get("text") or "").strip()
        msg_type = str(data.get("type") or "chat")
        if not trip_id or not text:
            return

        session = await sio.get_session(sid)
        user_id = str(session.get("user_id", ""))
        if not user_id:
            return

        t_oid = to_object_id(trip_id)
        if t_oid is None:
            return
        trip = await trip_repository.find_by_id(t_oid, projection={"members": 1})
        if not trip or user_id not in {str(m) for m in trip.get("members", [])}:
            return

        activity = await activity_service.log_activity(
            trip_id=t_oid,
            user_id=user_id,
            text=text,
            activity_type="system" if msg_type == "system" else "chat",
        )
        await emit_receive_message(str(t_oid), activity)
    except Exception as exc:  # noqa: BLE001
        logger.error("send_message error: %s", exc)


@sio.event
async def disconnect(sid: str):
    logger.info("Socket disconnected: sid=%s", sid)
