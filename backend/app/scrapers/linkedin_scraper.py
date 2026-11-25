"""LinkedIn New Zealand - the public "guest" job endpoints.

These are the same HTML fragments the logged-out jobs page loads, so no
account or API key is needed. LinkedIn rate-limits aggressively, therefore we
parse the list first and only fetch detail pages for a handful of entries.
"""

import logging
import re
from datetime import datetime, timezone
from typing import List, Optional

import httpx
from bs4 import BeautifulSoup

from ..models.schemas import EmploymentType, JobCreate, JobSource, RemoteType
from .base_scraper import BaseScraper, ScraperError, TIMEOUT, polite_pause

logger = logging.getLogger(__name__)

SEARCH_URL = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
DETAIL_URL = "https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{job_id}"
JOB_URL = "https://www.linkedin.com/jobs/view/{job_id}"

LI_HEADERS = {
    "Accept": "text/html,application/xhtml+xml",
    "Referer": "https://www.linkedin.com/jobs/search",
    "x-requested-with": "XMLHttpRequest",
}

MAX_DETAILS = 8

EMPLOYMENT_MAP = {
    "full-time": EmploymentType.FULL_TIME,
    "part-time": EmploymentType.PART_TIME,
    "contract": EmploymentType.CONTRACT,
    "temporary": EmploymentType.CONTRACT,
    "internship": EmploymentType.INTERNSHIP,
}


def _parse_employment(text: Optional[str]) -> Optional[EmploymentType]:
    if not text:
        return None
    return EMPLOYMENT_MAP.get(text.strip().lower())


def _parse_remote(*texts: Optional[str]) -> Optional[RemoteType]:
    blob = " ".join(text or "" for text in texts).lower()
    if "remote" in blob:
        return RemoteType.REMOTE
    if "hybrid" in blob:
        return RemoteType.HYBRID
    if "on-site" in blob or "onsite" in blob:
        return RemoteType.ON_SITE
    return None


def _parse_date(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def _clean(text: Optional[str]) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


class LinkedInScraper(BaseScraper):
    source = "linkedin"
    label = "LinkedIn NZ"

    async def scrape(
        self, keywords: str = "", location: str = "", limit: int = 30
    ) -> List[JobCreate]:
        params = {
            "keywords": keywords or "software developer",
            "location": location or "New Zealand",
            "start": 0,
        }

        async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
            response = await self._get(client, SEARCH_URL, headers=LI_HEADERS, params=params)
            if response.status_code == 429:
                raise ScraperError(self.source, "LinkedIn rate limited (429), please try again later")
            if response.status_code >= 400:
                raise ScraperError(self.source, f"LinkedIn returned HTTP {response.status_code}")

            soup = BeautifulSoup(response.text, "lxml")
            cards = soup.select("[data-entity-urn]")
            if not cards:
                raise ScraperError(self.source, "Page structure changed, no job cards parsed")

            parsed = []
            for card in cards:
                urn = card.get("data-entity-urn") or ""
                match = re.search(r"jobPosting:(\d+)", urn)
                if not match:
                    continue
                job_id = match.group(1)
                title = _clean(card.select_one(".base-search-card__title").get_text() if card.select_one(".base-search-card__title") else "")
                company_el = card.select_one(".base-search-card__subtitle")
                company = _clean(company_el.get_text() if company_el else "")
                place_el = card.select_one(".job-search-card__location")
                place = _clean(place_el.get_text() if place_el else "") or "New Zealand"
                time_el = card.select_one("time")
                posted = _parse_date(time_el.get("datetime") if time_el else None)
                if not title:
                    continue
                parsed.append(
                    {
                        "job_id": job_id,
                        "title": title,
                        "company": company or "Unknown",
                        "location": place,
                        "post_time": posted,
                    }
                )
                if len(parsed) >= limit:
                    break

            if not parsed:
                raise ScraperError(self.source, "Job cards were found but every field parsed empty")

            jobs: List[JobCreate] = []
            for index, item in enumerate(parsed):
                description = None
                employment = None
                remote = _parse_remote(item["location"])
                criteria_text: List[str] = []

                # Detail pages are the expensive part: only fetch a few.
                if index < MAX_DETAILS:
                    try:
                        detail = await self._get(
                            client, DETAIL_URL.format(job_id=item["job_id"]), headers=LI_HEADERS
                        )
                        await polite_pause(0.8)
                        if detail.status_code == 200:
                            dsoup = BeautifulSoup(detail.text, "lxml")
                            body = dsoup.select_one(".show-more-less-html__markup") or dsoup.select_one(
                                ".description__text"
                            )
                            if body:
                                description = _clean(body.get_text(" "))[:4000]
                            for li in dsoup.select(".description__job-criteria-item"):
                                label = _clean(li.select_one(".description__job-criteria-subheader").get_text() if li.select_one(".description__job-criteria-subheader") else "")
                                value = _clean(li.select_one(".description__job-criteria-text").get_text() if li.select_one(".description__job-criteria-text") else "")
                                if label and value:
                                    criteria_text.append(f"{label}: {value}")
                                if label.lower().startswith("employment"):
                                    employment = _parse_employment(value)
                    except ScraperError as exc:
                        logger.warning("LinkedIn detail %s failed: %s", item["job_id"], exc.message)

                if employment is None:
                    employment = _parse_employment(
                        next((c.split(": ", 1)[1] for c in criteria_text if c.lower().startswith("employment")), None)
                    )
                if remote is None:
                    remote = _parse_remote(description)

                jobs.append(
                    JobCreate(
                        title=item["title"],
                        company=item["company"],
                        location=item["location"],
                        salary=None,
                        employment_type=employment,
                        remote_type=remote,
                        source=JobSource.LINKEDIN,
                        post_time=item["post_time"],
                        apply_link=JOB_URL.format(job_id=item["job_id"]),
                        description=description,
                        skills=[],
                    )
                )

        logger.info("LinkedIn: parsed %s live jobs", len(jobs))
        return jobs
