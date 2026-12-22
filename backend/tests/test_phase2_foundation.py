from __future__ import annotations

from datetime import datetime, timezone

import httpx
import pytest
from bson import ObjectId

from app.core.config import Settings
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.core.serializers import format_js_iso, serialize_doc, serialize_user
from app.main import create_app


def test_format_js_iso_matches_javascript():
    dt = datetime(2026, 12, 21, 9, 37, 55, 123456, tzinfo=timezone.utc)
    assert format_js_iso(dt) == "2026-12-21T09:37:55.123Z"


def test_serialize_user_strips_password():
    oid = ObjectId()
    user = {
        "_id": oid,
        "username": "Aarav",
        "email": "aarav@example.com",
        "password": "secret-hashed-value",
        "profilePic": None,
        "trips": [],
    }
    serialized = serialize_user(user)
    assert serialized is not None
    assert serialized["_id"] == str(oid)
    assert "password" not in serialized

    compact = serialize_user(user, include_full=False)
    assert compact == {"_id": str(oid), "username": "Aarav", "profilePic": None}


def test_serialize_doc_nested_object_ids():
    oid = ObjectId()
    doc = {"_id": oid, "refs": [oid], "meta": {"owner": oid}}
    out = serialize_doc(doc)
    assert out["_id"] == str(oid)
    assert out["refs"] == [str(oid)]
    assert out["meta"]["owner"] == str(oid)


def test_password_hash_and_verify():
    hashed = hash_password("Tripper123!")
    assert hashed != "Tripper123!"
    assert verify_password("Tripper123!", hashed) is True
    assert verify_password("wrong-pass", hashed) is False


def test_jwt_roundtrip(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret-key-for-unit-tests-32-bytes")
    from app.core import config

    config.get_settings.cache_clear()
    try:
        token = create_access_token("507f1f77bcf86cd799439011")
        decoded = decode_access_token(token)
        assert decoded["id"] == "507f1f77bcf86cd799439011"
    finally:
        config.get_settings.cache_clear()


def test_settings_allowed_origins_and_db_name():
    s = Settings(
        mongo_uri="mongodb+srv://u:p@cluster.mongodb.net/my-tripper?retryWrites=true",
        client_url="https://tripper.vercel.app/, http://localhost:3000",
    )
    assert s.database_name == "my-tripper"
    assert "https://tripper.vercel.app" in s.allowed_origins
    assert "http://localhost:5173" in s.allowed_origins


@pytest.mark.asyncio
async def test_error_response_uses_message_key():
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/")
        assert res.status_code == 200
        assert res.json() == {"message": "API is running..."}

        # Missing Bearer token returns {"message": "..."} (not {"detail": "..."})
        unauth = await client.post("/api/users/join", json={"join_code": "ABC123"})
        assert unauth.status_code == 401
        assert "message" in unauth.json()
        assert "detail" not in unauth.json()

        # Validation error returns {"message": "..."} with HTTP 400
        bad_req = await client.post("/api/auth/register", json={"username": "onlyname"})
        assert bad_req.status_code == 400
        assert "message" in bad_req.json()
        assert "detail" not in bad_req.json()
