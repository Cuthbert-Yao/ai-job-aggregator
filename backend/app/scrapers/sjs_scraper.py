"""Student Job Search (sjs.co.nz) - the public student job catalogue.

SJS renders its catalogue client-side and its JSON API
(``kl4t1fogb1.execute-api.../prod/jobs``) only answers SigV4-signed requests,
so the simplest honest approach is to render the public page with headless
Chrome and read the cards a browser would see. Set ``CHROME_PATH`` if Chrome
is not in a standard location.
"""

import asyncio
import json
import logging
import os
import re
import shutil
import subprocess
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional
from urllib.parse import quote

from bs4 import BeautifulSoup

from ..models.schemas import EmploymentType, JobCreate, JobSource, RemoteType
from ..services.job_filters import is_junior_friendly
from .base_scraper import BaseScraper, ScraperError

logger = logging.getLogger(__name__)

JOBS_URL = "https://student.sjs.co.nz/jobs"
BASE_URL = "https://student.sjs.co.nz"

# SJS exposes a classification filter in its own UI; the filter writes a JSON
# "find" payload into the URL (found in its client bundle). This is the exact
# ICT classification, so no keyword guessing is needed any more.
ICT_CLASSIFICATION = "information-communication-technology"
ICT_LABEL = "Information & Communication Technology"


def build_catalogue_url() -> str:
    payload = {"native": "1", "classifications": [ICT_CLASSIFICATION]}
    return f"{JOBS_URL}?find={quote(json.dumps(payload, separators=(',', ':')))}"

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
]


def find_browser() -> Optional[str]:
    explicit = os.getenv("CHROME_PATH")
    if explicit and os.path.exists(explicit):
        return explicit
    for name in ("chrome", "google-chrome", "chromium", "msedge"):
        found = shutil.which(name)
        if found:
            return found
    for candidate in CHROME_CANDIDATES:
        if os.path.exists(candidate):
            return candidate
    return None


def _parse_relative(text: str) -> Optional[datetime]:
    match = re.search(r"(\d+)\s*(h|hr|hour|hours|d|day|days|m|min|minutes)\s*ago", text, re.IGNORECASE)
    if not match:
        return None
    amount = int(match.group(1))
    unit = match.group(2).lower()
    now = datetime.now(timezone.utc)
    if unit.startswith("h") or unit.startswith("hour"):
        return now - timedelta(hours=amount)
    if unit.startswith("d") or unit.startswith("day"):
        return now - timedelta(days=amount)
    return now - timedelta(minutes=amount)


def _employment(work_type: str) -> Optional[EmploymentType]:
    value = work_type.lower().replace("-", " ")
    if "full time" in value:
        return EmploymentType.FULL_TIME
    if "part time" in value:
        return EmploymentType.PART_TIME
    if "contract" in value or "fixed term" in value or "one off" in value:
        return EmploymentType.CONTRACT
    if "intern" in value:
        return EmploymentType.INTERNSHIP
    if "casual" in value:
        return EmploymentType.PART_TIME
    return None


class SjsScraper(BaseScraper):
    source = "sjs"
    label = "Student Job Search"

    async def _render(self, url: str) -> str:
        browser = find_browser()
        if not browser:
            raise ScraperError(self.source, "Chrome/Edge not found; SJS needs a browser render. Set CHROME_PATH")

        args = [
            browser,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--virtual-time-budget=9000",
            "--dump-dom",
            url,
        ]
        try:
            # Deliberately not asyncio.create_subprocess_exec: on Windows that
            # needs a ProactorEventLoop, and `uvicorn --reload` swaps in a
            # SelectorEventLoop whose _make_subprocess_transport raises
            # NotImplementedError. A blocking call on a worker thread works on
            # either loop and still keeps the event loop free.
            result = await asyncio.to_thread(
                subprocess.run,
                args,
                capture_output=True,
                timeout=90,
            )
        except subprocess.TimeoutExpired as exc:
            raise ScraperError(self.source, "Browser render timed out") from exc
        except OSError as exc:
            raise ScraperError(self.source, f"Unable to start the browser: {exc}") from exc

        html = (result.stdout or b"").decode("utf-8", errors="ignore")
        if len(html) < 20_000:
            raise ScraperError(self.source, "Page did not render fully (blocked or network timeout)")
        return html

    async def scrape(
        self, keywords: str = "", location: str = "", limit: int = 30
    ) -> List[JobCreate]:
        html = await self._render(build_catalogue_url())
        soup = BeautifulSoup(html, "lxml")
        cards = soup.select("article.student-job-card")
        if not cards:
            raise ScraperError(self.source, "Page structure changed, no job cards parsed")

        # Total for the ICT classification, straight from the filter panel.
        expected = None
        for label in soup.select("label.student-filter-option"):
            if ICT_LABEL in label.get_text(" ", strip=True):
                count_el = label.select_one("small")
                if count_el and count_el.get_text(strip=True).isdigit():
                    expected = int(count_el.get_text(strip=True))
                break

        jobs: List[JobCreate] = []
        skipped_senior = 0
        for card in cards:
            link_el = card.select_one("a.student-job-card-link")
            title_el = card.select_one("h3")
            if link_el is None or title_el is None:
                continue
            title = title_el.get_text(" ", strip=True)
            # Card links can carry the catalogue query; keep the canonical path.
            href = (link_el.get("href") or "").split("?")[0].split("#")[0]
            if not title or not href:
                continue

            if not is_junior_friendly(title):
                skipped_senior += 1
                continue

            meta: Dict[str, str] = {}
            for dt in card.select("dl.student-job-meta dt"):
                dd = dt.find_next_sibling("dd")
                if dd is not None:
                    meta[dt.get_text(" ", strip=True).lower()] = dd.get_text(" ", strip=True)

            bullets = [item.get_text(" ", strip=True) for item in card.select(".student-job-bullet-points li")]
            summary_el = card.select_one(".student-job-summary")
            summary = summary_el.get_text(" ", strip=True) if summary_el else ""

            work_type = meta.get("work type", "")
            place = meta.get("location", "") or "New Zealand"
            pay = meta.get("pay") or None
            posted_raw = meta.get("advert dates", "")
            post_time = _parse_relative(posted_raw)

            description = "\n".join(
                part
                for part in [
                    "\n".join(f"· {b}" for b in bullets if b),
                    summary,
                    f"Pay: {pay}" if pay else "",
                    f"Advertised: {posted_raw}" if posted_raw else "",
                    f"Work type: {work_type}" if work_type else "",
                    "Open the original SJS listing for the employer name and the full description.",
                ]
                if part
            )

            jobs.append(
                JobCreate(
                    title=title,
                    company="Not disclosed",
                    location=place,
                    salary=pay,
                    employment_type=_employment(work_type),
                    remote_type=RemoteType.REMOTE if "remote" in place.lower() else None,
                    source=JobSource.SJS,
                    post_time=post_time,
                    apply_link=BASE_URL + href,
                    description=description[:4000] or None,
                    skills=[],
                )
            )
            if len(jobs) >= limit:
                break

        logger.info(
            "SJS: %s ICT cards -> %s kept (%s senior/mid dropped, expected=%s); keywords ignored, classification is the filter",
            len(cards),
            len(jobs),
            skipped_senior,
            expected,
        )
        return jobs
