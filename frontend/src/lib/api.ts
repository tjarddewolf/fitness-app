import type {
  DailyMetric,
  Exercise,
  HistoryExercise,
  HistoryWorkout,
  InviteLink,
  LastSet,
  Settings,
  UserAccount,
  Workout,
  WorkoutSet,
} from './types'
import { toISODate } from './workout-utils'

/**
 * API layer — §7.8 wiring point.
 *
 * Until §7.8 these are dev stubs so the UI is usable standalone:
 * - listExercises returns a small sample catalog (real rows from data/exercises.csv.gz)
 * - getLastSet returns null (no previous sessions locally)
 * - saveWorkout resolves without persisting
 * - listWorkouts returns sample past sessions with dates relative to today
 *
 * §7.8 replaces them with fetch calls to the FastAPI backend:
 * - GET /api/exercises?page_size=200 (&q=&muscle_group=)
 * - GET /api/logs/last?exercise_id=
 * - POST /api/logs (plus the §8 workout-session fields)
 * - GET /api/logs?from=&to= (history; filtering moves server-side)
 */

const SAMPLE_CATALOG: Exercise[] = [
  { id: 'sample-01', name: 'Back squat', muscle_group: 'Quadriceps', equipment: 'Barbell', type: 'Strength', level: 'Intermediate', description: 'The barbell back squat is a popular compound movement that emphasizes building the lower-body muscle groups and overall strength.' },
  { id: 'sample-02', name: 'Incline dumbbell press', muscle_group: 'Chest', equipment: 'Dumbbell', type: 'Strength', level: 'Intermediate', description: 'The incline dumbbell bench press is a popular upper-body exercise targeting the upper pectoral muscles.' },
  { id: 'sample-03', name: 'Pull-ups (band-assisted)', muscle_group: 'Lats', equipment: 'Bands', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-04', name: 'Dead bug (reps/side)', muscle_group: 'Abdominals', equipment: 'Bodyweight', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-05', name: 'Romanian deadlift', muscle_group: 'Hamstrings', equipment: 'Barbell', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-06', name: 'Chest-supported row', muscle_group: 'Middle Back', equipment: 'Dumbbell', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-07', name: 'Hip thrust', muscle_group: 'Glutes', equipment: 'Barbell', type: 'Powerlifting', level: 'Intermediate', description: '' },
  { id: 'sample-08', name: 'Farmer carry (m)', muscle_group: 'Forearms', equipment: 'Other', type: 'Strongman', level: 'Intermediate', description: '' },
  { id: 'sample-09', name: 'Arnold press', muscle_group: 'Shoulders', equipment: 'Dumbbell', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-10', name: 'Dips', muscle_group: 'Triceps', equipment: 'Bodyweight', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-11', name: 'Dumbbell curl', muscle_group: 'Biceps', equipment: 'Dumbbell', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-12', name: 'Calf raise', muscle_group: 'Calves', equipment: 'Bodyweight', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-13', name: '30 Day Back Barbell Rack Pull', muscle_group: 'Lower Back', equipment: 'Barbell', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-14', name: 'Adductor SMR', muscle_group: 'Adductors', equipment: 'Foam roller', type: 'Stretching', level: 'Beginner', description: '' },
  { id: 'sample-15', name: 'Band seated row', muscle_group: 'Traps', equipment: 'Bands', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-16', name: 'Cross-over jack', muscle_group: 'Abductors', equipment: 'Bodyweight', type: 'Strength', level: 'Intermediate', description: '' },
  { id: 'sample-17', name: 'Isometric Neck Exercise - Front And Back', muscle_group: 'Neck', equipment: 'Bodyweight', type: 'Strength', level: 'Beginner', description: '' },
]

export async function listExercises(): Promise<Exercise[]> {
  return SAMPLE_CATALOG
}

export async function getLastSet(_exerciseId: string): Promise<LastSet | null> {
  return null
}

export async function saveWorkout(_workout: Workout): Promise<void> {
  // §7.8: POST the workout to the backend. Currently a no-op dev stub.
}

// --- History stub data -------------------------------------------------------

function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return toISODate(d)
}

let sampleSeq = 0

function sampleSet(reps: number, kg: number, rir: number | null, rest = 90): WorkoutSet {
  sampleSeq += 1
  return { id: `sample-set-${sampleSeq}`, reps, weight_kg: kg, rir, rest_s: rest }
}

function sampleExercise(catalogId: string, sets: WorkoutSet[]): HistoryExercise {
  const exercise = SAMPLE_CATALOG.find((e) => e.id === catalogId)
  if (!exercise) throw new Error(`Unknown sample catalog id ${catalogId}`)
  sampleSeq += 1
  return { id: `sample-we-${sampleSeq}`, exercise, sets }
}

const SAMPLE_WORKOUTS: HistoryWorkout[] = [
  {
    id: 'sample-w1',
    name: 'Push day',
    date: daysAgo(2),
    exercises: [
      sampleExercise('sample-02', [sampleSet(8, 30, 2), sampleSet(8, 30, 1), sampleSet(6, 32.5, 0)]),
      sampleExercise('sample-09', [sampleSet(10, 16, 2), sampleSet(10, 16, 2), sampleSet(8, 18, 1)]),
      sampleExercise('sample-10', [sampleSet(12, 0, null), sampleSet(10, 0, null)]),
    ],
  },
  {
    id: 'sample-w2',
    name: 'Leg day',
    date: daysAgo(5),
    exercises: [
      sampleExercise('sample-01', [sampleSet(5, 100, 2, 120), sampleSet(5, 100, 2, 120), sampleSet(8, 80, 1, 120)]),
      sampleExercise('sample-05', [sampleSet(8, 60, 2), sampleSet(8, 60, 2), sampleSet(8, 60, 1)]),
      sampleExercise('sample-12', [sampleSet(15, 20, null), sampleSet(15, 20, null), sampleSet(12, 24, null)]),
    ],
  },
  {
    id: 'sample-w3',
    name: 'Pull day',
    date: daysAgo(12),
    exercises: [
      sampleExercise('sample-03', [sampleSet(8, 0, null), sampleSet(6, 0, null), sampleSet(6, 0, null)]),
      sampleExercise('sample-06', [sampleSet(10, 24, 2), sampleSet(10, 24, 2), sampleSet(8, 26, 1)]),
      sampleExercise('sample-11', [sampleSet(12, 10, 1), sampleSet(10, 12, 1)]),
    ],
  },
  {
    id: 'sample-w4',
    name: 'Full body',
    date: daysAgo(40),
    exercises: [
      sampleExercise('sample-01', [sampleSet(5, 90, 2, 120), sampleSet(5, 90, 2, 120), sampleSet(5, 90, 1, 120)]),
      sampleExercise('sample-02', [sampleSet(8, 28, 2), sampleSet(8, 28, 2), sampleSet(6, 30, 1)]),
      sampleExercise('sample-04', [sampleSet(10, 0, null), sampleSet(10, 0, null)]),
    ],
  },
]

export async function listWorkouts(_opts?: {
  from?: string
  to?: string
}): Promise<HistoryWorkout[]> {
  // §7.8: GET /api/logs?from=&to= — date filtering moves server-side.
  return SAMPLE_WORKOUTS
}

// --- Daily metrics stub (§8: daily_metrics table + CRUD, one entry per day) ---

/** In-memory dev store so check-ins persist across screen visits while stubbed. */
const dailyStore = new Map<string, DailyMetric>()

export async function getDailyMetric(date: string): Promise<DailyMetric | null> {
  // §8: GET /api/daily?date= (or /api/daily_metrics/{date}).
  return dailyStore.get(date) ?? null
}

export async function saveDailyMetric(metric: DailyMetric): Promise<void> {
  // §8: upsert into daily_metrics on the unique date.
  dailyStore.set(metric.date, { ...metric })
}

export async function listDailyMetrics(): Promise<DailyMetric[]> {
  // §8: GET /api/daily (list all).
  return [...dailyStore.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** Seed a few past days so Progress has data to chart in dev. Today is left empty. */
function seedDailyMetrics(): void {
  const seeds: Array<[number, Partial<DailyMetric>]> = [
    [24, { bodyweight_kg: 83.1, sleep_h: 7, calories: 2300, protein_g: 170, recovery: 2 }],
    [17, { bodyweight_kg: 82.6, sleep_h: 6.5, calories: 2400, protein_g: 165, recovery: 3 }],
    [10, { bodyweight_kg: 82.5, sleep_h: 7.5, calories: 2200, protein_g: 180, recovery: 2 }],
    [6, { bodyweight_kg: null, sleep_h: 8, calories: 2100, protein_g: 160, recovery: 1 }],
    [3, { bodyweight_kg: 81.9, sleep_h: 7, calories: 2250, protein_g: 175, recovery: 2 }],
  ]
  for (const [days, patch] of seeds) {
    const date = daysAgo(days)
    dailyStore.set(date, {
      date,
      bodyweight_kg: null,
      sleep_h: null,
      calories: null,
      protein_g: null,
      recovery: null,
      notes: '',
      ...patch,
    })
  }
}
seedDailyMetrics()

// --- Account / invites / settings stubs (§7.8 wires these to the backend) ---

const STUB_USER: UserAccount = {
  id: 'stub-user-1',
  email: 'tjard@example.com',
  display_name: 'Tjard',
  is_admin: true,
}

export async function getAccount(): Promise<UserAccount> {
  // §7.8: GET /api/me (or reuse the JWT user).
  return STUB_USER
}

export async function changePassword(_current: string, _next: string): Promise<void> {
  // §7.8: POST /api/me/password. Stub always succeeds.
}

function isoDaysFromNow(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

/** In-memory invite store; signup links look like {frontend}/register/{token}. */
const inviteStore: InviteLink[] = [
  {
    id: 'inv-1',
    token: 'sampletokenactive1234567890',
    created_at: isoDaysFromNow(-1),
    expires_at: isoDaysFromNow(2), // backend TTL is 72h
    used_at: null,
  },
  {
    id: 'inv-2',
    token: 'sampletokenused1234567890ab',
    created_at: isoDaysFromNow(-10),
    expires_at: isoDaysFromNow(-7),
    used_at: isoDaysFromNow(-9),
  },
]

export async function listInvites(): Promise<InviteLink[]> {
  // §7.8: GET /api/invites (admin only).
  return [...inviteStore]
}

export async function createInvite(): Promise<InviteLink> {
  // §7.8: POST /api/invites (admin only).
  const now = new Date()
  const expires = new Date(now)
  expires.setHours(expires.getHours() + 72)
  const invite: InviteLink = {
    id: `inv-${inviteStore.length + 1}`,
    token: crypto.randomUUID().replace(/-/g, ''),
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
    used_at: null,
  }
  inviteStore.push(invite)
  return invite
}

let settingsStore: Settings = { units: 'kg', defaultRestS: 90, weeklyGoal: 3 }

export async function getSettings(): Promise<Settings> {
  // §7.8: GET /api/me/settings.
  return { ...settingsStore }
}

export async function saveSettings(settings: Settings): Promise<void> {
  // §7.8: PUT /api/me/settings.
  settingsStore = { ...settings }
}
