"""Title-level classification shared by the scrapers and the analytics endpoint.

Two jobs:
* decide whether a posting is junior-friendly (the whole point of this project)
* bucket a posting into support / test / engineer / data / other and into a NZ region
"""

import re
from typing import Optional

# --- seniority ---------------------------------------------------------------

SENIOR_PATTERN = re.compile(
    r"\b("
    r"senior|snr|sr|lead|principal|staff|distinguished|expert|"
    r"head\s+of|manager|management|director|chief|cto|cio|cso|cfo|"
    r"vice\s+president|vp|architect|co[- ]?founder|founder|"
    r"experienced|seasoned|technically\s+strong"
    r")\b",
    re.IGNORECASE,
)

MID_PATTERN = re.compile(r"\b(intermediate|mid[- ]?level|mid[- ]?senior|mid)\b", re.IGNORECASE)

ENTRY_PATTERN = re.compile(
    r"\b("
    r"junior|jr|graduate|grad|intern|internship|entry|entry[- ]level|"
    r"trainee|apprentice|cadet|student|starter|beginner|no\s+experience"
    r")\b",
    re.IGNORECASE,
)

# "5+ years", "4 years experience" in the title is a strong seniority signal.
YEARS_PATTERN = re.compile(r"\b([4-9]|1\d)\s*\+?\s*(?:years|yrs)\b", re.IGNORECASE)


def classify_seniority(title: str) -> str:
    """entry | mid | senior | unknown. Entry markers win over "intermediate"."""
    text = title or ""
    if ENTRY_PATTERN.search(text):
        return "entry"
    if SENIOR_PATTERN.search(text) or YEARS_PATTERN.search(text):
        return "senior"
    if MID_PATTERN.search(text):
        return "mid"
    return "unknown"


def is_junior_friendly(title: str) -> bool:
    """Only entry-level or unspecified titles keep. Senior and mid are dropped."""
    return classify_seniority(title) in ("entry", "unknown")


# --- role category -----------------------------------------------------------

CATEGORY_PATTERNS = [
    (
        "support",
        re.compile(
            r"\b(support|help\s?desk|it\s+help|service\s?desk|desktop|technician|it\s+support|"
            r"customer\s+service|service\s+delivery|on[- ]?site\s+support)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "test",
        re.compile(
            r"\b(test|tester|testing|qa|q\.a\.|quality\s+assurance|automation\s+test|"
            r"test\s+analyst|sdet)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "engineer",
        re.compile(
            r"\b(engineer|engineering|developer|dev|programmer|devops|sre|"
            r"full[- ]?stack|front[- ]?end|back[- ]?end|software|web|platform|"
            r"systems?|cloud|integration|technical)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "data",
        re.compile(
            r"\b(data|analytics|analyst|bi|business\s+intelligence|machine\s+learning|"
            r"ai|artificial\s+intelligence|gis|database|sql|reporting)\b",
            re.IGNORECASE,
        ),
    ),
]

CATEGORY_LABELS = {
    "support": "Support / Helpdesk",
    "test": "Test / QA",
    "engineer": "Engineer / Developer",
    "data": "Data / AI",
    "other": "Other",
}


def classify_category(title: str, description: Optional[str] = None) -> str:
    """Bucket from the title first; the description is only a fallback."""
    for key, pattern in CATEGORY_PATTERNS:
        if pattern.search(title or ""):
            return key
    if description:
        for key, pattern in CATEGORY_PATTERNS:
            if pattern.search(description[:400]):
                return key
    return "other"


# --- region ------------------------------------------------------------------

COUNTRY_TOKENS = {"new zealand", "nz", "aotearoa"}

REGION_ALIASES = [
    ("auckland", ["auckland"]),
    ("wellington", ["wellington", "hutt", "porirua", "kapiti"]),
    ("canterbury", ["canterbury", "christchurch", "timaru", "ashburton"]),
    ("waikato", ["waikato", "hamilton", "taupo", "tauranga", "matamata"]),
    ("bay of plenty", ["bay of plenty", "tauranga", "rotorua", "whakatane", "mount maunganui"]),
    ("otago", ["otago", "dunedin", "queenstown", "wanaka", "oamaru"]),
    ("hawke's bay", ["hawkes bay", "hawke's bay", "napier", "hastings"]),
    ("manawatu-whanganui", ["manawatu", "whanganui", "palmerston north", "levin"]),
    ("taranaki", ["taranaki", "new plymouth"]),
    ("nelson-tasman", ["nelson", "tasman", "richmond"]),
    ("marlborough", ["marlborough", "blenheim"]),
    ("southland", ["southland", "invercargill"]),
    ("gisborne", ["gisborne"]),
    ("northland", ["northland", "whangarei", "kerikeri"]),
    ("west coast", ["west coast", "greymouth", "hokitika"]),
]

REGION_LABELS = {
    "auckland": "Auckland",
    "wellington": "Wellington",
    "canterbury": "Canterbury",
    "waikato": "Waikato",
    "bay of plenty": "Bay of Plenty",
    "otago": "Otago",
    "hawke's bay": "Hawke's Bay",
    "manawatu-whanganui": "Manawatū-Whanganui",
    "taranaki": "Taranaki",
    "nelson-tasman": "Nelson-Tasman",
    "marlborough": "Marlborough",
    "southland": "Southland",
    "gisborne": "Gisborne",
    "northland": "Northland",
    "west coast": "West Coast",
    "remote": "Remote",
    "unknown": "Not specified",
}


def normalize_region(location: Optional[str]) -> str:
    """Map the messy location strings to one of the 16 NZ regions."""
    raw = (location or "").strip()
    if not raw:
        return "unknown"
    lowered = raw.lower()
    if "remote" in lowered or "work from home" in lowered or "wfh" in lowered:
        return "remote"

    parts = [part.strip() for part in re.split(r"[,/|]", raw) if part.strip()]
    parts = [part for part in parts if part.lower() not in COUNTRY_TOKENS]
    # "Auckland, Auckland, New Zealand" -> try every segment, right to left first
    for part in reversed(parts):
        candidate = part.lower()
        for key, aliases in REGION_ALIASES:
            if any(alias in candidate for alias in aliases):
                return key
    return "unknown"


def region_label(key: str) -> str:
    return REGION_LABELS.get(key, key.title())
