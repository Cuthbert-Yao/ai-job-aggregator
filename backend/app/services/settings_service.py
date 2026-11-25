"""Runtime settings stored in the database (AI provider credentials)."""

import re
from typing import Dict, Optional

from sqlalchemy.orm import Session

from ..models.database import settings as env_settings
from ..models.models import AppSetting

AI_API_KEY = "ai_api_key"
AI_BASE_URL = "ai_base_url"
AI_MODEL = "ai_model"

DEFAULT_BASE_URL = "https://api.openai.com/v1"
DEFAULT_MODEL = "gpt-4o-mini"

PLACEHOLDER_KEYS = {"", "dummy_key", "sk-xxxx", "your_api_key_here", "changeme"}


def get_setting(db: Session, key: str) -> Optional[str]:
    row = db.query(AppSetting).filter(AppSetting.key == key).first()
    if row is None or row.value is None or row.value == "":
        return None
    return row.value


def set_setting(db: Session, key: str, value: Optional[str]) -> None:
    row = db.query(AppSetting).filter(AppSetting.key == key).first()
    if row is None:
        row = AppSetting(key=key, value=value)
        db.add(row)
    else:
        row.value = value
    db.commit()


def delete_setting(db: Session, key: str) -> None:
    db.query(AppSetting).filter(AppSetting.key == key).delete()
    db.commit()


def _env_key() -> Optional[str]:
    key = (env_settings.OPENAI_API_KEY or "").strip()
    if key.lower() in PLACEHOLDER_KEYS:
        return None
    return key or None


def get_ai_config(db: Session) -> Dict[str, Optional[str]]:
    """Resolve the effective AI config: database first, env as fallback."""
    api_key = get_setting(db, AI_API_KEY) or _env_key()
    base_url = (get_setting(db, AI_BASE_URL) or env_settings.OPENAI_BASE_URL or DEFAULT_BASE_URL).rstrip("/")
    model = get_setting(db, AI_MODEL) or env_settings.OPENAI_MODEL or DEFAULT_MODEL
    return {"api_key": api_key, "base_url": base_url, "model": model}


def is_ai_configured(db: Session) -> bool:
    config = get_ai_config(db)
    return bool(config["api_key"]) and len(config["api_key"]) > 20


def mask_key(key: Optional[str]) -> Optional[str]:
    if not key:
        return None
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:5]}...{key[-4:]}"


def looks_like_key(key: str) -> bool:
    """Accept common provider key shapes without being too strict."""
    if len(key) < 20 or re.search(r"\s", key):
        return False
    return bool(re.match(r"^[A-Za-z0-9_\-\.]+$", key))
