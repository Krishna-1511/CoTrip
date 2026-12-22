from __future__ import annotations

from contextlib import asynccontextmanager

import socketio
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import (
    activities,
    ai,
    auth,
    bookings,
    expenses,
    itinerary,
    ledger,
    media,
    payments,
    travel,
    trips,
    users,
)
from app.core.config import get_settings
from app.core.database import close_db, connect_db
from app.core.exceptions import register_exception_handlers
from app.realtime.socket_server import sio


@asynccontextmanager
async def lifespan(_: FastAPI):
    await connect_db()
    try:
        yield
    finally:
        await close_db()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Tripper API",
        version="2.0.0",
        lifespan=lifespan,
    )

    register_exception_handlers(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def limit_request_body_size(request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                body_limit = settings.max_body_bytes
                is_media_upload = (
                    request.method == "POST"
                    and request.url.path.startswith("/api/trips/")
                    and request.url.path.endswith("/media")
                )
                if is_media_upload:
                    body_limit = settings.trip_media_max_file_bytes + 64 * 1024
                if int(content_length) > body_limit:
                    return JSONResponse(
                        status_code=413,
                        content={
                            "message": "Uploaded file is too large for this request."
                            if is_media_upload
                            else "Image is too large. Please choose a smaller file."
                        },
                    )
            except ValueError:
                pass
        return await call_next(request)

    @app.get("/")
    async def health_check():
        return {"message": "API is running..."}

    app.include_router(auth.router, prefix="/api")
    app.include_router(users.router, prefix="/api")
    app.include_router(trips.router, prefix="/api")
    app.include_router(bookings.router, prefix="/api")
    app.include_router(media.router, prefix="/api")
    app.include_router(travel.router, prefix="/api")
    app.include_router(expenses.router, prefix="/api")
    app.include_router(payments.router, prefix="/api")
    app.include_router(ledger.router, prefix="/api")
    app.include_router(activities.router, prefix="/api")
    app.include_router(itinerary.router, prefix="/api")
    app.include_router(ai.router, prefix="/api")

    return app


app = create_app()
# Combined ASGI app: serves both FastAPI REST (/api/*) and Socket.IO (/socket.io/*) on port 5000.
asgi_app = socketio.ASGIApp(sio, other_asgi_app=app)
