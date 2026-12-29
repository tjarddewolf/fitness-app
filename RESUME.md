# Fitboii frontend — session handoff

## Restart prompt

```text
Read RESUME.md, DESIGN.md, and AGENTS.md. Continue the frontend build from the recorded next action. Batch commands where practical, and stop rather than retrying if an approval is denied.
```

## Objective and constraints

- Scaffold the React frontend per `DESIGN.md` §1 and implement §7 in order, running tests after every step.
- Read `DESIGN.md` and `AGENTS.md` before continuing; they are the source of truth for the UI and backend conventions.
- Preserve the existing backend endpoint schemas. Backend additions are planned for §7.8/§8.
- The user is frustrated by repeated approval prompts. Batch independent checks where practical, do not bypass approvals, and stop on denial.
- Do not commit environment/secrets files (`.env` is gitignored; never stage it).

## Current state

**§7.1–§7.8 are complete, merged (PR #6 @ `9811c81`), end-to-end verified against the live dev stack, and the production build passes. Next: manual browser click-through + optional follow-ups (see Immediate next actions).**

Completed:
- §7.1: `frontend/` scaffolded with Vite + React 19 + TypeScript; react-router-dom, recharts, Tailwind 4, shadcn/ui (button, input, label, card, badge, dialog, popover, textarea); Vitest + jsdom + Testing Library; `@` alias.
- §7.2: dark navy-only theme in `src/index.css` (CSS vars mapped to DESIGN.md §2 palette; `class="dark"` on `<html>`; title "Fitboii"; radial glow on body). App shell in `src/components/AppShell.tsx` (sticky header, Fit/boii logo, 5 nav pills, teal-500 active). Routes `/`, `/history`, `/daily`, `/progress`, `/account` in `src/App.tsx` (`AppRoutes` exported separately for MemoryRouter tests).
- §7.3: Log screen complete — `src/lib/types.ts`, `src/lib/exercises.ts` (real 17 body parts from the CSV; "Quadriceps" not "Quads"; Push/Pull/Legs/Core mapping), `src/lib/workout.ts` (reducer), `src/lib/workout-utils.ts` (stats/format/e1rm/toISODate), `src/components/ExercisePicker.tsx`, `src/components/ExerciseBlock.tsx` (edit + collapsed + `readOnly` modes), `src/screens/LogScreen.tsx` (timer, progress badge, dnd-kit drag reorder, prefill, save dialog → /progress, notes).
- §7.4: History screen complete — `src/screens/HistoryScreen.tsx` (From/To date inputs, 1w/1m/3m/All presets, ⬇ Export, rows sorted date-desc, most recent expanded by default, exclusive accordion into read-only `ExerciseBlock` cards). `src/lib/csv.ts` (`workoutsToCsv` + `downloadCsv`). `api.listWorkouts` stub (4 sample sessions at 2/5/12/40 days ago).
- §7.5: Daily check-in complete — `src/screens/DailyScreen.tsx` (today's card: Bodyweight/Sleep/Calories/Protein inputs, recovery emoji scale, notes, Save check-in with "✓ Saved" feedback that clears on edit; prefills an existing entry for today). `DailyMetric` type in `types.ts`; `api.getDailyMetric`/`saveDailyMetric` stubs backed by an in-memory Map (persists across visits while stubbed). `NumberInput` extracted to shared `src/components/NumberInput.tsx` (used by ExerciseBlock + DailyScreen; keeps local text state for decimal typing, commits `emptyValue` when cleared; mount only after async prefill resolves).
- §7.6: Progress complete — `src/screens/ProgressScreen.tsx` (3 stat cards: weekly volume / latest bodyweight / sessions-4-weeks; exercise improvement pills ranked by sessions with e1RM-based improvement %, default-selects the most-done pill, click switches the chart; recharts bar chart with dual Y-axes, top-set kg teal + total reps violet; bodyweight trend bar chart violet with padded Y domain; empty states). Pure logic in `src/lib/progress.ts` (window chain, `topExercises`, `weeklyVolume`, `sessionCount`, `bodyweightSeries`, `latestBodyweight`) with 13 unit tests. `api.listDailyMetrics` stub added; the in-memory daily store is seeded with 5 past days (today left empty) so Progress is demoable. `src/test/setup.ts` gained a ResizeObserver stub for recharts in jsdom. Screen tests mock recharts with data-exposing stand-ins.
- §7.7: Me screen complete — `src/screens/AccountScreen.tsx` (account info + Admin role badge; change password with min-10 validation; admin invite management: list with Active/Used/Expired statuses, create invite, shareable `/register/{token}` link + copy button; settings form: units kg/lbs, default rest, weekly goal with "✓ Saved" feedback; export data: Custom range default last 3 months or Everything, combined CSV via `buildExportCsv` in `src/lib/csv.ts` — unified `type,date,workout,...,notes` schema with workout + daily rows). Settings state: `src/lib/settings-context.ts` (context + `useSettings` + DEFAULT_SETTINGS, pure TS) + `src/lib/settings.tsx` (SettingsProvider only — split to satisfy only-export-components lint). `LogScreen` now uses `settings.defaultRestS` (was a constant); `ProgressScreen` Sessions card shows `goal ${weeklyGoal * 4}`. API stubs: `getAccount`, `changePassword`, `listInvites`/`createInvite` (in-memory store), `getSettings`/`saveSettings` (in-memory).
- `src/lib/api.ts` is entirely **dev stubs** (sample catalog of 17 real CSV rows, `getLastSet` → null, `saveWorkout` no-op, `listWorkouts` sample data, daily metrics in-memory). §7.8 replaces them with real fetch calls; tests mock this module.
- Fixed `tsconfig.app.json`: removed `baseUrl` (removed in TypeScript 7). Typecheck: `npx tsc --noEmit -p tsconfig.app.json`.

- Guest catalog follow-up (current uncommitted change): `frontend/src/lib/guest-catalog.ts` contains all **2,876** source exercises and is lazy-loaded only when `api.listExercises()` is called without a JWT. `scripts/generate_guest_catalog.py` regenerates it from `data/exercises.csv.gz`; deterministic guest IDs and the original `sample-01`…`sample-17` IDs preserve existing guest data. The backend `GET /api/exercises` remains authentication-protected. The catalog is shipped to guest browsers, so it is not secret from someone inspecting the frontend bundle.

Last verified results (system Node, no PATH prefix):
- Frontend focused catalog/API tests: `npm test -- src/lib/api.test.ts` — **14 passed**.
- Frontend full suite: **166 tests passed across 19 files**, but Vitest exits 1 for **2 pre-existing unhandled rejections** in `App.test.tsx` (the stored-token case renders real API calls without a fetch mock). The identical errors reproduce on an untouched `HEAD` archive; they are not caused by the guest-catalog change.
- Frontend typecheck: `npx tsc --noEmit -p tsconfig.app.json` — **clean**.
- Frontend lint: **0 errors, 2 warnings** (pre-existing generated shadcn `only-export-components` warnings for button/badge variant exports).
- Backend: `DATABASE_URL=sqlite+aiosqlite:///./test.db pytest` — **18 passed, zero warnings**.
- `npm run build` — **passes** (3,001 modules). Main JS 898.92 kB (273.65 kB gzip), separate lazy guest catalog 891.20 kB (170.52 kB gzip), CSS 47.01 kB (9.64 kB gzip). The catalog marker is present only in the guest chunk. The existing chunk-size warning remains non-blocking.
- Independent validation compared all 2,876 generated rows with the CSV, checked unique IDs and normalized descriptions, and confirmed regeneration is byte-for-byte deterministic.

Approval denials (do not retry the same routes):
- `rm` of Vite demo leftovers (`src/App.css`, `src/assets/*`, `public/icons.svg`) was denied early on; they were later committed as-is (unreferenced, harmless).
- `npm run build` was denied in an early session, but was explicitly approved later and now passes; do not treat the old denial as a current blocker.

No backend source files have been changed.

## Open interpretation points (confirm with user if touched)

- **Recovery scale mapping (§7.5):** DESIGN.md says "recovery 1-5" + emojis "😄🙂😐😕😖 happy→unhappy left to right". Implemented as left-to-right = values 1–5 in order: **1 = 😄 best … 5 = 😖 worst** (see `RECOVERY_OPTIONS` in `DailyScreen.tsx`; flip the array if 5 should be best).
- **"One card per day" (§4.3):** implemented as today's check-in card only (prefilled if an entry exists). No day picker/backfill UI yet — add if the user wants to fill missed days.
- **Window fallback (§4.4):** DESIGN.md says "if no data in 90 days, fall back to shorter windows (90→30→7)", but shorter windows are subsets of the 90-day window, so the fallbacks can never fire — implemented the chain as written (`WINDOW_CHAIN` in `src/lib/progress.ts`, documented in a comment). If the intent was to reach *older* data, widen the chain (e.g. [90, 180, 365]).
- **Exercise chart default (§4.4):** the most-done exercise pill is selected by default (design only says "selecting a pill shows a chart").
- **Export scope (§4.5):** both scopes include workouts AND daily check-ins; "Custom range" filters both by from/to (default last 3 months), "Everything" includes all. The design's parenthetical "(all workouts + daily check-ins)" only clarifies Everything; range including both was the chosen interpretation.
- **Units setting (§4.5):** stored and editable but unit conversion is NOT applied across screens yet (noted in the Settings UI); default rest and weekly goal ARE applied (Log screen, Progress Sessions card).

## End-to-end verification (done, against the live dev stack)

- Dev Postgres migrated with ALTER TABLEs (non-destructive); the user's own uvicorn (`--reload`, :8000) and vite (:5173) were already running with current code — all checks went through them.
- **22/22 API checks passed** (`/tmp/e2e.py`, httpx against :8000): register via invite, /me, catalog total 2876 + field shape, POST /api/workouts grouped response (positions, rest_s), GET /api/workouts, /api/logs/last prefill, daily PUT/GET/list, settings defaults + PUT + persistence, export CSV (header schema, workout + daily rows, range filter), no-token → 401.
- **Admin flows passed**: create/list invites, change password (204) + login with new password, wrong current password → 400.
- **Vite + proxy passed**: :5173 serves the app (`<title>Fitboii</title>`, react-refresh active); `/api/*` through :5173 reaches the backend with the Authorization header intact (workouts total 1).
- Note: `/health` is NOT under `/api`, so it is not proxied (expected; the frontend never calls it).
- **Production build verified** (previously the one remaining gap): `npm run build` (`tsc -b && vite build`) passes — 2,999 modules, dist JS 899.71 kB (273.56 kB gzip) + CSS 46.69 kB (9.60 kB gzip); `vite preview` serves the bundle (index.html + hashed assets, HTTP 200). One non-blocking warning: JS chunk > 500 kB (mostly recharts) — code-splitting is a future option, not needed at personal scale.

## Immediate next actions

1. **Manual browser click-through** (servers running: the user's own uvicorn `--reload` on :8000 and vite on :5173): open http://localhost:5173. The e2e user was deleted during post-e2e cleanup (2026-06-25), so those credentials no longer work. To log in: register a fresh account with the remaining invite token (`SELECT token FROM invite_links;` → open `http://localhost:5173/register/<token>`), then promote to admin via SQL if needed (`UPDATE users SET is_admin=true WHERE email='...';`). Click through Log → History → Daily → Progress → Me; also try "Continue as guest" in a private window (guest data persists in localStorage across reloads).
2. **Optional follow-ups** (not implemented, flag if wanted):
   - Guest → account data migration on first login (currently guest localStorage data is NOT synced; the Me screen says so). Guest catalog IDs are browser-local and are not backend UUIDs, so migration would need name-based matching or a separate mapping.
   - Unit conversion (kg/lbs) across screens — setting is stored but not applied.
   - Optional: main JS chunk is 898.92 kB (273.65 kB gzip, mostly recharts) — code-split if it ever matters. The 2,876-row guest catalog is already split into its own lazy chunk.
3. **Regenerate the guest catalog after changing `data/exercises.csv.gz`** (from the repository root): `python3 scripts/generate_guest_catalog.py`. Commit the generated `frontend/src/lib/guest-catalog.ts` together with the CSV change.
4. **Dev DB was migrated non-destructively** (ALTER TABLE ADD COLUMN for users/workout_logs + index; daily_metrics already existed) — the drop/recreate path was NOT needed. Existing seed data (2,876 exercises, 1 invite) preserved.

Reference commands — frontend checks (system Node is on PATH, no prefix needed):

```bash
cd /home/tjard/code/fitness-app/frontend
npm test
npm run lint
npx tsc --noEmit -p tsconfig.app.json
npm run build
```

Backend tests:

```bash
cd /home/tjard/code/fitness-app
DATABASE_URL=sqlite+aiosqlite:///./test.db pytest
```

## Remaining §7 build order

- [x] §7.1 Scaffold + deps + smoke test
- [x] §7.2 Theme + app shell + five-tab routing
- [x] §7.3 Log screen: picker → cards → sets → prefill → drag → collapse → save dialog
- [x] §7.4 History: list, expand, date filters, CSV export
- [x] §7.5 Daily check-in
- [x] §7.6 Progress: stat cards, exercise improvement, charts
- [x] §7.7 Me: account, settings, export
- [x] §7.8 Phase A: backend additions (workouts sessions, logs/last, daily CRUD, settings, password, CSV export) — 18 backend tests passing, committed `e0ecdc6`
- [x] §7.8 Phase B: frontend wiring + auth + guest mode — 165 frontend tests passing, uncommitted
- [ ] End-to-end run against live backend + commit/PR

## Environment and commands

**Node: Ubuntu system Node v22.24.0 (`/usr/bin/node`, npm 10.9.9), first on PATH — satisfies Vite 8 and Vitest 5. Run all frontend commands directly, no PATH prefix.**

- The old user-local runtime at `~/.local/lib/nodejs/v22.14.0` is redundant (nothing references it).
- The Windows Node 14 at `/mnt/c/Program Files/nodejs` is later on PATH and never picked up. Do not use it.
- `~/.local/bin/pytest` resolves to the backend virtualenv's pytest.
- Run the app: frontend `cd frontend && npm run dev` (http://localhost:5173, standalone on stubs); backend `cd . && source .venv/bin/activate && uvicorn app.main:app --reload` (http://localhost:8000/docs, needs local Postgres).

## Current frontend caveats

- All five screens (Log, History, Daily, Progress, Me) plus Login/Register are implemented; no placeholders remain.
- `src/lib/api.ts` is a **facade**: guest mode (no JWT) persists to localStorage (`fitboii_guest_workouts` / `fitboii_guest_daily` / `fitboii_guest_settings`) and lazy-loads the full 2,876-row bundled catalog from `src/lib/guest-catalog.ts`; logged-in mode fetches the real backend with the JWT from `fitboii_token` — **verified end-to-end against the live backend** (see above). Auth state: `src/lib/auth.ts` + `src/lib/auth-provider.tsx`; guard in `App.tsx`. Vite dev proxy: `/api` → `http://localhost:8000` (verified through :5173).
- Guest limitations: no guest→account migration, data per-browser in localStorage, and the bundled catalog is visible to anyone who inspects the guest frontend chunk. The backend catalog endpoint remains private.
- Build verified: `npm run build` + `vite preview` both pass (see End-to-end verification). `dist/` is gitignored.
- Drag-to-reorder is implemented with dnd-kit but only reducer-level reorder is unit-tested (no simulated drag in jsdom).
- History/Progress date filtering is still client-side (server params exist and are wired in `listWorkouts`; screens filter locally — fine at personal scale).
- Me export uses the backend stream when logged in and client-side CSV in guest mode (both verified).
- Backend now has: workout session fields on `workout_logs` (session_id, workout_name, started_at, duration_s, position, session_notes), settings columns on `users` (units, default_rest_s, weekly_goal), `daily_metrics` table, and routers `workouts`/`daily`/`export` plus new auth/logs endpoints. Existing `/api/logs` per-exercise endpoints are unchanged for compatibility.
- §7.1–§7.8 are merged to `main` (PRs #1, #4, #5, #6 @ `9811c81`; PR #2 was merged then reverted via PR #3 — see git history). Working tree clean on `main` at the time of this writing.
