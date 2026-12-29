# Fitness Tracker Backend

Multi-user fitness tracker (Phase 1: backend only). Personal project, extend as needed, stay lightweight.

## Stack
- Python FastAPI + SQLAlchemy async + PostgreSQL (asyncpg), JWT auth (python-jose), argon2 (passpass)
- Dev: SQLite/aiosqlite for tests; Postgres locally via `sudo -u postgres psql -d fitness`
- Tests: pytest + pytest-asyncio, run with `DATABASE_URL=sqlite+aiosqlite:///./test.db pytest`
- Server: `uvicorn app.main:app --reload`, docs at http://localhost:8000/docs

## Structure
- app/ (config, database, models, schemas, security, routers: auth/exercises/logs)
- scripts/seed_exercises.py (bulk-loads data/exercises.csv.gz, 2876 exercises; on_conflict_do_nothing on unique name; description must be coerced to "")
- Signup is invite-link only; first admin promoted via SQL

## Conventions
- Keep endpoints user-scoped; WorkoutLog stores sets_json with per-set RIR
- Use exact copy-paste commands; user runs on WSL Ubuntu, Python 3.14
- Deployment target later: OpenBSD (openbsd.amsterdam), relayd/httpd TLS
