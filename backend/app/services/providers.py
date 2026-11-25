"""AI provider presets and model discovery.

All presets speak the OpenAI chat completions protocol, so the rest of the
backend does not care which one is active. Model discovery hits the public
`{base_url}/models` endpoint and is cached briefly; when it fails we fall back
to a small built-in list so the settings page still works offline.
"""

import logging
import time
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

CACHE_TTL = 600
MODELS_TIMEOUT = httpx.Timeout(15.0, connect=8.0)
_cache: Dict[str, Dict[str, Any]] = {}

PRESETS: List[Dict[str, Any]] = [
    {
        "id": "opencode-zen",
        "label": "OpenCode Zen (free)",
        "base_url": "https://opencode.ai/zen/v1",
        "model": "deepseek-v4.1-flash-free",
        "free": True,
        "note": "Free model ids end with -free and need a key from opencode.ai/auth. Free usage is rate limited and prompts may be used to improve the models.",
        "docs": "https://opencode.ai/docs/zen/",
    },
    {
        "id": "openai",
        "label": "OpenAI",
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
        "free": False,
        "note": "",
        "docs": "https://platform.openai.com/api-keys",
    },
    {
        "id": "deepseek",
        "label": "DeepSeek",
        "base_url": "https://api.deepseek.com/v1",
        "model": "deepseek-chat",
        "free": False,
        "note": "",
        "docs": "https://platform.deepseek.com/api_keys",
    },
    {
        "id": "moonshot",
        "label": "Moonshot",
        "base_url": "https://api.moonshot.cn/v1",
        "model": "moonshot-v1-8k",
        "free": False,
        "note": "",
        "docs": "https://platform.moonshot.cn/console/api-keys",
    },
]

# Used when the live catalogue cannot be reached. Mirrors the `-free` routes
# currently advertised on opencode.ai/zen.
FALLBACK_MODELS: Dict[str, List[Dict[str, Any]]] = {
    "https://opencode.ai/zen/v1": [
        {"id": "deepseek-v4.1-flash-free", "name": "DeepSeek V4.1 Flash Free", "free": True, "context": 200000},
        {"id": "nemotron-3.5-lightning-free", "name": "Nemotron 3.5 Lightning Free", "free": True, "context": 262144},
        {"id": "nemotron-3.5-super-vl-free", "name": "Nemotron 3.5 Super VL Free", "free": True, "context": 1048576},
        {"id": "longcat-2.5-free", "name": "LongCat-2.5 Free", "free": True, "context": 131072},
        {"id": "mimo-v2.6-flash-free", "name": "MiMo V2.6 Flash Free", "free": True, "context": 200000},
        {"id": "flint-40b-free", "name": "Flint 40B Free", "free": True, "context": 262144},
        {"id": "beam-free", "name": "Beam Free", "free": True, "context": 1048576},
        {"id": "jev-1.13-free", "name": "Jev 1.13 Free", "free": True, "context": 64000},
        {"id": "big-pickle", "name": "Big Pickle", "free": False, "context": 200000},
    ],
}

DEFAULT_FALLBACK = [
    {"id": "gpt-4o-mini", "name": "GPT-4o mini", "free": False, "context": 128000},
    {"id": "deepseek-chat", "name": "DeepSeek Chat", "free": False, "context": 64000},
    {"id": "moonshot-v1-8k", "name": "Moonshot v1 8k", "free": False, "context": 8192},
]


def preset_list() -> List[Dict[str, Any]]:
    return PRESETS


def _normalise(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    model_id = raw.get("id") or raw.get("name")
    if not isinstance(model_id, str) or not model_id.strip():
        return None
    model_id = model_id.strip()
    limit = raw.get("limit") if isinstance(raw.get("limit"), dict) else {}
    caps = raw.get("capabilities") if isinstance(raw.get("capabilities"), dict) else {}
    structured = caps.get("structured_output")
    return {
        "id": model_id,
        "name": raw.get("name") or model_id,
        "free": model_id.endswith("-free") or "free" in model_id.lower(),
        "context": limit.get("context"),
        "structured_output": bool(structured) if structured is not None else None,
        "chat": raw.get("type") in (None, "chat"),
    }


async def list_models(base_url: str, api_key: Optional[str], refresh: bool = False) -> Dict[str, Any]:
    """Return the provider's model catalogue, with a static fallback."""
    base_url = (base_url or "").rstrip("/")
    now = time.time()
    cached = _cache.get(base_url)
    if cached and not refresh and now - cached["at"] < CACHE_TTL:
        return {"models": cached["models"], "source": cached["source"], "error": cached.get("error")}

    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    models: List[Dict[str, Any]] = []
    source = "live"
    error: Optional[str] = None
    try:
        async with httpx.AsyncClient(timeout=MODELS_TIMEOUT) as client:
            response = await client.get(f"{base_url}/models", headers=headers)
        if response.status_code >= 400:
            raise ValueError(f"HTTP {response.status_code}")
        payload = response.json()
        rows = payload.get("data") if isinstance(payload, dict) else payload
        if not isinstance(rows, list):
            raise ValueError("response has no data list")
        for raw in rows:
            if isinstance(raw, dict):
                item = _normalise(raw)
                if item and item["chat"]:
                    models.append(item)
    except Exception as exc:  # noqa: BLE001 - fallback is intentional
        source = "fallback"
        error = f"{type(exc).__name__}: {exc}"[:200]
        logger.warning("Model discovery failed for %s (%s), using fallback list", base_url, error)
        models = [dict(m, structured_output=None, chat=True) for m in FALLBACK_MODELS.get(base_url, DEFAULT_FALLBACK)]

    if not models:
        source = "fallback"
        models = [dict(m, structured_output=None, chat=True) for m in FALLBACK_MODELS.get(base_url, DEFAULT_FALLBACK)]

    # Free routes first, then alphabetical, so the cheap option is the default pick.
    models.sort(key=lambda m: (not m["free"], str(m["id"])))

    _cache[base_url] = {"at": now, "models": models, "source": source, "error": error}
    return {"models": models, "source": source, "error": error}
