"""Create the schema and a demo account. No sample jobs -- jobs come from the
live scrapers (POST /jobs/refresh or the Celery beat task).
"""

import sys

from app.core.security import hash_password
from app.models.database import Base, SessionLocal, engine
from app.models.models import User


def init_database() -> None:
    print("Creating tables...", file=sys.stderr)
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        if db.query(User).filter(User.email == "demo@example.com").first() is None:
            db.add(
                User(
                    email="demo@example.com",
                    hashed_password=hash_password("demo1234"),
                    is_active=True,
                )
            )
            db.commit()
            print("Demo user created: demo@example.com / demo1234", file=sys.stderr)

        print("Database ready. Run the scrapers to fill it:", file=sys.stderr)
        print("  curl -X POST http://127.0.0.1:8000/jobs/refresh -H 'Content-Type: application/json' -d '{}'", file=sys.stderr)
    except Exception as exc:  # noqa: BLE001
        print(f"Error initializing database: {exc}", file=sys.stderr)
        db.rollback()
    finally:
        db.close()


if __name__ == "__main__":
    init_database()
