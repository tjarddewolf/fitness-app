# Fitboii — UI Design & Build Guidelines

Source of truth: the interactive prototype canvas `fitness-ui-prototype` in Vibe Work.
This document is the build spec for the Vibe CLI agent. Follow it together with `AGENTS.md`.

## 1. Stack & project setup (build order)

1. Inside the existing repo (FastAPI backend), create the frontend:
   `npm create vite@latest frontend -- --template react` (or the repo's preferred React setup), TypeScript.
2. Install: `react-router-dom`, `recharts`, and shadcn/ui (`npx shadcn@latest init` + `add button input label card badge dialog popover textarea`).
3. Tailwind CSS with the dark navy theme below as the only theme (dark mode base, no light mode yet).
4. Serve the built frontend from FastAPI as static files, or via nginx on the FreeBSD host (see §9).
5. Existing backend endpoints: `/api/exercises` (2,876-row catalog from the spreadsheet), `/api/logs` (POST workout logs). Do not change their schemas; extend as listed in §8.

## 2. Design system (dark navy theme)

| Role | Value | Notes |
|---|---|---|
| Base background | `#0a1220` | page bg, subtle radial glow `#16243f` at top |
| Surface | `#0f1b33` | cards, popups |
| Raised | `#16243f` | inputs, chips, buttons-on-cards |
| Borders | `slate-800` (cards) / `slate-700` (inputs) | |
| Text | `slate-100` primary, `slate-400` muted, `slate-500` faint | never pure white |
| Accent | teal-400 `#2dd4bf` / teal-500 `#14b8a6` | brand, active nav, primary buttons (dark text on teal) |
| Success | emerald-400/500 | completed ✓, positive deltas |
| Danger | rose-400 | delete buttons, negative deltas |
| Charts | teal for weight bars, violet `#a78bfa` for reps/bodyweight, ticks `#94a3b8`, axis `#334155`, dark tooltip boxes | |

Semantics: emerald/rose are only ever semantic (done/not-done, up/down), never decorative.
App name: **Fitboii** (rendered "Fit" in slate-100 + "boii" in teal-400).

## 3. App shell

- Sticky header, `bg-[#0a1220]/90 backdrop-blur`, bottom border slate-800.
- Logo "Fitboii" left; nav pills: **Log, History, Daily, Progress, Me**. Active = teal-500 bg, slate-950 text; inactive = slate-400, hover slate-800.
- Max width `max-w-3xl`, mobile-first, all controls ≥ h-9 tap targets.

## 4. Screens

### 4.1 Log (default route `/`)
Top bar: workout name input (default `YYYYMMDD Workout`, editable), exercise picker, progress badge (`x/y done · n sets · volume kg`), mono timer badge (elapsed since mount + start time), "↩ See previous workout" button.
- **Exercise picker**: search input; on focus opens dropdown with two chip filter rows:
  - Row 1: All · Push · Pull · Legs · Core. Category derived from body part (Chest/Shoulders/Triceps/Neck→Push; Lats/Middle Back/Lower Back/Traps/Biceps/Forearms→Pull; Quads/Hamstrings/Glutes/Calves/Abductors/Adductors→Legs; Abdominals→Core). Chips carry a colored dot (Push rose, Pull emerald, Legs sky, Core orange).
  - Row 2: All body parts · the real 17 body-part values.
  - Enter picks first result; Esc closes; clicking outside closes (focus-leave check).
- **Exercise cards**: drag-to-reorder (dnd-kit in production for touch support), ⠿ handle, circular ✓ toggle. Completing collapses the card to a one-line-per-set summary with "open to edit". Sets grid: Reps, Weight(kg), RIR, Rest (default from settings). Delete set ✕ (rose). Volume badge per exercise.
- **Prefill**: adding an exercise or set pre-fills reps+kg from the last set of the previous session (`GET /api/logs/last?exercise_id=`), hint on the Add set button "(last: 8 reps / 82.5 kg)".
- **+ Add exercise** button at the bottom (dashed, half width) next to **Save workout** (teal, half width). Clicking + opens the picker with search focused immediately.
- **Save workout** opens a confirmation dialog: workout summary (name, done/total, sets, volume, elapsed), warning that saving ends the timer, buttons "Keep training" / "Save & quit" (POSTs then routes to Progress).
- Session notes textarea at the bottom.

### 4.2 History (`/history`)
- Filter bar: From/To date inputs, quick presets 1w/1m/3m/All, and **⬇ Export** (CSV of the filtered workouts: date, workout, exercise, set, reps, weight_kg, rir, rest).
- Workout rows: name, date, set count, small list of exercises. Click expands the workout into the same exercise cards as Log, but all in completed state, read-only. Most recent workout expanded by default.

### 4.3 Daily (`/daily`)
One card per day: Bodyweight(kg), Sleep(h), Calories, Protein(g) inputs; recovery emoji scale 😄🙂😐😕😖 (happy→unhappy, left to right), teal when selected; notes; Save check-in button. Separate from workout logs: a missed check-in never blocks a workout.

### 4.4 Progress (`/progress`)
- Three stat cards: Weekly volume, Bodyweight, Sessions (4 weeks).
- **Exercise improvement** card: the 5 most-done exercises by number of times recorded in the past 3 months, as clickable pills with improvement % (e1RM proxy `kg×(1+reps/30)`, bodyweight falls back to reps). Selecting a pill shows a bar chart of that exercise: top-set kg (teal) + total reps (violet) per session, dual Y-axes in production.
- If no data in 90 days, fall back to shorter windows (90→30→7 days); if none, show empty state.
- Bodyweight trend bar chart (violet).

### 4.5 Me (`/account`)
- Account: email, role badge (Admin), change password, manage invites.
- Settings: units kg/lbs, default rest, weekly session goal.
- Export data: choice of Custom date range (default last 3 months) or Everything (all workouts + daily check-ins). Button exports CSV. Backend endpoint: `GET /api/export?scope=range|all&from=&to=` streaming CSV.

## 5. Component inventory
`ExercisePicker`, `ExerciseBlock` (also used read-only/completed in History), `ExerciseInfo` popover (ⓘ how-to: description, muscle group, equipment, level), `Chip`, stat cards, confirmation dialog, history row, CSV export (client download or backend stream).

## 6. Data contracts
- Exercise: `id, name, muscle_group (body part, 17 values), equipment, type, level, description`.
- WorkoutLog: existing `sets_json, volume_kg, log_date` + add `name`, `started_at`, `duration_s`, `notes`, and explicit set/exercise order.
- New: `daily_metrics` table (`date unique, bodyweight_kg, calories, protein_g, sleep_h, recovery 1-5, notes`).
- New: user settings (units, default rest, weekly goal).

## 7. Build order for the CLI agent
1. Scaffold React app + install deps (§1).
2. Theme + app shell + routing (5 tabs).
3. Log screen (picker → cards → sets → prefill → drag → collapse → save dialog).
4. History (list, expand, date filters, export).
5. Daily check-in.
6. Progress (stat cards, exercise improvement, charts).
7. Me (account, settings, export).
8. Wire to backend endpoints (§8), run tests.

## 8. Backend additions implied by the design
- `GET /api/logs?from=&to=&limit=` (history list), `GET /api/logs/last?exercise_id=` (prefill).
- `GET /api/export?scope=range|all&from=&to=` (CSV stream).
- New `daily_metrics` table + CRUD (one entry per day).
- Settings storage; workout `name/started_at/duration_s/notes` fields.

## 9. Deployment notes (FreeBSD VPS, self-managed, Amsterdam)
- Frontend: static build behind nginx (or served by FastAPI `/static`). TLS via certbot or Caddy.
- Backend: uvicorn via rc.d script or supervisord (no systemd).
- Set `TZ=Europe/Amsterdam` for the backend process so log dates, daily check-ins and workout names use local dates.
- CSV export is a plain streamed response: no workers/cron needed.
- ZFS snapshots of the DB directory for free history rollback.
