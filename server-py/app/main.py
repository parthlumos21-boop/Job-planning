from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import engine, get_db
from app.db.base import Base
import app.models  # noqa: F401 - register all ORM models before create_all
from app.api.v1.auth import router as auth_router
from app.api.v1.departments import router as departments_router
from app.api.v1.users import router as users_router
from app.api.v1.clients import router as clients_router
from app.api.v1.jobs import router as jobs_router
from app.api.v1.export import router as export_router
from app.api.v1.job_execution import router as execution_router
from app.api.v1.job_monitoring import router as monitoring_router
from app.api.v1.job_analytics import router as analytics_router, overdue_analytics_router
from app.api.v1.job_handover import router as handover_router
from app.api.v1.admin_dashboard import router as admin_dashboard_router
from app.api.v1.marketing_tasks import router as marketing_tasks_router
from app.api.v1.planning import router as planning_router
from app.api.v1.job_numbers import router as job_numbers_router
from app.api.v1.warehouse import router as warehouse_router
from app.api.v1.warehouse_workflow import router as warehouse_workflow_router
from app.api.v1.material_management import router as material_management_router
from app.api.v1.wm import router as wm_router
from fastapi.staticfiles import StaticFiles
import os

@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await conn.execute(
                text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS client_status VARCHAR(50) DEFAULT ''")
            )
    except Exception as exc:
        print(
            "[STARTUP ERROR] Could not connect to PostgreSQL database. "
            "Verify PostgreSQL is running on the host/port configured in server-py/.env.\n"
            f"Details: {exc}",
            flush=True,
        )
        raise
    yield

app = FastAPI(
    title="Job Planning & Tracking Register API",
    description="Python FastAPI + PostgreSQL backend for Job Planning & Tracking Register",
    version="2.0.0",
    lifespan=lifespan
)

# Static Files for Uploads
uploads_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "uploads")
os.makedirs(uploads_path, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_path), name="uploads")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Routers under /api
app.include_router(auth_router, prefix="/api")
app.include_router(departments_router, prefix="/api")
app.include_router(users_router, prefix="/api")
app.include_router(clients_router, prefix="/api")
app.include_router(jobs_router, prefix="/api")
app.include_router(handover_router, prefix="/api")
app.include_router(export_router, prefix="/api")
app.include_router(execution_router, prefix="/api")
app.include_router(monitoring_router, prefix="/api")
app.include_router(analytics_router, prefix="/api")
app.include_router(overdue_analytics_router, prefix="/api")
app.include_router(admin_dashboard_router, prefix="/api")
app.include_router(marketing_tasks_router, prefix="/api")
app.include_router(planning_router, prefix="/api")
app.include_router(job_numbers_router, prefix="/api")
app.include_router(warehouse_router, prefix="/api")
app.include_router(warehouse_workflow_router, prefix="/api")
app.include_router(material_management_router, prefix="/api")
app.include_router(wm_router, prefix="/api")

@app.get("/api/health")
async def health_check(db: AsyncSession = Depends(get_db)):
    try:
        await db.execute(text("SELECT 1"))
        return {
            "ok": True,
            "name": "Job Planning & Tracking Register API (FastAPI)",
            "db": "connected"
        }
    except Exception as exc:
        return JSONResponse(
            status_code=503,
            content={
                "ok": False,
                "name": "Job Planning & Tracking Register API (FastAPI)",
                "db": "disconnected",
                "error": str(exc)
            }
        )

@app.get("/")
async def root():
    return {
        "message": "Job Planning & Tracking Register API is running",
        "docs": "/docs"
    }
