"""Job persistence helpers shared by the scrapers and the API."""

import logging
from typing import Optional

from sqlalchemy.orm import Session

from ..models.models import Company, Job, Skill
from ..models.schemas import JobCreate

logger = logging.getLogger(__name__)


def get_or_create_company(db: Session, name: str) -> Company:
    company = db.query(Company).filter(Company.name == name).first()
    if company is None:
        company = Company(name=name)
        db.add(company)
        db.flush()
    return company


def get_or_create_skill(db: Session, name: str) -> Skill:
    skill = db.query(Skill).filter(Skill.name == name).first()
    if skill is None:
        skill = Skill(name=name)
        db.add(skill)
        db.flush()
    return skill


def upsert_job(db: Session, data: JobCreate) -> Optional[Job]:
    """Insert a job once per source/link pair. Returns None when it already exists."""
    existing = (
        db.query(Job)
        .filter(Job.apply_link == data.apply_link, Job.source == data.source)
        .first()
    )
    if existing is not None:
        return None

    company = get_or_create_company(db, data.company)
    for skill_name in data.skills or []:
        get_or_create_skill(db, skill_name)

    job = Job(
        title=data.title,
        company_id=company.id,
        company=data.company,
        location=data.location,
        salary=data.salary,
        employment_type=data.employment_type,
        remote_type=data.remote_type,
        source=data.source,
        post_time=data.post_time,
        apply_link=data.apply_link,
        description=data.description,
        skills=list(data.skills or []),
    )
    db.add(job)
    return job


def local_user(db: Session):
    """Single-user demo mode: AI analyses need an owner row."""
    from ..models.models import User
    from ..core.security import hash_password

    user = db.query(User).filter(User.email == "local@device").first()
    if user is None:
        user = User(email="local@device", hashed_password=hash_password("local-device-account"))
        db.add(user)
        db.commit()
        db.refresh(user)
    return user
