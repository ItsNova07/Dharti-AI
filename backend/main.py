from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

import member3
from auth import require_role
from config import get_settings
from database import Db
from errors import install_error_handlers
from routers import billing, bookings, callbacks, farmers, machines, people, reports, schedules
from routers import field_jobs, field_reports, field_operations

app = FastAPI(title="Krishora AI")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in get_settings().frontend_origin.split(',') if origin.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)
install_error_handlers(app)

api = APIRouter(prefix="/api")


@api.get("/health", tags=["health"])
def health(db: Db):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return JSONResponse({"status": "unavailable", "database": "down"}, 503)
    return {"status": "ok", "database": "up"}


for module in (bookings, callbacks, farmers, machines, people, schedules, billing, reports, field_jobs, field_reports, field_operations):
    api.include_router(module.router)

# Member 3's own routes have no user sign-in, so it is added here.
api.include_router(
    member3.router,
    tags=["member3"],
    dependencies=[Depends(require_role("owner", "staff"))],
)
# Sign-in replaces the shared key that member3.py asks for when it runs alone.
app.dependency_overrides[member3.authorize] = lambda: None

app.include_router(api)
