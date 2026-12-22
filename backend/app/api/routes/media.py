from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import FileResponse

from app.api.deps import get_current_user
from app.services import media_service

router = APIRouter(prefix="/trips", tags=["trip-media"])


@router.get("/{trip_id}/media")
async def get_trip_media(
    trip_id: str,
    kind: Literal["photo", "video", "document"] | None = None,
    album: str | None = None,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await media_service.list_media(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
        kind=kind,
        album=album,
    )


@router.post("/{trip_id}/media", status_code=201)
async def upload_trip_media(
    trip_id: str,
    file: UploadFile = File(...),
    kind: Literal["photo", "video", "document"] = Form(...),
    album: str = Form(default="General", max_length=60),
    current_user: dict[str, Any] = Depends(get_current_user),
):
    media = await media_service.add_media(
        trip_id=trip_id,
        requester=current_user,
        upload=file,
        kind=kind,
        album=album,
    )
    return {"media": media}


@router.get("/{trip_id}/media/{media_id}/download")
async def download_trip_media(
    trip_id: str,
    media_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    path, media = await media_service.get_media_file(
        trip_id=trip_id,
        media_id=media_id,
        requester_id=str(current_user["_id"]),
    )
    return FileResponse(
        path,
        media_type=media["mediaType"],
        filename=media["originalName"],
        headers={"X-Content-Type-Options": "nosniff"},
    )
