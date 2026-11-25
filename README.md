# AI Job Aggregator

An entry-level IT job board that scrapes live postings from multiple NZ sources and gives you one place to browse, filter and score them against your resume.

## Features

### 🔍 Job aggregation
- Live scraping of SEEK NZ, LinkedIn NZ and Student Job Search (SJS)
- Syncs every 30 minutes via Celery, or trigger it manually with "Fetch latest jobs" on the jobs page
- One normalised job shape, deduplicated on `(source, apply_link)`

### 📊 Job list
- Sorting and filtering by source, employment type and keyword
- Search across title, company and location
- Pagination, total count in the `X-Total-Count` header
- Source badges

### 🔎 Job detail
- Full description
- Required skills
- Source and application link

### 🤖 AI match analysis
- Add an API key for any OpenAI-compatible endpoint on the Settings page (stored in the database, only ever returned masked)
- Paste your resume and the model returns an overall score, per-dimension scores, missing skills and risks
- With no key configured the UI shows `No API configured` — no invented scores
- Results are stored in `ai_analyses`, so reopening a job reads the cached run

### 📈 Analytics
- `/analytics` dashboard: platform mix, regional spread, role type (support / test / engineer / data), employment type, work mode, seniority, top companies and a 14-day posting trend
- Charts are hand-written SVG/CSS, no charting dependency

## Tech stack

### Frontend
- Next.js 15
- React 19
- TypeScript
- Tailwind CSS
- shadcn/ui
- TanStack Table
- Lucide Icons

### Backend
- FastAPI
- SQLite (default) / PostgreSQL
- Redis
- Celery
- SQLAlchemy
- Pydantic

### Deployment
- Docker
- Docker Compose
- Vercel / Railway

## Project structure

```
ai-job-aggregator/
├── backend/
│   ├── app/
│   │   ├── api/          # API routes
│   │   ├── models/       # Database models and schemas
│   │   ├── services/     # Business logic (scraping, AI, analytics)
│   │   ├── scrapers/     # Job scrapers
│   │   ├── tasks/        # Celery tasks
│   │   ├── migrate.py    # Idempotent schema upgrade
│   │   └── main.py       # FastAPI entry point
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── app/              # Next.js App Router
│   ├── components/       # React components
│   ├── lib/              # API client and helpers
│   ├── hooks/            # Custom hooks
│   ├── types/            # TypeScript types
│   └── package.json
└── README.md
```

## Quick start

### Prerequisites
- Python 3.11+
- Node.js 18+
- Chrome or Edge (SJS is rendered headlessly)
- Optional: Docker and Docker Compose

### Environment

1. Copy the environment file:
```bash
cd backend
cp .env.example .env
```

2. Edit `.env` and fill in your values:
```env
DATABASE_URL=sqlite:///./ai_job_aggregator.db
REDIS_URL=redis://localhost:6379/0
SECRET_KEY=your_secret_key_here
```

### Run with Docker

1. Build and start everything:
```bash
docker-compose up --build
```

2. Open:
- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- API docs: http://localhost:8000/docs

### Run locally (no Docker)

#### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate  # Windows: .\venv\Scripts\activate
pip install -r requirements.txt

# Start the API
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# In another terminal, start Celery
celery -A app.tasks.celery_config worker --loglevel=info --beat
```

The database starts empty: every job comes from a live scrape. Use "Fetch latest jobs" in the UI, or:

```bash
curl -X POST http://127.0.0.1:8000/jobs/refresh -H "Content-Type: application/json" -d '{}'
```

#### Frontend

```bash
cd frontend
npm install --legacy-peer-deps
npm run dev
```

## API

Swagger UI: http://localhost:8000/docs · ReDoc: http://localhost:8000/redoc

### Jobs
- `GET /jobs` — list, supports `search` / `location` / `source` / `employment_type` / `remote_type` / `sort_by` / `order` / `skip` / `limit`; total in the `X-Total-Count` header
- `GET /jobs/{id}` — single job
- `GET /jobs/stats/summary` — totals, new-this-week (by `post_time`) and per-source counts
- `GET /jobs/stats/analytics` — everything the dashboard needs
- `GET /jobs/sources` — configured sources and how many rows each contributed
- `POST /jobs/refresh` — scrape now; body may contain `sources` / `keywords` / `location` / `limit`

### AI matching
- `GET /ai/config` — current status (masked key, never the raw value)
- `PUT /ai/config` — save `api_key` / `base_url` / `model`
- `DELETE /ai/config` — remove the key and disable AI features
- `POST /ai/test` — connectivity check
- `POST /ai/match` — `{job_id, resume_text, force}`; returns `409 ai_not_configured` without a key
- `GET /ai/analyses?job_id=` — previous analyses
- `GET /ai/providers` — provider presets
- `GET /ai/models?base_url=` — model catalogue for a provider

### Users
- `POST /users` — register
- `POST /users/login` — returns a JWT
- `GET /users/me` — requires `Authorization: Bearer <token>`

## Database

### Main tables
- `users` — accounts
- `jobs` — postings (unique index on `source + apply_link`)
- `companies` — created automatically while scraping
- `skills` — registered automatically while scraping
- `ai_analyses` — AI match results
- `app_settings` — runtime config (AI key / base URL / model)

### Migrations
```bash
cd backend
python -m app.migrate   # idempotent: adds columns, indexes, backfills updated_at
```
The same upgrade runs once at service startup.

## Configuration

### Scraping
All three scrapers live in `backend/app/scrapers/` and hit the real sites — there is no bundled sample data.

| Source | How it reads | Notes |
| --- | --- | --- |
| SEEK NZ | `nz.seek.com/api/jobsearch/v5/search` JSON | Public search endpoint, no auth; `www.seek.co.nz/api/...` 308-redirects to `nz.seek.com` |
| LinkedIn | `linkedin.com/jobs-guest/jobs/api/...` HTML | Guest fragments visible without login; the whole list is parsed, descriptions are only fetched for the first 8 to avoid throttling |
| SJS | Headless Chrome renders `student.sjs.co.nz/jobs?find={"native":"1","classifications":["information-communication-technology"]}` | That `find` parameter is what SJS's own Classification filter writes into the URL ("Information & Communication Technology"), so the whole ICT category comes back instead of guessing with keywords. The JSON API needs SigV4 signing, hence the browser render. Set `CHROME_PATH` to pick a browser |

**Entry-level only**: titles go through the level classifier in `app/services/job_filters.py` —
`senior / snr / sr / lead / principal / staff / manager / director / architect / co-founder / 4+ years` are treated as senior,
`intermediate / mid-level` as mid, and neither is stored; `junior / graduate / intern / entry / trainee / student` are marked as entry,
and titles with no level word are kept (most junior roles never say "Junior"). The number dropped is returned as `filtered` by `POST /jobs/refresh`.

- A failing source never breaks the others; each reports `fetched / inserted / skipped / filtered / error`
- Deduplication plus company/skill registration happen in `app/services/job_service.py`
- SJS does not publish employer names, so `company` is `Not disclosed`; the detail link has the full listing
- SJS keyword arguments are ignored: the classification is already exactly ICT, and adding keywords only narrows it to nothing

### Analytics endpoint
`GET /jobs/stats/analytics` returns every distribution the dashboard needs: platform, region (location normalised to the 16 NZ regions),
role type (engineer / support / test / data / other), employment type, work mode, seniority, top companies and the last 14 days of postings.

### AI configuration
Two options, either works:
1. Enter the key on `/settings` (stored in `app_settings`; OpenAI / DeepSeek / Moonshot / OpenCode Zen and any compatible endpoint)
2. Set `OPENAI_API_KEY`, `OPENAI_BASE_URL` and `OPENAI_MODEL` in `.env`

With neither, `/ai/config` returns `configured: false` and job pages show `No API configured`.

### Celery
- Schedule: `backend/app/tasks/celery_config.py`
- Scrape task: `backend/app/tasks/scrape_tasks.py`

## Deployment

### Vercel (frontend)
1. Push the `frontend` directory to GitHub
2. Import the project in Vercel
3. Set the environment variables

### Railway (backend)
1. Connect the GitHub repository
2. Deploy with the Dockerfile
3. Set the environment variables

### Environment variables
Set these in production:
- `DATABASE_URL`
- `REDIS_URL`
- `SECRET_KEY`

## Development

### Adding a job source
1. Create a scraper in `backend/app/scrapers/`
2. Subclass `BaseScraper`
3. Implement `scrape`
4. Register it in `scrape_tasks.py` and add the source to `JobSource`

### Extending the frontend
- Reuse the shadcn/ui components
- Add components under `components/`
- Add pages under `app/`

## Notes

- Scraping must respect each site's robots.txt and terms of service
- Keep credentials in environment variables in production
- Back up the database regularly

## License

MIT

## Contributing

Issues and pull requests are welcome.
