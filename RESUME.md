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
- Preserve the pre-existing untracked files `DESIGN.md` and `DESIGN.md:Zone.Identifier`.

## Current state

**Steps §7.1–§7.4 are complete and verified. Next up: §7.5 (Daily check-in).**

Completed:
- §7.1: `frontend/` scaffolded with Vite + React 19 + TypeScript; react-router-dom, recharts, Tailwind 4, shadcn/ui (button, input, label, card, badge, dialog, popover, textarea); Vitest + jsdom + Testing Library; `@` alias.
- §7.2: dark navy-only theme in `src/index.css` (CSS vars mapped to DESIGN.md §2 palette; `class="dark"` on `<html>`; title "Fitboii"; radial glow on body). App shell in `src/components/AppShell.tsx` (sticky header, Fit/boii logo, 5 nav pills, teal-500 active). Routes `/`, `/history`, `/daily`, `/progress`, `/account` in `src/App.tsx` (`AppRoutes` exported separately for MemoryRouter tests).
- §7.3: Log screen complete — `src/lib/types.ts`, `src/lib/exercises.ts` (real 17 body parts from the CSV; "Quadriceps" not "Quads"; Push/Pull/Legs/Core mapping), `src/lib/workout.ts` (reducer), `src/lib/workout-utils.ts` (stats/format/e1rm/toISODate), `src/components/ExercisePicker.tsx`, `src/components/ExerciseBlock.tsx` (edit + collapsed + `readOnly` modes), `src/screens/LogScreen.tsx` (timer, progress badge, dnd-kit drag reorder, prefill, save dialog → /progress, notes).
- §7.4: History screen complete — `src/screens/HistoryScreen.tsx` (From/To date inputs, 1w/1m/3m/All presets, ⬇ Export, rows sorted date-desc with most recent expanded by default, exclusive accordion expansion into read-only `ExerciseBlock` cards). `src/lib/csv.ts` (`workoutsToCsv` — columns date, workout, exercise, set, reps, weight_kg, rir, rest; `downloadCsv` client-side blob download). `src/lib/api.ts` gained `listWorkouts` stub (4 sample sessions at 2/5/12/40 days ago, dates relative to today). Types `HistoryWorkout`/`HistoryExercise` in `types.ts`; helpers `historyWorkoutStats` + `toReadOnlyWorkoutExercise` in `workout-utils.ts`.
- `src/lib/api.ts` is entirely **dev stubs** (sample catalog of 17 real CSV rows, `getLastSet` → null, `saveWorkout` no-op, `listWorkouts` sample data). §7.8 replaces them with real fetch calls; tests mock this module.
- Fixed `tsconfig.app.json`: removed `baseUrl` (removed in TypeScript 7). Typecheck: `npx tsc --noEmit -p tsconfig.app.json`.

Last verified results (all with the system Node, no PATH prefix):
- Frontend: `npm test` — **97 tests passed** (10 files).
- Frontend typecheck: `npx tsc --noEmit -p tsconfig.app.json` — **clean**.
- Frontend lint: **0 errors, 2 warnings** (pre-existing generated shadcn `only-export-components` warnings for button/badge variant exports).
- Backend: `DATABASE_URL=sqlite+aiosqlite:///./test.db pytest` — **4 tests passed** (pre-existing `anyio_backend` config warning).
- `npm run build` has **never run** — denied by the approval callback in an earlier session; do not retry without explicit approval, and never report it as passing.

Approval denials (do not retry the same routes):
- `rm` of Vite demo leftovers (`src/App.css`, `src/assets/*`, `public/icons.svg`) was denied. Still present but unreferenced; harmless.
- `npm run build` denied in a previous session (see above).

No backend source files have been changed. No commit has been created.

## Immediate next actions

1. §7.5 Daily check-in (`/daily`): one card per day — Bodyweight(kg), Sleep(h), Calories, Protein(g) inputs; recovery emoji scale 😄🙂😐😕😖 (happy→unhappy left to right, teal when selected); notes; Save check-in button. Separate from workout logs. Add a `daily_metrics`-shaped type + `getDailyMetric`/`saveDailyMetric` stubs in `src/lib/api.ts` (backend table arrives in §8); mock in tests.
2. Then §7.6 Progress (stat cards, exercise improvement pills with e1rm % — `e1rm` helper already in `workout-utils.ts`, recharts bar charts), §7.7 Me (account, settings, export), §7.8/§8 backend wiring — in order, tests after each step.
3. Run frontend checks after each step (system Node is now on PATH, no prefix needed):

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
- [ ] §7.5 Daily check-in
- [ ] §7.6 Progress: stat cards, exercise improvement, charts
- [ ] §7.7 Me: account, settings, export
- [ ] §7.8/§8 Backend wiring and required backend additions; full test run

## Environment and commands

**Node: the Ubuntu system Node is now v22.24.0 (`/usr/bin/node`, npm 10.9.9) and first on PATH — the user upgraded it during this session. It satisfies Vite 8 (`^20.19 || >=22.12`) and Vitest 5 (`^22.12 || ^24 || >=26`). Run all frontend commands directly, no PATH prefix.**

- The old user-local runtime at `~/.local/lib/nodejs/v22.14.0` is now redundant (can be deleted if desired; nothing references it anymore).
- The Windows Node 14 at `/mnt/c/Program Files/nodejs` is still on PATH but later than `/usr/bin`, so it is never picked up. Do not use it.
- `~/.local/bin/pytest` resolves to the backend virtualenv's pytest.

## Current frontend caveats

- `src/screens/DailyScreen.tsx`, `ProgressScreen.tsx`, `AccountScreen.tsx` are still placeholders (single heading); `LogScreen.tsx` and `HistoryScreen.tsx` are fully implemented.
- `src/lib/api.ts` is entirely stubbed — no network calls anywhere yet; all backend wiring is §7.8.
- Drag-to-reorder is implemented with dnd-kit but only reducer-level reorder is unit-tested (no simulated drag in jsdom).
- History date filtering is client-side; §7.8 moves it to `GET /api/logs?from=&to=`.
- CSV export is a client-side blob download; §7.8 may switch to the backend stream `GET /api/export`.
- Vite demo leftovers (`src/App.css`, `src/assets/`, `public/icons.svg`) are unreferenced; deletion was denied.
- `frontend/` and this handoff are untracked. Review before committing; do not commit `DESIGN.md:Zone.Identifier` or any environment/secrets files.
