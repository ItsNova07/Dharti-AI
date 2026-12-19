from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException


class ApiError(Exception):
    def __init__(
        self, status: int, code: str, message: str, fields: list[str] | None = None
    ):
        self.status = status
        self.code = code
        self.message = message
        self.fields = fields or []


def _body(code: str, message: str, fields: list[str]) -> dict:
    return {"error": {"code": code, "message": message, "fields": fields}}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(_: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(_body(exc.code, exc.message, exc.fields), exc.status)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        # Raised by member3.py and by FastAPI itself, for example on unknown routes.
        return JSONResponse(
            _body(f"HTTP_{exc.status_code}", str(exc.detail), []),
            exc.status_code,
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        problems = exc.errors()
        fields = [".".join(str(p) for p in e["loc"][1:]) for e in problems]
        message = "; ".join(
            f"{name or 'body'}: {e['msg']}" for name, e in zip(fields, problems)
        )
        return JSONResponse(
            _body("INVALID_REQUEST", message, [f for f in fields if f]), 422
        )
