from celery import Celery
from ..models.database import settings

celery_app = Celery(
    "job_aggregator",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    beat_schedule={
        "scrape-jobs-every-30-minutes": {
            "task": "app.tasks.scrape_tasks.scrape_all_jobs",
            "schedule": 1800.0,
        },
    }
)
