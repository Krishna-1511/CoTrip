from __future__ import annotations

from fastapi import APIRouter, status

from app.schemas.auth import GoogleLoginRequest, LoginRequest, RegisterRequest
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest):
    return await auth_service.register_user(
        username=payload.username,
        email=payload.email,
        password=payload.password,
    )


@router.post("/login")
async def login(payload: LoginRequest):
    return await auth_service.login_user(
        email=payload.email,
        password=payload.password,
    )


@router.post("/google")
async def google_login(payload: GoogleLoginRequest):
    return await auth_service.google_login_user(id_token=payload.idToken)
