# AI Job Aggregator — Local Development Guide

## Overview

An entry-level IT job board built from two parts:
- Backend: FastAPI + SQLite (development)
- Frontend: Next.js 15 + React + Tailwind CSS + shadcn/ui

## Quick start

### Step 1: start the backend

**1. Open a new terminal**

```bash
# From the repository root
cd backend

# Activate the virtual environment
.\venv\Scripts\activate      # Windows
# source venv/bin/activate   # macOS / Linux

# Start the API
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

The backend runs at http://localhost:8000, docs at http://localhost:8000/docs.

**Note**: the database only creates tables — it ships no sample jobs. Every posting comes from a live scrape. Use "Fetch latest jobs" on the jobs page, or run:

```bash
curl -X POST http://127.0.0.1:8000/jobs/refresh -H "Content-Type: application/json" -d '{}'
```

After a schema change run `python -m app.migrate` (idempotent; it also runs once at startup).

---

### Step 2: start the frontend

**1. Open another terminal**

```bash
cd frontend

# First run only
npm install --legacy-peer-deps

# Start the dev server
npm run dev
```

The frontend runs at http://localhost:3000.

---

## Step 3: configure AI matching (optional)

Open http://localhost:3000/settings and enter a key for an OpenAI-compatible endpoint:

| Provider | Base URL | Model |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| Moonshot | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| OpenCode Zen (free) | `https://opencode.ai/zen/v1` | `deepseek-v4.1-flash-free` |

Save, hit "Test connection", then open any job detail page and paste your resume.
**Without a key the detail page shows `No API configured` — it never invents a score.**

---

## What is implemented

### 1. Job aggregation
- ✅ Job list page (data comes from live scrapes)
- ✅ Sources: SEEK NZ, LinkedIn NZ, SJS (Student Job Search)
- ✅ SJS scraped by Classification = Information & Communication Technology
- ✅ Entry-level only (senior / lead / intermediate are dropped before storage)
- ✅ Manual fetch and a Celery sync every 30 minutes
- ✅ Sorting, search and filtering
- ✅ Job detail page

### 1.1 Analytics
- ✅ `/analytics` page: platform mix, regional spread, role type (Support / Test / Engineer / Data),
  employment type, work mode, seniority, top companies, 14-day posting trend
- ✅ Backed by `GET /jobs/stats/analytics`; charts are hand-written SVG/CSS with no extra frontend dependency

### 2. Job detail
- ✅ Description, skills, source and application link

### 3. UI/UX
- ✅ Modern dark theme
- ✅ Responsive layout
- ✅ Dashboard
- ✅ Cards, badges and other shared components

---

## Environment file

1. Create `.env` in `backend/` (copy `.env.example`)

2. Fill in the values:
```env
DATABASE_URL=sqlite:///./ai_job_aggregator.db
REDIS_URL=redis://localhost:6379/0
SECRET_KEY=dev-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
CELERY_BROKER_URL=redis://localhost:6379/1
CELERY_RESULT_BACKEND=redis://localhost:6379/2
```

---

## Project structure

```
ai-job-aggregator/
├── backend/
│   ├── app/
│   │   ├── api/              # API routes
│   │   ├── models/           # Models and schemas
│   │   ├── services/         # Business logic
│   │   ├── scrapers/         # Job scrapers
│   │   ├── tasks/            # Celery tasks
│   │   └── main.py           # FastAPI entry point
│   ├── venv/                 # Python virtual environment (git-ignored)
│   ├── requirements.txt
│   └── init_db.py            # Database bootstrap
├── frontend/
│   ├── app/                  # Next.js App Router
│   ├── components/           # React components
│   ├── lib/                  # Helpers and API client
│   ├── types/                # TypeScript types
│   └── package.json
└── README.md
```

---

## API endpoints

### Jobs
- `GET /jobs` — list (`search` / `source` / `employment_type` / `sort_by` / `order` / `skip` / `limit`; total in `X-Total-Count`)
- `GET /jobs/{id}` — single job
- `GET /jobs/stats/summary` — totals
- `GET /jobs/stats/analytics` — dashboard aggregates

### AI matching
- `GET /ai/config` — status (masked key)
- `PUT /ai/config` — save `api_key` / `base_url` / `model`
- `DELETE /ai/config` — delete the key
- `POST /ai/test` — connectivity check
- `POST /ai/match` — `{job_id, resume_text, force}`; returns `409 ai_not_configured` without a key
- `GET /ai/analyses?job_id=` — previous results

### Users
- `POST /users` — register
- `POST /users/login` — returns a JWT
- `GET /users/me` — requires a Bearer token

---

## FAQ

**Q: The backend will not start.**
A: Make sure the virtual environment is activated: `.\venv\Scripts\activate`

**Q: The frontend cannot reach the backend.**
A: Check that the API is listening on port 8000 and that no firewall rule blocks it.

**Q: How do I reset the database?**
A: Delete `backend/ai_job_aggregator.db`, then run `python init_db.py` again.

---

## Tech stack

### Backend
- **FastAPI** — async API framework
- **SQLAlchemy** — ORM
- **SQLite** — development database
- **Pydantic** — validation and serialisation

### Frontend
- **Next.js 15** — React framework
- **React 19** — UI library
- **Tailwind CSS** — utility CSS
- **shadcn/ui** — component library
- **TanStack Table** — tables
- **Lucide React** — icons

---

## Next steps

1. **More sources** — SEEK / LinkedIn / SJS are wired up; Indeed and Trade Me need login or signed requests and are not implemented
2. **Advanced search** — more filters
3. **Email alerts** — notify on new postings
4. **Docker deployment** — production setup

---

Happy job hunting.
