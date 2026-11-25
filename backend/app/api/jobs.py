import logging
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, or_
from sqlalchemy.orm import Session

from ..models.database import get_db
from ..models.models import Job as JobModel
from ..models.schemas import EmploymentType, Job, JobSource, JobStats, RemoteType
from ..services import analytics_service, scrape_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/jobs", tags=["jobs"])

LIVE_SOURCES = ["seek", "linkedin", "sjs"]

SORTABLE = {
    "created_at": JobModel.created_at,
    "post_time": JobModel.post_time,
    "title": JobModel.title,
    "company": JobModel.company,
    "location": JobModel.location,
}


@router.get("/stats/summary", response_model=JobStats)
def get_job_stats(db: Session = Depends(get_db)):
    """Declared before /{job_id} so the literal path always wins."""
    total_jobs = db.query(func.count(JobModel.id)).scalar() or 0

    week_ago = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=7)
    posted_at = func.coalesce(JobModel.post_time, JobModel.created_at)
    new_jobs_this_week = (
        db.query(func.count(JobModel.id)).filter(posted_at >= week_ago).scalar() or 0
    )

    rows = db.query(JobModel.source, func.count(JobModel.id)).group_by(JobModel.source).all()
    by_source = {}
    for source, count in rows:
        key = getattr(source, "value", source)
        if key:
            by_source[str(key)] = count

    return JobStats(
        total_jobs=total_jobs,
        new_jobs_this_week=new_jobs_this_week,
        platforms=len(by_source),
        by_source=by_source,
    )


@router.get("/stats/analytics")
def get_job_analytics(db: Session = Depends(get_db)):
    """Distributions for the /analytics dashboard (platform, region, role type)."""
    return analytics_service.build_analytics(db)


@router.get("", response_model=List[Job])
def get_jobs(
    response: Response,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, max_length=120),
    location: Optional[str] = Query(None, max_length=120),
    source: Optional[JobSource] = None,
    employment_type: Optional[EmploymentType] = None,
    remote_type: Optional[RemoteType] = None,
    sort_by: str = Query("post_time", pattern="^(created_at|post_time|title|company|location)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
):
    query = db.query(JobModel)

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                JobModel.title.ilike(term),
                JobModel.company.ilike(term),
                JobModel.location.ilike(term),
                JobModel.description.ilike(term),
            )
        )

    if location:
        query = query.filter(JobModel.location.ilike(f"%{location.strip()}%"))
    if source is not None:
        query = query.filter(JobModel.source == source)
    if employment_type is not None:
        query = query.filter(JobModel.employment_type == employment_type)
    if remote_type is not None:
        query = query.filter(JobModel.remote_type == remote_type)

    total = query.count()

    column = SORTABLE[sort_by]
    query = query.order_by(desc(column) if order == "desc" else column.asc(), JobModel.id.desc())

    jobs = query.offset(skip).limit(limit).all()
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Skip"] = str(skip)
    response.headers["X-Limit"] = str(limit)
    return jobs


class RefreshRequest(BaseModel):
    sources: Optional[List[str]] = Field(default=None, description="seek / linkedin / sjs; empty means all")
    keywords: str = Field(default="", max_length=120)
    location: str = Field(default="", max_length=120)
    limit: int = Field(default=25, ge=1, le=50)


@router.get("/sources")
def get_sources(db: Session = Depends(get_db)):
    """Which sources exist in the database and how much each contributed."""
    return {
        "available": LIVE_SOURCES,
        "counts": scrape_service.source_summary(db),
    }


@router.post("/refresh")
async def refresh_jobs(payload: RefreshRequest, db: Session = Depends(get_db)):
    """Fetch live jobs from the real sites. Slow by design (it hits them)."""
    unknown = [name for name in (payload.sources or []) if name not in LIVE_SOURCES]
    if unknown:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "unknown_source",
                "message": f"Unsupported source: {', '.join(unknown)} (available: {', '.join(LIVE_SOURCES)})",
            },
        )
    return await scrape_service.refresh_jobs(
        db,
        sources=payload.sources,
        keywords=payload.keywords.strip(),
        location=payload.location.strip(),
        limit=payload.limit,
    )


@router.get("/{job_id}", response_model=Job)
def get_job(job_id: int, db: Session = Depends(get_db)):
    job = db.query(JobModel).filter(JobModel.id == job_id).first()
    if not job:
        raise HTTPException(
            status_code=404,
            detail={"code": "job_not_found", "message": f"Job {job_id} not found"},
        )
    return job
