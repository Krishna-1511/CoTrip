from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class AppError(Exception):
    """Domain/HTTP error serialized as `{"message": "..."}` to match existing API contract."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def register_exception_handlers(app: FastAPI) -> None:
    """Ensure every error response uses `{"message": "..."}` instead of FastAPI's `detail`."""

    @app.exception_handler(AppError)
    async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"message": exc.message},
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
        return JSONResponse(
            status_code=exc.status_code,
            content={"message": detail},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        first_error = exc.errors()[0] if exc.errors() else None
        if first_error:
            loc = ".".join(str(part) for part in first_error.get("loc", []) if part != "body")
            msg = first_error.get("msg", "Invalid request")
            message = f"{loc}: {msg}" if loc else msg
        else:
            message = "Invalid request payload"
        return JSONResponse(
            status_code=400,
            content={"message": message},
        )
