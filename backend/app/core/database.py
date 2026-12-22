from __future__ import annotations

import logging
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, GEOSPHERE

from app.core.config import get_settings

logger = logging.getLogger("tripper.db")

_client: Optional[AsyncIOMotorClient] = None
_database: Optional[AsyncIOMotorDatabase] = None


async def connect_db() -> AsyncIOMotorDatabase:
    """Create the shared Motor client, ping MongoDB, and ensure indexes exist."""
    global _client, _database

    settings = get_settings()
    if not settings.mongo_uri:
        raise RuntimeError("MONGO_URI is not configured")

    _client = AsyncIOMotorClient(
        settings.mongo_uri,
        serverSelectionTimeoutMS=5000,
        tz_aware=True,
    )
    _database = _client[settings.database_name]

    await _client.admin.command("ping")
    await ensure_indexes(_database)
    logger.info("MongoDB connected (database=%s)", settings.database_name)
    return _database


async def ensure_indexes(db: AsyncIOMotorDatabase) -> None:
    """Match Mongoose schema indexes so constraints stay consistent."""
    await db.users.create_index([("email", ASCENDING)], unique=True)
    await db.trips.create_index([("join_code", ASCENDING)], unique=True)
    await db.itineraryitems.create_index([("tripId", ASCENDING)])
    await db.itineraryitems.create_index([("location", GEOSPHERE)])
    await db.stopsuggestions.create_index([("tripId", ASCENDING), ("createdAt", -1)])
    await db.tripbookings.create_index([("tripId", ASCENDING), ("departure_time", ASCENDING)])
    await db.tripmedia.create_index([("tripId", ASCENDING), ("createdAt", -1)])
    await db.expenses.create_index([("tripId", ASCENDING), ("timestamp", -1)])
    await db.activities.create_index([("tripId", ASCENDING), ("createdAt", ASCENDING)])


async def close_db() -> None:
    """Cleanly close the MongoDB client on shutdown."""
    global _client, _database
    if _client is not None:
        _client.close()
    _client = None
    _database = None
    logger.info("MongoDB connection closed")


def get_db() -> AsyncIOMotorDatabase:
    """Return the active Motor database instance."""
    if _database is None:
        raise RuntimeError("Database is not initialized. Call connect_db() first.")
    return _database
