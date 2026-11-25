"""Aggregations behind the /analytics page.

The job table has no region/category columns (the sources give us free-text
locations and titles), so bucketing happens here in Python. The catalogue is
small (hundreds of rows at most), which keeps this simple and predictable.
"""

from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from ..models.models import Job
from .job_filters import (
    CATEGORY_LABELS,
    classify_category,
    classify_seniority,
    normalize_region,
    region_label,
)

SOURCE_LABELS = {
    "seek": "SEEK",
    "linkedin": "LinkedIn",
    "sjs": "Student Job Search",
}

SOURCE_COLORS = {
    "seek": "#2563eb",
    "linkedin": "#0284c7",
    "sjs": "#059669",
}

CATEGORY_COLORS = {
    "engineer": "#2563eb",
    "support": "#f59e0b",
    "test": "#8b5cf6",
    "data": "#06b6d4",
    "other": "#64748b",
}

SENIORITY_LABELS = {
    "entry": "Entry / Internship",
    "mid": "Mid-level",
    "unknown": "Not specified",
    "senior": "Senior",
}

EMPLOYMENT_LABELS = {
    "full_time": "Full-time",
    "part_time": "Part-time",
    "contract": "Contract",
    "internship": "Internship",
    "unknown": "Not specified",
}

REMOTE_LABELS = {
    "remote": "Remote",
    "hybrid": "Hybrid",
    "on_site": "On-site",
    "onsite": "On-site",
    "unknown": "Not specified",
}


def _enum_value(value) -> Optional[str]:
    if value is None:
        return None
    return str(getattr(value, "value", value))


def _share(count: int, total: int) -> float:
    return round(count / total, 4) if total else 0.0


def build_analytics(db: Session) -> Dict[str, object]:
    rows: List[Job] = db.query(Job).all()
    total = len(rows)

    source_counter: Counter = Counter()
    region_counter: Counter = Counter()
    category_counter: Counter = Counter()
    seniority_counter: Counter = Counter()
    employment_counter: Counter = Counter()
    remote_counter: Counter = Counter()
    company_counter: Counter = Counter()
    per_source_category: Dict[str, Counter] = {}
    day_counter: Counter = Counter()

    today = datetime.now(timezone.utc).date()
    window_start = today - timedelta(days=13)
    newest: Optional[datetime] = None

    for job in rows:
        source = _enum_value(job.source) or "unknown"
        source_counter[source] += 1
        per_source_category.setdefault(source, Counter())[classify_category(job.title, job.description)] += 1

        region_counter[normalize_region(job.location)] += 1
        category_counter[classify_category(job.title, job.description)] += 1
        seniority_counter[classify_seniority(job.title)] += 1

        employment = _enum_value(job.employment_type) or "unknown"
        employment_counter[employment] += 1
        remote_counter[_enum_value(job.remote_type) or "unknown"] += 1

        company = (job.company or "").strip()
        if company and company.lower() not in ("not disclosed", "unknown", "n/a"):
            company_counter[company] += 1

        stamp = job.post_time or job.created_at
        if isinstance(stamp, datetime):
            day = (stamp if stamp.tzinfo is None else stamp.astimezone(timezone.utc).replace(tzinfo=None)).date()
            if day >= window_start:
                day_counter[day.isoformat()] += 1
            if newest is None or stamp > newest:
                newest = stamp

    def pack(counter: Counter, labels: Dict[str, str], colors: Optional[Dict[str, str]] = None, limit: Optional[int] = None):
        items = []
        for key, count in counter.most_common(limit):
            item = {
                "key": key,
                "label": labels.get(key, key),
                "count": count,
                "share": _share(count, total),
            }
            if colors:
                item["color"] = colors.get(key, "#64748b")
            items.append(item)
        return items

    # Last 14 days, including empty days, so the axis stays honest.
    timeline = []
    for offset in range(14):
        day = (window_start + timedelta(days=offset)).isoformat()
        timeline.append({"date": day, "count": day_counter.get(day, 0)})

    source_items = pack(source_counter, SOURCE_LABELS, SOURCE_COLORS)
    for item in source_items:
        buckets = per_source_category.get(item["key"], Counter())
        item["categories"] = {key: buckets.get(key, 0) for key in CATEGORY_LABELS}

    regions = pack(region_counter, {key: region_label(key) for key in region_counter})
    categories = pack(category_counter, CATEGORY_LABELS, CATEGORY_COLORS)

    return {
        "total": total,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "newest_post": newest.isoformat() if newest else None,
        "sources": source_items,
        "regions": regions,
        "categories": categories,
        "seniority": pack(seniority_counter, SENIORITY_LABELS),
        "employment_types": pack(employment_counter, EMPLOYMENT_LABELS),
        "remote_types": pack(remote_counter, REMOTE_LABELS),
        "companies": [{"name": name, "count": count} for name, count in company_counter.most_common(8)],
        "timeline": timeline,
        "timeline_total": sum(item["count"] for item in timeline),
    }
