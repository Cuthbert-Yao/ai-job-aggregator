import json
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..models.database import get_db
from ..models.models import AIAnalysis, Job as JobModel
from ..models.schemas import (
    AIConfigUpdate,
    AIMatchRequest,
    AIMatchResponse,
    AIStatus,
)
from ..services import ai_service, job_service, providers, settings_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ai", tags=["ai"])


def _status_payload(db: Session) -> AIStatus:
    config = settings_service.get_ai_config(db)
    return AIStatus(
        configured=settings_service.is_ai_configured(db),
        base_url=config["base_url"] or "",
        model=config["model"] or "",
        key_hint=settings_service.mask_key(config["api_key"]),
    )


def _not_configured() -> HTTPException:
    return HTTPException(
        status_code=409,
        detail={
            "code": "ai_not_configured",
            "message": "No AI API key configured yet. Add your key on the Settings page.",
        },
    )


def _provider_error(exc: ai_service.AIProviderError) -> HTTPException:
    return HTTPException(
        status_code=exc.status_code,
        detail={"code": "ai_provider_error", "message": exc.message},
    )


def _row_to_response(row: AIAnalysis) -> AIMatchResponse:
    details: Dict[str, Any] = {}
    if row.details:
        try:
            details = json.loads(row.details)
        except ValueError:
            details = {}
    return AIMatchResponse(
        job_id=row.job_id,
        score=row.score,
        reasons=row.reasons or [],
        missing_skills=row.missing_skills or [],
        skill_match=row.skill_match,
        experience_match=row.experience_match,
        location_match=row.location_match,
        industry_match=row.industry_match,
        education_match=row.education_match,
        why_suitable=details.get("why_suitable"),
        why_not_suitable=details.get("why_not_suitable"),
        interview_probability=row.interview_probability,
        offer_probability=row.offer_probability,
        summary=row.summary,
        model=row.model,
        cached=True,
        created_at=row.created_at,
    )


@router.get("/config", response_model=AIStatus)
def read_config(db: Session = Depends(get_db)):
    """Never returns the raw key, only a masked hint."""
    return _status_payload(db)


@router.put("/config", response_model=AIStatus)
def save_config(payload: AIConfigUpdate, db: Session = Depends(get_db)):
    if payload.api_key is not None:
        key = payload.api_key.strip()
        if key == "":
            settings_service.delete_setting(db, settings_service.AI_API_KEY)
        elif not settings_service.looks_like_key(key):
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "invalid_api_key",
                    "message": "API key format is invalid (no spaces, at least 20 characters)",
                },
            )
        else:
            settings_service.set_setting(db, settings_service.AI_API_KEY, key)

    if payload.base_url is not None:
        base_url = payload.base_url.strip()
        if base_url and not base_url.startswith(("http://", "https://")):
            raise HTTPException(
                status_code=400,
                detail={"code": "invalid_base_url", "message": "Base URL must start with http:// or https://"},
            )
        settings_service.set_setting(
            db, settings_service.AI_BASE_URL, base_url or settings_service.DEFAULT_BASE_URL
        )

    if payload.model is not None:
        settings_service.set_setting(
            db, settings_service.AI_MODEL, payload.model.strip() or settings_service.DEFAULT_MODEL
        )

    logger.info("AI config updated")
    return _status_payload(db)


@router.delete("/config", response_model=AIStatus)
def clear_config(db: Session = Depends(get_db)):
    settings_service.delete_setting(db, settings_service.AI_API_KEY)
    return _status_payload(db)


@router.get("/providers")
def list_providers():
    """Presets shown as one-click buttons in the settings page."""
    return {"providers": providers.preset_list()}


@router.get("/models")
async def list_models(
    refresh: bool = False,
    base_url: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Model catalogue for the given (or currently saved) provider."""
    config = settings_service.get_ai_config(db)
    target = (base_url or config["base_url"] or "").rstrip("/")
    result = await providers.list_models(target, config["api_key"], refresh=refresh)
    return {"base_url": target, **result}


@router.post("/test")
async def test_connection(db: Session = Depends(get_db)):
    if not settings_service.is_ai_configured(db):
        raise _not_configured()
    try:
        return await ai_service.verify_credentials(db)
    except ai_service.AINotConfiguredError:
        raise _not_configured()
    except ai_service.AIProviderError as exc:
        raise _provider_error(exc)


@router.post("/match", response_model=AIMatchResponse)
async def match_job(payload: AIMatchRequest, db: Session = Depends(get_db)):
    job = db.query(JobModel).filter(JobModel.id == payload.job_id).first()
    if job is None:
        raise HTTPException(status_code=404, detail={"code": "job_not_found", "message": "Job not found"})

    if not settings_service.is_ai_configured(db):
        raise _not_configured()

    if not payload.force:
        previous = (
            db.query(AIAnalysis)
            .filter(AIAnalysis.job_id == job.id)
            .order_by(AIAnalysis.created_at.desc())
            .first()
        )
        if previous is not None:
            return _row_to_response(previous)

    try:
        result = await ai_service.match_job(db, job, payload.resume_text)
    except ai_service.AINotConfiguredError:
        raise _not_configured()
    except ai_service.AIProviderError as exc:
        raise _provider_error(exc)

    user = job_service.local_user(db)
    row = AIAnalysis(
        user_id=user.id,
        job_id=job.id,
        score=result["score"] or 0.0,
        reasons=result["reasons"],
        missing_skills=result["missing_skills"],
        skill_match=result["skill_match"],
        experience_match=result["experience_match"],
        location_match=result["location_match"],
        industry_match=result["industry_match"],
        education_match=result["education_match"],
        interview_probability=result["interview_probability"],
        offer_probability=result["offer_probability"],
        summary=result["summary"],
        model=result["model"],
        details=json.dumps(
            {
                "why_suitable": result["why_suitable"],
                "why_not_suitable": result["why_not_suitable"],
            },
            ensure_ascii=False,
        ),
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    response = _row_to_response(row)
    response.cached = False
    return response


@router.get("/analyses", response_model=List[AIMatchResponse])
def list_analyses(
    job_id: Optional[int] = None,
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(AIAnalysis)
    if job_id is not None:
        query = query.filter(AIAnalysis.job_id == job_id)
    rows = query.order_by(AIAnalysis.created_at.desc()).limit(limit).all()
    return [_row_to_response(row) for row in rows]
