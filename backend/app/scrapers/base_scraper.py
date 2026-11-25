"""Shared plumbing for the live job scrapers.

Each scraper talks to a public endpoint of the real site (SEEK's search JSON,
LinkedIn's guest job API, SJS's rendered catalogue) and returns normalised
``JobCreate`` objects. Nothing here invents data: if a source cannot be read
the scraper raises ``ScraperError`` so the caller can report it in the UI.
"""

import asyncio
import logging
from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional

import httpx

from ..models.schemas import JobCreate

logger = logging.getLogger(__name__)

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
DEFAULT_HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept-Language": "en-NZ,en;q=0.9",
}
TIMEOUT = httpx.Timeout(30.0, connect=10.0)
MAX_RETRIES = 2


class ScraperError(Exception):
    """Raised when a source cannot be fetched or parsed."""

    def __init__(self, source: str, message: str):
        super().__init__(f"{source}: {message}")
        self.source = source
        self.message = message


class BaseScraper(ABC):
    source: str = "unknown"
    label: str = "Unknown"

    @abstractmethod
    async def scrape(
        self, keywords: str = "", location: str = "", limit: int = 30
    ) -> List[JobCreate]:
        """Return live jobs. Raise ScraperError when the source is unusable."""

    async def _get(
        self,
        client: httpx.AsyncClient,
        url: str,
        *,
        headers: Optional[Dict[str, str]] = None,
        params: Optional[Dict[str, Any]] = None,
    ) -> httpx.Response:
        merged = dict(DEFAULT_HEADERS)
        if headers:
            merged.update(headers)

        last_error: Optional[Exception] = None
        for attempt in range(MAX_RETRIES + 1):
            try:
                response = await client.get(url, headers=merged, params=params)
                if response.status_code in (429, 500, 502, 503, 504) and attempt < MAX_RETRIES:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                return response
            except httpx.HTTPError as exc:
                last_error = exc
                if attempt < MAX_RETRIES:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                raise ScraperError(self.source, f"Cannot connect to {url}: {exc}") from exc
        raise ScraperError(self.source, f"Request failed: {last_error}")


async def polite_pause(seconds: float = 0.6) -> None:
    """Keep request bursts small; these are third-party sites."""
    await asyncio.sleep(seconds)
