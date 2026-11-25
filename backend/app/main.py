import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from .api import ai, jobs, users
from .migrate import run_migrations
from .models.database import SessionLocal, settings
from .models import models  # noqa: F401  (register models before create_all)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("app")


@asynccontextmanager
async def lifespan(app: FastAPI):
    run_migrations()
    logger.info("API ready")
    yield


app = FastAPI(title="Job Scraper API", version="1.1.0", lifespan=lifespan)

origins = [origin.strip() for origin in settings.CORS_ORIGINS.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Total-Count", "X-Skip", "X-Limit"],
)

app.include_router(jobs.router)
app.include_router(users.router)
app.include_router(ai.router)


@app.get("/")
def read_root():
    return {"message": "Job Scraper API is running", "docs": "/docs"}


@app.get("/health")
def health_check():
    db_status = "ok"
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db.close()
    except Exception as exc:  # pragma: no cover - diagnostics only
        db_status = f"error: {exc}"
    return {"status": "healthy", "database": db_status}
