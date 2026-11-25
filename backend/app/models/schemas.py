from pydantic import BaseModel, Field
from typing import Dict, List, Optional
from datetime import datetime
from enum import Enum


class EmploymentType(str, Enum):
    FULL_TIME = "full_time"
    PART_TIME = "part_time"
    CONTRACT = "contract"
    INTERNSHIP = "internship"


class RemoteType(str, Enum):
    REMOTE = "remote"
    HYBRID = "hybrid"
    ON_SITE = "on_site"


class JobSource(str, Enum):
    SEEK = "seek"
    LINKEDIN = "linkedin"
    SJS = "sjs"
    INDEED = "indeed"
    TRADEME = "trademe"


class JobBase(BaseModel):
    title: str
    company: str
    location: str
    salary: Optional[str] = None
    employment_type: Optional[EmploymentType] = None
    remote_type: Optional[RemoteType] = None
    source: JobSource
    post_time: Optional[datetime] = None
    apply_link: str
    description: Optional[str] = None


class JobCreate(JobBase):
    skills: List[str] = Field(default_factory=list)


class Job(JobBase):
    id: int
    skills: List[str] = Field(default_factory=list)
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class JobStats(BaseModel):
    total_jobs: int
    new_jobs_this_week: int
    platforms: int
    by_source: Dict[str, int] = Field(default_factory=dict)


class ResumeBase(BaseModel):
    user_id: int


class ResumeCreate(ResumeBase):
    file_type: str
    file_path: str


class Resume(ResumeBase):
    id: int
    name: Optional[str] = None
    experience_years: Optional[float] = None
    skills: List[str] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)
    education: List[str] = Field(default_factory=list)
    keywords: List[str] = Field(default_factory=list)
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class UserBase(BaseModel):
    email: str


class UserCreate(UserBase):
    password: str = Field(min_length=6, max_length=128)


class UserLogin(UserBase):
    password: str


class User(UserBase):
    id: int
    is_active: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class ApplicationBase(BaseModel):
    user_id: int
    job_id: int


class ApplicationCreate(ApplicationBase):
    pass


class Application(ApplicationBase):
    id: int
    status: str = "applied"
    applied_at: Optional[datetime] = None
    ai_match_score: Optional[float] = None

    class Config:
        from_attributes = True


class MatchResult(BaseModel):
    score: float
    reasons: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    skill_match: Optional[float] = None
    experience_match: Optional[float] = None
    location_match: Optional[float] = None
    industry_match: Optional[float] = None
    education_match: Optional[float] = None
    why_suitable: Optional[str] = None
    why_not_suitable: Optional[str] = None
    interview_probability: Optional[float] = None
    offer_probability: Optional[float] = None
    summary: Optional[str] = None


class AIAnalysisBase(BaseModel):
    user_id: int
    job_id: int


class AIAnalysisCreate(AIAnalysisBase):
    score: float
    reasons: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    skill_match: Optional[float] = None
    experience_match: Optional[float] = None
    location_match: Optional[float] = None
    industry_match: Optional[float] = None
    education_match: Optional[float] = None


class AIAnalysis(AIAnalysisBase):
    id: int
    score: float
    reasons: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    skill_match: Optional[float] = None
    experience_match: Optional[float] = None
    location_match: Optional[float] = None
    industry_match: Optional[float] = None
    education_match: Optional[float] = None
    interview_probability: Optional[float] = None
    offer_probability: Optional[float] = None
    summary: Optional[str] = None
    model: Optional[str] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AIRecommendation(BaseModel):
    why_suitable: str
    why_not_suitable: str
    missing_skills: List[str] = Field(default_factory=list)
    interview_probability: float
    offer_probability: float


class AIConfigUpdate(BaseModel):
    """Credentials for an OpenAI-compatible endpoint, stored at runtime."""

    api_key: Optional[str] = Field(default=None, max_length=400)
    base_url: Optional[str] = Field(default=None, max_length=300)
    model: Optional[str] = Field(default=None, max_length=120)


class AIStatus(BaseModel):
    configured: bool
    base_url: str
    model: str
    key_hint: Optional[str] = None
    provider: str = "openai-compatible"


class AIMatchRequest(BaseModel):
    job_id: int
    resume_text: str = Field(min_length=20, max_length=20000)
    force: bool = False


class AIMatchResponse(MatchResult):
    job_id: int
    model: Optional[str] = None
    cached: bool = False
    created_at: Optional[datetime] = None
