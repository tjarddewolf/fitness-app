# Fitness Tracker API

Lightweight FastAPI + PostgreSQL backend for multi-user weight-lifting tracking,
migrated from the original single-user Google Sheets tracker.

- **Exercise catalog**: 2,876 exercises with descriptions, packaged as
  `data/exercises.csv.gz` (118 KB, extracted from the original spreadsheet).
  Searchable by name, filterable by muscle group, equipment, type and level.
- **Personal logs**: each user logs their performed exercises (sets, reps, kg, RIR)
  in their own rows, strictly scoped by user ID.
- **Invite-only signup**: an admin generates invite links; users register via a
  shared link and log in with JWT.
- **Frontend**: served separately; this API is fully documented via OpenAPI at `/docs`.

## Requirements

- Python 3.11+
- PostgreSQL 15+ (on your OpenBSD server: `pkg_add postgresql-server`)

## Local development

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-test.txt
cp .env.example .env                 # edit DATABASE_URL + JWT_SECRET
python scripts/seed_exercises.py     # loads data/exercises.csv.gz (2,876 exercises)
uvicorn app.main:app --reload        # dev mode auto-creates tables
```

Interactive API docs: http://localhost:8000/docs

## Database schema upgrades

`create_all()` creates missing tables but does **not** alter existing tables. Before
running an updated app against an existing database, back it up and run the
schema migration with the app stopped:

```sh
set -a && source .env && set +a
PSQL_URL="${DATABASE_URL/postgresql+asyncpg:/postgresql:}"
pg_dump "$PSQL_URL" --format=custom --file=/tmp/fitboii-before-feedback.dump
.venv/bin/python scripts/migrate_feedback.py
```

This migration is idempotent. It adds the daily-check-in foreign key and
preferred-exercise structures, backfills same-day links, and initializes the five
default preferences only when all five catalog rows exist. If the catalog is
incomplete, initialization remains pending; seed the catalog and rerun the same
command (or reload preferences through the API). An intentional empty preference
list is never repopulated.

## Tests

```sh
DATABASE_URL=sqlite+aiosqlite:///./test.db pytest
```

Tests run on SQLite, no Postgres needed.

## Production (OpenBSD, openbsd.amsterdam)

1. Install packages: `pkg_add python3 py3-pip postgresql-server`.
2. Create the DB and user:
   ```sh
   doas -u postgres createuser -P fitness
   doas -u postgres createdb -O fitness fitness
   ```
3. Create tables: run the server once with `APP_ENV=development`
   (auto-creates missing tables), then switch back to `production`.
   For later schema changes, run the documented migration script before
   restarting the app; `create_all()` does not alter existing tables.
4. Run under OpenBSD's `rc.d`, behind `relayd`/`httpd` as a TLS-terminating
   reverse proxy to `uvicorn` bound to 127.0.0.1:8000.
5. Set in `.env`:
   - a strong `JWT_SECRET` (`openssl rand -hex 32`)
   - `allow_origins` restricted to your frontend URL (edit `app/main.py` CORS section)
6. First admin: promote your account once via SQL:
   ```sql
   UPDATE users SET is_admin = true WHERE email = 'you@example.com';
   ```

## API surface

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | invite token | Create account from invite link |
| POST | `/api/auth/login` | - | Get JWT |
| GET | `/api/auth/me` | JWT | Current user info |
| POST | `/api/auth/invites` | admin | Generate invite link |
| GET | `/api/auth/invites` | admin | List invites (usage status) |
| GET | `/api/exercises` | JWT | Paginated list + search/filter (muscle, equipment, type) |
| GET | `/api/exercises/{id}` | JWT | One exercise |
| POST | `/api/exercises` | admin | Add exercise to catalog |
| POST | `/api/logs` | JWT | Log a performed exercise (with sets incl. RIR) |
| GET | `/api/logs` | JWT | My logs, filter by date range / exercise |
| GET | `/api/logs/summary` | JWT | My totals (sessions, volume, date range) |
| DELETE | `/api/logs/{id}` | JWT | Delete one of my logs |
| GET | `/health` | - | Liveness check |

## Performance notes

- All queries are indexed (`users.email`, `exercises.name/muscle_group/equipment/type`,
  `workout_logs (user_id, log_date)`).
- Logs are scoped by user ID in every query, so multi-user access stays fast and isolated.
- For fuzzy exercise search, add a trigram index once you're on Postgres:
  ```sql
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  CREATE INDEX ix_exercises_name_trgm ON exercises USING gin (name gin_trgm_ops);
  ```
