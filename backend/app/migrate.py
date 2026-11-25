"""Idempotent schema upgrade for existing databases.

The project started with ``Base.metadata.create_all()`` only, which creates
missing tables but never touches existing ones -- so new columns silently never
appeared and rows kept ``updated_at = NULL``. This module brings an existing
SQLite/PostgreSQL database up to date and is safe to run repeatedly.

Usage:  python -m app.migrate
"""

import logging
from typing import Dict, List

from sqlalchemy import inspect, text

from .models.database import Base, engine
from .models import models  # noqa: F401  (register metadata)

logger = logging.getLogger(__name__)

# Columns added after the first release: table -> {column: DDL type}
NEW_COLUMNS: Dict[str, Dict[str, str]] = {
    "resumes": {"content": "TEXT"},
    "ai_analyses": {
        "missing_skills": "TEXT",
        "interview_probability": "FLOAT",
        "offer_probability": "FLOAT",
        "summary": "TEXT",
        "model": "VARCHAR(120)",
        "details": "TEXT",
    },
}

INDEXES: List[str] = [
    "CREATE INDEX IF NOT EXISTS ix_jobs_source ON jobs (source)",
    "CREATE INDEX IF NOT EXISTS ix_jobs_post_time ON jobs (post_time)",
    "CREATE INDEX IF NOT EXISTS ix_jobs_company ON jobs (company)",
    "CREATE INDEX IF NOT EXISTS ix_jobs_location ON jobs (location)",
    "CREATE INDEX IF NOT EXISTS ix_ai_analyses_job_id ON ai_analyses (job_id)",
    "CREATE INDEX IF NOT EXISTS ix_app_settings_key ON app_settings (key)",
]

BACKFILL = [
    "UPDATE jobs SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP) WHERE updated_at IS NULL",
    "UPDATE users SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP) WHERE updated_at IS NULL",
    "UPDATE companies SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP) WHERE updated_at IS NULL",
    "UPDATE resumes SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP) WHERE updated_at IS NULL",
    "UPDATE jobs SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL",
]


def _existing_tables(conn) -> List[str]:
    return inspect(conn).get_table_names()


def _existing_columns(conn, table: str) -> List[str]:
    return [column["name"] for column in inspect(conn).get_columns(table)]


def run_migrations() -> None:
    Base.metadata.create_all(bind=engine)

    with engine.begin() as conn:
        tables = _existing_tables(conn)

        for table, columns in NEW_COLUMNS.items():
            if table not in tables:
                continue
            present = _existing_columns(conn, table)
            for name, ddl in columns.items():
                if name in present:
                    continue
                logger.info("adding column %s.%s", table, name)
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))

        for statement in BACKFILL:
            try:
                conn.execute(text(statement))
            except Exception as exc:  # table may not exist yet
                logger.debug("backfill skipped (%s): %s", statement.split()[1], exc)

        for statement in INDEXES:
            try:
                conn.execute(text(statement))
            except Exception as exc:
                logger.debug("index skipped: %s", exc)

        # Collapse duplicate scraped rows, then guarantee de-duplication.
        if "jobs" in tables:
            try:
                conn.execute(
                    text(
                        "DELETE FROM jobs WHERE id NOT IN ("
                        " SELECT MIN(id) FROM jobs GROUP BY source, apply_link"
                        ")"
                    )
                )
                conn.execute(
                    text(
                        "CREATE UNIQUE INDEX IF NOT EXISTS ux_jobs_source_link"
                        " ON jobs (source, apply_link)"
                    )
                )
            except Exception as exc:
                logger.warning("could not create unique job index: %s", exc)

    logger.info("database schema is up to date")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    run_migrations()
