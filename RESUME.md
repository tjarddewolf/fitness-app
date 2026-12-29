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

**Steps §7.1–§7.5 are complete and verified. Next up: §7.6 (Progress).**

Completed:
- §7.1: `frontend/` scaffolded with Vite + React 19 + TypeScript; react-router-dom, recharts, Tailwind 4, shadcn/ui (button, input, label, card, badge, dialog, popover, textarea); Vitest + jsdom + Testing Library; `@` alias.
- §7.2: dark navy-only theme in `src/index.css` (CSS vars mapped to DESIGN.md §2 palette; `class="dark"` on `<html>`; title "Fitboii"; radial glow on body). App shell in `src/components/AppShell.tsx` (sticky header, Fit/boii logo, 5 nav pills, teal-500 active). Routes `/`, `/history`, `/daily`, `/progress`, `/account` in `src/App.tsx` (`AppRoutes` exported separately for MemoryRouter tests).
- §7.3: Log screen complete — `src/lib/types.ts`, `src/lib/exercises.ts` (real 17 body parts from the CSV; "Quadriceps" not "Quads"; Push/Pull/Legs/Core mapping), `src/lib/workout.ts` (reducer), `src/lib/workout-utils.ts` (stats/format/e1rm/toISODate), `src/components/ExercisePicker.tsx`, `src/components/ExerciseBlock.tsx` (edit + collapsed + `readOnly` modes), `src/screens/LogScreen.tsx` (timer, progress badge, dnd-kit drag reorder, prefill, save dialog → /progress, notes).
- §7.4: History screen complete — `src/screens/HistoryScreen.tsx` (From/To date inputs, 1w/1m/3m/All presets, ⬇ Export, rows sorted date-desc, most recent expanded by default, exclusive accordion into read-only `ExerciseBlock` cards). `src/lib/csv.ts` (`workoutsToCsv` + `downloadCsv`). `api.listWorkouts` stub (4 sample sessions at 2/5/12/40 days ago).
- §7.5: Daily check-in complete — `src/screens/DailyScreen.tsx` (today's card: Bodyweight/Sleep/Calories/P Protein inputs, recovery emoji scale, notes, Save check-in with "✓ Saved" feedback that clears on edit; prefills an existing entry for today). `DailyMetric` type in `types.ts`; `api.getDailyMetric`/`saveDailyMetric` stubs backed by an in-memory Map (persists across visits while stubbed). `NumberInput` extracted to shared `src/components/NumberInput.tsx` (used by ExerciseBlock + DailyScreen; keeps local text state for decimal typing, commits `emptyValue` when cleared; mount only after async prefill resolves).
- `src/lib/api.ts` is entirely **dev stubs** (sample catalog of 17 real CSV rows, `getLastSet` → null, `saveWorkout` no-op, `listWorkouts` sample data, daily metrics in-memory). §7.8 replaces them with real fetch calls; tests mock this module.
- Fixed `tsconfig.app.json`: removed `baseUrl` (removed in TypeScript 7). Typecheck: `npx tsc --noEmit -p tsconfig.app.json`.

Last verified results (system Node, no PATH prefix):
- Frontend: `npm test` — **106 tests passed** (12 files).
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

## Immediate next actions

1. §7.6 Progress (`/progress`): three stat cards (Weekly volume, Bodyweight, Sessions — 4 weeks); exercise improvement card (5 most-done exercises past 3 months as clickable pills with improvement % — `e1rm` helper already in `workout-utils.ts`; bodyweight exercises fall back to reps); selecting a pill shows a bar chart (top-set kg teal + total reps violet per session, recharts); fallback windows 90→30→7 days, else empty state; bodyweight trend bar chart (violet). Add `api` stubs (e.g. `listProgress`) with sample data; mock in tests.
2. Then §7.7 Me (account, settings, export), §7.8/§8 backend wiring — in order, tests after each step.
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
- [ ] §7.6 Progress: stat cards, exercise improvement, charts
- [ ] §7.7 Me: account, settings, export
- [ ] §7.8/§8 Backend wiring and required backend additions; full test run

## Environment and commands

**Node: Ubuntu system Node v22.24.0 (`/usr/bin/node`, npm 10.9.9), first on PATH — satisfies Vite 8 and Vitest 5. Run all frontend commands directly, no PATH prefix.**

- The old user-local runtime at `~/.local/lib/nodejs/v22.14.0` is redundant (nothing references it).
- The Windows Node 14 at `/mnt/c/Program Files/nodejs` is later on PATH and never picked up. Do not use it.
- `~/.local/bin/pytest` resolves to the backend virtualenv's pytest.
- Run the app: frontend `cd frontend && npm run dev` (http://localhost:5173, standalone on stubs); backend `cd . && source .venv/bin/activate && uvicorn app.main:app --reload` (http://localhost:8000/docs, needs local Postgres).

## Current frontend caveats

- `src/screens/ProgressScreen.tsx` and `AccountScreen.tsx` are still placeholders (single heading); Log, History, Daily are fully implemented.
- `src/lib/api.ts` is entirely stubbed — no network calls anywhere yet; all backend wiring is §7.8.
- Drag-to-reorder is implemented with dnd-kit but only reducer-level reorder is unit-tested (no simulated drag in jsdom).
- History date filtering is client-side; §7.8 moves it to `GET /api/logs?from=&to=`.
- CSV export is a client-side blob download; §7.8 may switch to the backend stream `GET /api/export`.
- Daily metrics use an in-memory stub; §8 adds the `daily_metrics` table + CRUD.
- §7.1–§7.4 were committed and pushed as `d18f569`; §7.5 work is uncommitted at the time of this writing.
