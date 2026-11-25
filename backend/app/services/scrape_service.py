"""Run the live scrapers and persist what they return."""

import logging
from typing import Dict, List

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models.models import Job
from ..models.schemas import JobSource
from ..scrapers.base_scraper import ScraperError
from ..scrapers.linkedin_scraper import LinkedInScraper
from ..scrapers.seek_scraper import SeekScraper
from ..scrapers.sjs_scraper import SjsScraper
from .job_filters import is_junior_friendly
from .job_service import upsert_job

logger = logging.getLogger(__name__)

SCRAPERS = {
    JobSource.SEEK.value: SeekScraper,
    JobSource.LINKEDIN.value: LinkedInScraper,
    JobSource.SJS.value: SjsScraper,
}

DEFAULT_LIMIT = 25


async def refresh_jobs(
    db: Session,
    sources: List[str] | None = None,
    keywords: str = "",
    location: str = "",
    limit: int = DEFAULT_LIMIT,
) -> Dict[str, object]:
    """Fetch each requested source once. A failing source never hides the others."""
    requested = sources or list(SCRAPERS.keys())
    results = {}

    for name in requested:
        scraper_cls = SCRAPERS.get(name)
        if scraper_cls is None:
            results[name] = {"ok": False, "error": "Source not implemented yet", "fetched": 0, "inserted": 0, "skipped": 0}
            continue

        scraper = scraper_cls()
        entry = {"ok": False, "error": None, "fetched": 0, "inserted": 0, "skipped": 0, "filtered": 0}
        try:
            jobs = await scraper.scrape(keywords=keywords, location=location, limit=limit)
        except ScraperError as exc:
            logger.warning("scraper %s failed: %s", name, exc.message)
            entry["error"] = exc.message
            results[name] = entry
            continue
        except Exception as exc:  # noqa: BLE001 - report, do not crash the request
            logger.exception("scraper %s crashed", name)
            entry["error"] = f"{type(exc).__name__}: {exc}"
            results[name] = entry
            continue

        entry["fetched"] = len(jobs)
        filtered = 0
        for job in jobs:
            # SEEK/LinkedIn return plenty of senior roles; the catalogue is junior-only.
            if not is_junior_friendly(job.title):
                filtered += 1
                continue
            try:
                created = upsert_job(db, job)
                if created is None:
                    entry["skipped"] += 1
                else:
                    entry["inserted"] += 1
            except Exception:  # noqa: BLE001
                logger.exception("failed to store job %s", job.apply_link)
                db.rollback()
        entry["filtered"] = filtered
        db.commit()
        entry["ok"] = True
        results[name] = entry

    return {"results": results, "total": db.query(Job).count()}


def source_summary(db: Session) -> List[Dict[str, object]]:
    rows = (
        db.query(Job.source, func.count(Job.id), func.max(Job.created_at))
        .group_by(Job.source)
        .all()
    )
    return [
        {"source": getattr(source, "value", source), "count": count, "last_seen": last.isoformat() if last else None}
        for source, count, last in rows
    ]
