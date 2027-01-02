/** Data contracts (DESIGN.md §6), aligned with the backend Pydantic schemas. */

export interface Exercise {
  id: string
  name: string
  description: string
  muscle_group: string | null
  equipment: string | null
  type: string | null
  level: string | null
}

export interface WorkoutSet {
  id: string
  reps: number
  weight_kg: number
  rir: number | null
  rest_s: number
}

export interface WorkoutExercise {
  id: string
  exercise: Exercise
  sets: WorkoutSet[]
  done: boolean
  collapsed: boolean
}

export interface Workout {
  name: string
  startedAt: Date
  exercises: WorkoutExercise[]
  notes: string
}

/** Last-session prefill hint for an exercise (GET /api/logs/last?exercise_id= in §7.8). */
export interface LastSet {
  reps: number
  weight_kg: number
}

/** One logged exercise inside a past workout (History). */
export interface HistoryExercise {
  id: string
  exercise: Exercise
  sets: WorkoutSet[]
}

/** A past workout session as shown in History (DESIGN.md §4.2). */
export interface HistoryWorkout {
  id: string
  name: string
  /** Local ISO date, yyyy-mm-dd. */
  date: string
  /** Backend daily_metrics UUID; guests use the ISO date. Optional for old local data. */
  dailyMetricId?: string | null
  /** Session metadata is optional only for legacy local records. */
  notes?: string
  /** ISO timestamp; null/unset for legacy records. */
  startedAt?: string | null
  durationS?: number | null
  exercises: HistoryExercise[]
}

/** Daily check-in (DESIGN.md §4.3/§6; backend `daily_metrics` table arrives in §8). */
export interface DailyMetric {
  /** Local ISO date yyyy-mm-dd, unique per day. */
  date: string
  bodyweight_kg: number | null
  sleep_h: number | null
  calories: number | null
  protein_g: number | null
  /** 1–5; 1 = 😄 best … 5 = 😖 worst (see RECOVERY_OPTIONS in DailyScreen). */
  recovery: number | null
  notes: string
}

/** Account info (backend UserOut schema). */
export interface UserAccount {
  id: string
  email: string
  display_name: string
  is_admin: boolean
}

/** Invite link (backend InviteLink model; signup is invite-only). */
export interface InviteLink {
  id: string
  token: string
  /** Not returned by the backend; optional for display purposes. */
  created_at?: string
  expires_at: string
  used_at: string | null
}

/** User settings (DESIGN.md §4.5/§6). */
export interface Settings {
  units: 'kg' | 'lbs'
  defaultRestS: number
  weeklyGoal: number
}

/** Complete local data used by the versioned JSON backup format. */
export interface GuestDataSnapshot {
  workouts: HistoryWorkout[]
  dailyMetrics: DailyMetric[]
  settings: Settings
  /** Ordered catalog names; [] is intentional, not uninitialized. */
  preferredExerciseNames: string[]
}

/** CSV transfers contain only the fields present in that format. */
export type GuestDataPatch = Partial<GuestDataSnapshot>

export type GuestRestoreMode = 'merge' | 'replace'

export interface GuestRestoreResult {
  workoutsAdded: number
  workoutsSkipped: number
  dailyAdded: number
  dailySkipped: number
  settingsChanged: boolean
  preferencesChanged: boolean
}
