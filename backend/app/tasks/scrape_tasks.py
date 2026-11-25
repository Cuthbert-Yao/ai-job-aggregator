import asyncio
import logging

from .celery_config import celery_app
from ..models.database import SessionLocal
from ..services.scrape_service import refresh_jobs

logger = logging.getLogger(__name__)


@celery_app.task(name="scrape_all_jobs")
def scrape_all_jobs(keywords: str = "", location: str = "", limit: int = 25) -> dict:
    """Beat entry point: pull fresh listings from SEEK, LinkedIn and SJS."""
    db = SessionLocal()
    try:
        result = asyncio.run(
            refresh_jobs(db, keywords=keywords, location=location, limit=limit)
        )
        logger.info("scrape finished: %s", result["results"])
        return result
    finally:
        db.close()
