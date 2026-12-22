from __future__ import annotations

import logging
import re
import uuid
from pathlib import Path
from typing import Any

from fastapi import UploadFile
from pymongo.errors import PyMongoError

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, to_object_id
from app.integrations.media_storage import media_storage
from app.repositories import media_repository
from app.services.itinerary_service import ensure_trip_member

logger = logging.getLogger("tripper.media")

FILE_FORMATS: dict[str, tuple[str, str]] = {
    ".jpg": ("image/jpeg", "photo"),
    ".jpeg": ("image/jpeg", "photo"),
    ".png": ("image/png", "photo"),
    ".webp": ("image/webp", "photo"),
    ".gif": ("image/gif", "photo"),
    ".mp4": ("video/mp4", "video"),
    ".webm": ("video/webm", "video"),
    ".pdf": ("application/pdf", "document"),
}
SIGNATURES: dict[str, tuple[bytes, int]] = {
    "image/jpeg": (b"\xff\xd8\xff", 0),
    "image/png": (b"\x89PNG\r\n\x1a\n", 0),
    "image/webp": (b"WEBP", 8),
    "image/gif": (b"GIF8", 0),
    "video/mp4": (b"ftyp", 4),
    "video/webm": (b"\x1a\x45\xdf\xa3", 0),
    "application/pdf": (b"%PDF-", 0),
}
SAFE_FILENAME_RE = re.compile(r"[\x00-\x1f\x7f]")
ALLOWED_KINDS = {"photo", "video", "document"}


def _sanitize_filename(filename: str | None) -> str:
    clean = Path((filename or "upload").replace("\\", "/")).name
    clean = SAFE_FILENAME_RE.sub("", clean).strip()
    return clean[:180] or "upload"


def _validate_file_format(filename: str, content_type: str | None, header: bytes) -> tuple[str, str]:
    extension = Path(filename).suffix.lower()
    expected = FILE_FORMATS.get(extension)
    if expected is None:
        raise AppError(400, "Unsupported file type. Upload an image, MP4/WebM video, or PDF.")
    media_type, kind = expected
    signature, offset = SIGNATURES[media_type]
    if header[offset : offset + len(signature)] != signature:
        raise AppError(400, "The file content does not match its filename type.")
    supplied_type = (content_type or "").split(";", 1)[0].strip().lower()
    if supplied_type and supplied_type not in {media_type, "application/octet-stream"}:
        raise AppError(400, "The file content type does not match its file type.")
    return media_type, kind


def _validate_kind(requested_kind: str, detected_kind: str) -> None:
    if requested_kind not in ALLOWED_KINDS:
        raise AppError(400, "Media kind must be photo, video, or document.")
    if requested_kind == "video" and detected_kind != "video":
        raise AppError(400, "Choose an MP4 or WebM file for video uploads.")
    if requested_kind == "photo" and detected_kind != "photo":
        raise AppError(400, "Choose a supported image file for photo uploads.")
    if requested_kind == "document" and detected_kind == "video":
        raise AppError(400, "Video files cannot be uploaded to the documents area.")


async def list_media(
    *,
    trip_id: str,
    requester_id: str,
    kind: str | None = None,
    album: str | None = None,
) -> dict[str, Any]:
    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        raise AppError(400, "Invalid tripId")
    await ensure_trip_member(trip_id, requester_id)
    if kind is not None and kind not in ALLOWED_KINDS:
        raise AppError(400, "Media kind must be photo, video, or document.")
    items = await media_repository.find_for_trip(trip_oid, kind=kind, album=album)
    return {
        "configured": media_storage.is_configured(),
        "maxFileSizeBytes": get_settings().trip_media_max_file_bytes,
        "items": serialize_doc(items),
        "message": (
            "Local trip media storage is configured; Drive/Photos OAuth is not connected."
            if media_storage.is_configured()
            else "Trip media storage is not configured. Set TRIP_MEDIA_STORAGE_PATH on the backend."
        ),
    }


async def add_media(
    *,
    trip_id: str,
    requester: dict[str, Any],
    upload: UploadFile,
    kind: str,
    album: str,
) -> dict[str, Any]:
    trip_oid = to_object_id(trip_id)
    user_oid = to_object_id(requester.get("_id"))
    if trip_oid is None or user_oid is None:
        raise AppError(400, "Invalid tripId or userId")
    trip = await ensure_trip_member(trip_id, str(user_oid))
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. New media uploads are locked.")
    if not media_storage.is_configured():
        raise AppError(503, "Trip media storage is not configured on the backend.")

    clean_album = album.strip()
    if not clean_album or len(clean_album) > 60:
        raise AppError(400, "Album name must be between 1 and 60 characters.")

    original_name = _sanitize_filename(upload.filename)
    first_chunk = await upload.read(16)
    media_type, detected_kind = _validate_file_format(
        original_name,
        upload.content_type,
        first_chunk,
    )
    _validate_kind(kind, detected_kind)

    max_bytes = get_settings().trip_media_max_file_bytes
    media_id = uuid.uuid4().hex
    storage_key = f"{trip_oid}/{media_id}{Path(original_name).suffix.lower()}"
    try:
        destination = media_storage.ensure_parent(storage_key)
    except (OSError, RuntimeError, ValueError) as exc:
        logger.error("Trip media storage could not be prepared: %s", exc)
        raise AppError(503, "Trip media storage is unavailable.") from exc

    temporary_path = destination.with_name(f".{destination.name}.uploading")
    total_bytes = 0
    persisted = False
    try:
        with temporary_path.open("wb") as file_handle:
            chunk = first_chunk
            while chunk:
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise AppError(413, "File exceeds the configured upload size limit.")
                file_handle.write(chunk)
                chunk = await upload.read(64 * 1024)
        if total_bytes == 0:
            raise AppError(400, "The uploaded file is empty.")
        temporary_path.replace(destination)
        persisted = True
        document = {
            "tripId": trip_oid,
            "uploaderId": user_oid,
            "uploaderName": str(requester.get("username") or "Trip member"),
            "kind": kind,
            "album": clean_album,
            "originalName": original_name,
            "mediaType": media_type,
            "sizeBytes": total_bytes,
            "storageKey": storage_key,
        }
        try:
            created = await media_repository.create_media(document)
        except PyMongoError as exc:
            media_storage.delete(storage_key)
            persisted = False
            raise AppError(503, "Media metadata could not be saved; upload was cancelled.") from exc
        return serialize_doc(created)
    except AppError:
        raise
    except OSError as exc:
        logger.error("Trip media file operation failed: %s", exc)
        raise AppError(503, "Trip media storage could not complete the upload.") from exc
    finally:
        try:
            if temporary_path.exists():
                temporary_path.unlink()
            if persisted is False and destination.exists():
                destination.unlink()
        except OSError as exc:
            logger.error("Trip media temporary file cleanup failed: %s", exc)
            raise AppError(503, "Temporary media cleanup failed; contact an administrator.") from exc


async def get_media_file(
    *,
    trip_id: str,
    media_id: str,
    requester_id: str,
) -> tuple[Path, dict[str, Any]]:
    trip_oid = to_object_id(trip_id)
    media_oid = to_object_id(media_id)
    if trip_oid is None or media_oid is None:
        raise AppError(400, "Invalid tripId or mediaId")
    await ensure_trip_member(trip_id, requester_id)
    media = await media_repository.find_by_id(media_oid)
    if not media or media.get("tripId") != trip_oid:
        raise AppError(404, "Media not found")
    if not media_storage.is_configured():
        raise AppError(503, "Trip media storage is not configured on the backend.")
    try:
        path = media_storage.path_for_key(str(media["storageKey"]))
    except (OSError, RuntimeError, ValueError, KeyError) as exc:
        logger.error("Trip media storage could not resolve a stored object: %s", exc)
        raise AppError(503, "Trip media storage is unavailable.") from exc
    if not path.is_file():
        raise AppError(404, "Media file is no longer available.")
    return path, serialize_doc(media)
