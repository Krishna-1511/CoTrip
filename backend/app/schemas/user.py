from __future__ import annotations

from pydantic import BaseModel, Field


class JoinTripRequest(BaseModel):
    join_code: str = Field(..., min_length=1)


class UpdateProfilePictureRequest(BaseModel):
    profilePic: str = Field(..., min_length=1)
