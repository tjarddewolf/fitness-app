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
   (auto-creates tables), then switch back to `production`.
   Alembic migrations can be added later.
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
