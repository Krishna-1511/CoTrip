from __future__ import annotations

import pytest
import socketio

from app.main import asgi_app
from app.realtime import socket_server


def test_asgi_app_wraps_fastapi_with_socketio():
    assert isinstance(asgi_app, socketio.ASGIApp)


@pytest.mark.asyncio
async def test_realtime_event_emitters_contract(monkeypatch):
    emitted: list[tuple[str, object, str | None]] = []

    async def fake_emit(event, data=None, room=None, **_kwargs):
        emitted.append((event, data, room))

    monkeypatch.setattr(socket_server.sio, "emit", fake_emit)

    trip_id = "507f1f77bcf86cd799439011"
    user_id = "507f1f77bcf86cd799439022"
    activity = {"_id": "a1", "text": "Hello", "type": "chat"}

    await socket_server.emit_budget_updated(trip_id, {"message": "Updated"})
    await socket_server.emit_trip_members_updated(trip_id)
    await socket_server.emit_trip_ended(trip_id)
    await socket_server.emit_receive_message(trip_id, activity)
    await socket_server.emit_user_kicked(trip_id, user_id)
    await socket_server.emit_itinerary_updated(trip_id)

    event_names = [item[0] for item in emitted]
    assert event_names == [
        "budget_updated",
        "trip_members_updated",
        "trip_ended",
        "receive_message",
        "user_kicked",
        "itinerary_updated",
    ]
    assert all(item[2] == trip_id for item in emitted)
    assert emitted[4][1] == {"userId": user_id}


@pytest.mark.asyncio
async def test_socket_connect_rejects_missing_token():
    with pytest.raises(socketio.exceptions.ConnectionRefusedError):
        await socket_server.connect("sid-1", {}, auth={})
