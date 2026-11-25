"""SEEK New Zealand - real search API used by seek.co.nz itself.

``www.seek.co.nz/api/...`` now 308-redirects to ``nz.seek.com``; the JSON body
is identical. No authentication is involved, but requests need a browser-ish
User-Agent and a couple of SEEK headers to avoid the bot wall.
"""

import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

from ..models.schemas import EmploymentType, JobCreate, JobSource, RemoteType
from .base_scraper import BaseScraper, ScraperError, TIMEOUT

logger = logging.getLogger(__name__)

SEARCH_URL = "https://nz.seek.com/api/jobsearch/v5/search"
JOB_URL = "https://nz.seek.com/job/{job_id}"

SEEK_HEADERS = {
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://nz.seek.com/",
    "Origin": "https://nz.seek.com",
    "x-seek-site": "NZ-Main",
}

# Words we promote into the skills column when they show up in a job ad.
SKILL_HINTS = [
    "Python", "Java", "JavaScript", "TypeScript", "React", "Vue", "Angular",
    "Node.js", "C#", ".NET", "PHP", "Ruby", "Go", "Rust", "SQL", "PostgreSQL",
    "MySQL", "MongoDB", "AWS", "Azure", "GCP", "Docker", "Kubernetes",
    "Terraform", "Git", "CI/CD", "REST", "GraphQL", "Spring", "Django",
    "Flask", "Laravel", "WordPress", "Salesforce", "Excel", "Power BI",
]

WORK_TYPE_MAP = {
    "full time": EmploymentType.FULL_TIME,
    "part time": EmploymentType.PART_TIME,
    "contract/temp": EmploymentType.CONTRACT,
    "contract": EmploymentType.CONTRACT,
    "casual": EmploymentType.PART_TIME,
    "internship": EmploymentType.INTERNSHIP,
}


def _employment_type(work_types: Optional[List[str]]) -> Optional[EmploymentType]:
    for raw in work_types or []:
        mapped = WORK_TYPE_MAP.get(str(raw).strip().lower())
        if mapped:
            return mapped
    return None


def _remote_type(arrangements: Any) -> Optional[RemoteType]:
    labels: List[str] = []
    if isinstance(arrangements, dict):
        for item in arrangements.get("data") or []:
            label = item.get("label")
            if isinstance(label, dict) and label.get("text"):
                labels.append(str(label["text"]).lower())
        if arrangements.get("displayText"):
            labels.append(str(arrangements["displayText"]).lower())
    for label in labels:
        if "remote" in label:
            return RemoteType.REMOTE
        if "hybrid" in label:
            return RemoteType.HYBRID
        if "on-site" in label or "onsite" in label:
            return RemoteType.ON_SITE
    return None


def _parse_date(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def _skills(job: Dict[str, Any]) -> List[str]:
    blob = " ".join(
        [
            str(job.get("title") or ""),
            str(job.get("teaser") or ""),
            " ".join(str(item) for item in job.get("bulletPoints") or []),
        ]
    )
    found: List[str] = []
    for skill in SKILL_HINTS:
        pattern = r"(?<![A-Za-z0-9])" + re.escape(skill) + r"(?![A-Za-z0-9])"
        if re.search(pattern, blob, re.IGNORECASE) and skill not in found:
            found.append(skill)

    for item in job.get("classifications") or []:
        sub = (item.get("subclassification") or {}).get("description")
        if sub and len(found) < 8:
            tag = str(sub).split("/")[-1].strip()
            if tag and tag not in found:
                found.append(tag)
    return found[:8]


class SeekScraper(BaseScraper):
    source = "seek"
    label = "SEEK NZ"

    async def scrape(
        self, keywords: str = "", location: str = "", limit: int = 30
    ) -> List[JobCreate]:
        page_size = max(1, min(limit, 50))
        params: Dict[str, Any] = {
            "siteKey": "NZ-Main",
            "sourcesystem": "houston",
            "page": 1,
            "pagesize": page_size,
        }
        if keywords:
            params["keywords"] = keywords
        if location:
            params["where"] = location

        async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
            response = await self._get(client, SEARCH_URL, headers=SEEK_HEADERS, params=params)

        if response.status_code >= 400:
            raise ScraperError(self.source, f"SEEK returned HTTP {response.status_code}")
        try:
            payload = response.json()
        except ValueError as exc:
            raise ScraperError(self.source, f"SEEK did not return JSON: {exc}") from exc

        rows = payload.get("data") or []
        if not rows:
            logger.warning("SEEK returned no jobs for keywords=%r location=%r", keywords, location)
            return []

        jobs: List[JobCreate] = []
        for row in rows:
            title = (row.get("title") or "").strip()
            job_id = str(row.get("id") or "").strip()
            if not title or not job_id:
                continue

            advertiser = row.get("advertiser") or {}
            company = (row.get("companyName") or advertiser.get("description") or "Unknown").strip()
            locations = row.get("locations") or []
            place = (locations[0].get("label") if locations else "") or "New Zealand"

            bullets = [str(item) for item in row.get("bulletPoints") or []]
            description_parts = [row.get("teaser") or ""]
            if bullets:
                description_parts.append("· " + "\n· ".join(bullets))

            jobs.append(
                JobCreate(
                    title=title,
                    company=company,
                    location=str(place),
                    salary=(row.get("salaryLabel") or "").strip() or None,
                    employment_type=_employment_type(row.get("workTypes")),
                    remote_type=_remote_type(row.get("workArrangements")),
                    source=JobSource.SEEK,
                    post_time=_parse_date(row.get("listingDate")),
                    apply_link=JOB_URL.format(job_id=job_id),
                    description="\n\n".join(part for part in description_parts if part).strip() or None,
                    skills=_skills(row),
                )
            )

        logger.info("SEEK: parsed %s live jobs", len(jobs))
        return jobs
