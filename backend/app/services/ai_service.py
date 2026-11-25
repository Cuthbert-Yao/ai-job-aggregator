"""LLM backed job / resume matching.

Talks to any OpenAI-compatible chat completions endpoint (OpenAI, DeepSeek,
Moonshot, OpenRouter, local vLLM ...). No API key configured means the feature
is explicitly unavailable -- there is no fake local scoring fallback.
"""

import json
import logging
import re
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.orm import Session

from ..models.models import Job
from . import settings_service

logger = logging.getLogger(__name__)

REQUEST_TIMEOUT = httpx.Timeout(60.0, connect=15.0)
MAX_RESUME_CHARS = 12000


class AINotConfiguredError(Exception):
    """Raised when no API key has been stored yet."""


class AIProviderError(Exception):
    """Raised when the upstream provider rejects the request."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


SYSTEM_PROMPT = """You are a senior technical recruiter assessing how well a candidate resume matches a job description.
Return exactly one JSON object. Do not add commentary and do not wrap the output in markdown code fences.
The JSON structure must be exactly:
{
  "score": integer 0-100, overall match,
  "skill_match": integer 0-100,
  "experience_match": integer 0-100,
  "location_match": integer 0-100,
  "industry_match": integer 0-100,
  "education_match": integer 0-100,
  "reasons": ["3-5 concrete reasons in English, keep technology names as written"],
  "missing_skills": ["key skills required by the job but absent from the resume, English"],
  "why_suitable": "one short English paragraph on fit, max 50 words",
  "why_not_suitable": "one short English paragraph on gaps and risks, max 50 words",
  "interview_probability": integer 0-100,
  "offer_probability": integer 0-100,
  "summary": "one-sentence English verdict, max 25 words"
}
Be strict: if the skills or experience are clearly insufficient, score must be below 50. Do not inflate scores to be encouraging."""


def _job_block(job: Job) -> str:
    skills = ", ".join(job.skills or []) or "not listed"
    return (
        f"Job title: {job.title}\n"
        f"Company: {job.company}\n"
        f"Location: {job.location}\n"
        f"Salary: {job.salary or 'not provided'}\n"
        f"Employment type: {getattr(job.employment_type, 'value', job.employment_type) or 'not provided'}\n"
        f"Work mode: {getattr(job.remote_type, 'value', job.remote_type) or 'not provided'}\n"
        f"Required skills: {skills}\n"
        f"Job description:\n{(job.description or 'none')[:4000]}"
    )


def _extract_json(content: str) -> Dict[str, Any]:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        try:
            return json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            pass
    raise AIProviderError("The model did not return valid JSON", 502)


def _clamp(value: Any, default: Optional[float] = None) -> Optional[float]:
    if value is None:
        return default
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return round(max(0.0, min(100.0, number)), 1)


def _clean_list(value: Any, limit: int = 8) -> List[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip()[:200] for item in value if str(item).strip()][:limit]


def _clean_text(value: Any, limit: int = 400) -> Optional[str]:
    if not isinstance(value, str) or not value.strip():
        return None
    return value.strip()[:limit]


async def chat_completion(
    config: Dict[str, Optional[str]],
    messages: List[Dict[str, str]],
    json_mode: bool = True,
) -> str:
    api_key = config.get("api_key")
    if not api_key:
        raise AINotConfiguredError()

    payload: Dict[str, Any] = {
        "model": config["model"],
        "messages": messages,
        "temperature": 0.2,
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    url = f"{config['base_url']}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            response = await client.post(url, headers=headers, json=payload)
            # Some providers reject response_format; retry once without it.
            if response.status_code == 400 and json_mode:
                payload.pop("response_format", None)
                response = await client.post(url, headers=headers, json=payload)
    except httpx.TimeoutException as exc:
        raise AIProviderError("The model endpoint timed out, please try again", 504) from exc
    except httpx.HTTPError as exc:
        raise AIProviderError(f"Cannot reach the model endpoint ({config['base_url']}): {exc}", 502) from exc

    body = response.text[:500].replace("\n", " ")

    if response.status_code == 401:
        raise AIProviderError("API key is invalid or expired, please re-enter it on the settings page", 401)
    if response.status_code == 403:
        raise AIProviderError(
            "This API key is not allowed to use the model (free models may need to be enabled in the provider console first)",
            403,
        )
    if response.status_code == 429:
        if "FreeUsageLimit" in body or "free usage" in body.lower():
            raise AIProviderError(
                "Free quota exhausted. OpenCode Zen free models are rate limited; retry later, pick another -free model, or subscribe to OpenCode Go",
                429,
            )
        raise AIProviderError("Rate limited or out of credit, please try again later", 429)
    if response.status_code >= 400:
        raise AIProviderError(f"Model endpoint returned {response.status_code}: {body[:300]}", 502)

    try:
        data = response.json()
        return data["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise AIProviderError(f"Unable to parse the model response: {exc}", 502) from exc


async def verify_credentials(db: Session) -> Dict[str, Any]:
    config = settings_service.get_ai_config(db)
    if not config["api_key"]:
        raise AINotConfiguredError()
    content = await chat_completion(
        config,
        [
            {"role": "system", "content": 'Reply with JSON: {"ok": true}'},
            {"role": "user", "content": "ping"},
        ],
        json_mode=True,
    )
    return {"ok": True, "model": config["model"], "base_url": config["base_url"], "reply": content[:120]}


async def match_job(db: Session, job: Job, resume_text: str) -> Dict[str, Any]:
    config = settings_service.get_ai_config(db)
    if not config["api_key"]:
        raise AINotConfiguredError()

    user_prompt = (
        "Evaluate this resume against the job requirements below.\n\n"
        f"===== JOB =====\n{_job_block(job)}\n\n"
        f"===== RESUME =====\n{resume_text[:MAX_RESUME_CHARS]}"
    )

    content = await chat_completion(
        config,
        [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        json_mode=True,
    )
    data = _extract_json(content)
    logger.info("AI match completed for job %s using %s", job.id, config["model"])

    return {
        "score": _clamp(data.get("score"), 0.0),
        "skill_match": _clamp(data.get("skill_match")),
        "experience_match": _clamp(data.get("experience_match")),
        "location_match": _clamp(data.get("location_match")),
        "industry_match": _clamp(data.get("industry_match")),
        "education_match": _clamp(data.get("education_match")),
        "reasons": _clean_list(data.get("reasons")),
        "missing_skills": _clean_list(data.get("missing_skills")),
        "why_suitable": _clean_text(data.get("why_suitable")),
        "why_not_suitable": _clean_text(data.get("why_not_suitable")),
        "interview_probability": _clamp(data.get("interview_probability")),
        "offer_probability": _clamp(data.get("offer_probability")),
        "summary": _clean_text(data.get("summary"), 200),
        "model": config["model"],
    }
