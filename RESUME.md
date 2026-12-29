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

**Steps §7.1–§7.7 are complete and verified — all five screens are implemented. Next up: §7.8/§8 (backend wiring, the final step).**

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

Last verified results (system Node, no PATH prefix):
- Frontend: `npm test` — **139 tests passed** (16 files).
- Frontend typecheck: `npx tsc --noEmit -p tsconfig.app.json` — **clean**.
- Frontend lint: **0 errors, 2 warnings** (pre-existing generated shadcn `only-export-components` warnings for button/badge variant exports).
- Backend: `DATABASE_URL=sqlite+aiosqlite:///./test.db pytest` — **4 tests passed** (pre-existing `anyio_backend` config warning).
- `npm run build` has **never run** — denied by the approval callback in an earlier session; do not retry without explicit approval, and never report it as passing.

Approval denials (do not retry the same routes):
- `rm` of Vite demo leftovers (`src/App.css`, `src/assets/*`, `public/icons.svg`) was denied early on; they were later committed as-is (unreferenced, harmless).
- `npm run build` denied in a previous session (see above).

No backend source files have been changed.

## Open interpretation points (confirm with user if touched)

- **Recovery scale mapping (§7.5):** DESIGN.md says "recovery 1-5" + emojis "😄🙂😐😕😖 happy→unhappy left to right". Implemented as left-to-right = values 1–5 in order: **1 = 😄 best … 5 = 😖 worst** (see `RECOVERY_OPTIONS` in `DailyScreen.tsx`; flip the array if 5 should be best).
- **"One card per day" (§4.3):** implemented as today's check-in card only (prefilled if an entry exists). No day picker/backfill UI yet — add if the user wants to fill missed days.
- **Window fallback (§4.4):** DESIGN.md says "if no data in 90 days, fall back to shorter windows (90→30→7)", but shorter windows are subsets of the 90-day window, so the fallbacks can never fire — implemented the chain as written (`WINDOW_CHAIN` in `src/lib/progress.ts`, documented in a comment). If the intent was to reach *older* data, widen the chain (e.g. [90, 180, 365]).
- **Exercise chart default (§4.4):** the most-done exercise pill is selected by default (design only says "selecting a pill shows a chart").
- **Export scope (§4.5):** both scopes include workouts AND daily check-ins; "Custom range" filters both by from/to (default last 3 months), "Everything" includes all. The design's parenthetical "(all workouts + daily check-ins)" only clarifies Everything; range including both was the chosen interpretation.
- **Units setting (§4.5):** stored and editable but unit conversion is NOT applied across screens yet (noted in the Settings UI); default rest and weekly goal ARE applied (Log screen, Progress Sessions card).

## Immediate next actions

1. §7.8/§8 backend wiring (the final step): replace every stub in `src/lib/api.ts` with real fetch calls — `GET /api/exercises` (catalog), `GET /api/logs?from=&to=` (history/progress), `GET /api/logs/last?exercise_id=` (prefill), `POST /api/logs` (save workout), daily metrics CRUD, settings storage, `GET /api/export?scope=range|all&from=&to=` (CSV stream), account/password/invites endpoints. Backend additions needed per DESIGN.md §8: workout `name/started_at/duration_s/notes` fields + explicit order, `daily_metrics` table + CRUD, settings storage, export endpoint. Also add auth (JWT login/register screens — the backend is invite-only; currently no auth UI exists at all). Run full frontend + backend test suites after wiring.
2. Before wiring, confirm with the user: auth flow scope (login/register screens were not in DESIGN.md §7 but the backend requires JWT for all endpoints).
3. Run frontend checks after each step (system Node is on PATH, no prefix needed):

```bash
cd /home/tjard/code/fitness-app/frontend
npm test
npm run lint
npx tsc --noEmit -p tsconfig.app.json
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
- [ ] §7.8/§8 Backend wiring and required backend additions; full test run

## Environment and commands

**Node: Ubuntu system Node v22.24.0 (`/usr/bin/node`, npm 10.9.9), first on PATH — satisfies Vite 8 and Vitest 5. Run all frontend commands directly, no PATH prefix.**

- The old user-local runtime at `~/.local/lib/nodejs/v22.14.0` is redundant (nothing references it).
- The Windows Node 14 at `/mnt/c/Program Files/nodejs` is later on PATH and never picked up. Do not use it.
- `~/.local/bin/pytest` resolves to the backend virtualenv's pytest.
- Run the app: frontend `cd frontend && npm run dev` (http://localhost:5173, standalone on stubs); backend `cd . && source .venv/bin/activate && uvicorn app.main:app --reload` (http://localhost:8000/docs, needs local Postgres).

## Current frontend caveats

- All five screens (Log, History, Daily, Progress, Me) are fully implemented; no placeholders remain.
- `src/lib/api.ts` is entirely stubbed — no network calls anywhere yet; all backend wiring is §7.8.
- Drag-to-reorder is implemented with dnd-kit but only reducer-level reorder is unit-tested (no simulated drag in jsdom).
- History date filtering is client-side; §7.8 moves it to `GET /api/logs?from=&to=`.
- CSV export is a client-side blob download; §7.8 may switch to the backend stream `GET /api/export`.
- Daily metrics use an in-memory stub; §8 adds the `daily_metrics` table + CRUD.
- §7.1–§7.4 were committed and pushed to `main` as `d18f569`. §7.5 merged via PR #1, §7.6 via PR #4 (PR #2 was merged then reverted via PR #3 — see git history). §7.7 work is on branch `feat/me` (based on `main` @ `76d372b`), uncommitted at the time of this writing.
