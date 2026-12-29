/**
 * API layer — single wiring point for all screens.
 *
 * Two modes, chosen per call by the presence of a JWT (see auth.ts):
 * - Guest mode (no token): data persists in localStorage under fitboii_guest_*
 *   keys; the exercise catalog is a bundled sample (the backend catalog
 *   requires auth). Export is client-side via buildExportCsv.
 * - Logged in: real fetch calls to the FastAPI backend (same-origin; the vite
 *   dev server proxies /api to uvicorn :8000).
 *
 * Wire formats (ApiXxx) mirror the backend Pydantic schemas.
 */
import { getToken, storeToken } from './auth'
import { buildExportCsv, downloadBlob, downloadCsv } from './csv'
import { DEFAULT_SETTINGS } from './settings-context'
import type {
  DailyMetric,
  Exercise,
  HistoryWorkout,
  InviteLink,
  LastSet,
  Settings,
  UserAccount,
  Workout,
} from './types'
import { toISODate } from './workout-utils'

// ---------- wire types (backend schemas) ----------

interface TokenResponse {
  access_token: string
  token_type: string
  user_id: string
  display_name: string
}

interface ApiSetEntry {
  set: number
  reps: number
  weight_kg: number
  rir: number | null
  rest_s: number | null
}

interface ApiExerciseListOut {
  total: number
  page: number
  page_size: number
  items: Exercise[]
}

interface ApiWorkoutLogOut {
  id: string
  exercise_id: string
  exercise_name: string
  log_date: string
  sets: ApiSetEntry[]
  notes: string
  volume_kg: number
}

interface ApiWorkoutExerciseOut {
  id: string
  exercise: Exercise
  position: number
  sets: ApiSetEntry[]
  notes: string
  volume_kg: number
}

interface ApiWorkoutOut {
  id: string
  name: string
  log_date: string
  started_at: string | null
  duration_s: number | null
  notes: string
  exercises: ApiWorkoutExerciseOut[]
}

interface ApiWorkoutListOut {
  total: number
  items: ApiWorkoutOut[]
}

interface ApiInviteOut {
  id: string
  token: string
  created_by: string | null
  expires_at: string
  used_at: string | null
}

interface ApiSettingsOut {
  units: 'kg' | 'lbs'
  default_rest_s: number
  weekly_goal: number
}

// ---------- request helper ----------

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(init.headers ?? {}),
    },
  })
  if (res.status === 401) {
    // Expired/invalid token: drop it and bounce to the login screen.
    storeToken(null)
    if (getToken() === null) window.location.assign('/login')
    throw new ApiError(401, 'Unauthorized')
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      if (typeof body?.detail === 'string') detail = body.detail
    } catch {
      // Non-JSON error body; keep statusText.
    }
    throw new ApiError(res.status, detail)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

function authed(): boolean {
  return getToken() !== null
}

// ---------- guest storage (localStorage) ----------

const GUEST_WORKOUTS_KEY = 'fitboii_guest_workouts'
const GUEST_DAILY_KEY = 'fitboii_guest_daily'
const GUEST_SETTINGS_KEY = 'fitboii_guest_settings'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value))
}

function guestWorkouts(): HistoryWorkout[] {
  return readJson<HistoryWorkout[]>(GUEST_WORKOUTS_KEY, [])
}

function guestDaily(): Record<string, DailyMetric> {
  return readJson<Record<string, DailyMetric>>(GUEST_DAILY_KEY, {})
}

/** Bundled sample catalog for guest mode (real rows from data/exercises.csv.gz).
 *  The full 2,876-row catalog requires an account (backend endpoint is authed). */
const GUEST_CATALOG: Exercise[] = [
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

// ---------- mappings ----------

function workoutToApi(workout: Workout) {
  return {
    name: workout.name,
    log_date: toISODate(workout.startedAt),
    started_at: workout.startedAt.toISOString(),
    duration_s: Math.max(0, Math.floor((Date.now() - workout.startedAt.getTime()) / 1000)),
    notes: workout.notes,
    exercises: workout.exercises.map((we) => ({
      exercise_id: we.exercise.id,
      sets: we.sets.map((s, i) => ({
        set: i + 1,
        reps: s.reps,
        weight_kg: s.weight_kg,
        rir: s.rir,
        rest_s: s.rest_s,
      })),
      notes: '',
    })),
  }
}

function apiWorkoutToHistory(w: ApiWorkoutOut): HistoryWorkout {
  return {
    id: w.id,
    name: w.name,
    date: w.log_date,
    exercises: w.exercises.map((e) => ({
      id: e.id,
      exercise: e.exercise,
      sets: e.sets.map((s, i) => ({
        id: `${e.id}-${i}`,
        reps: s.reps,
        weight_kg: s.weight_kg,
        rir: s.rir,
        rest_s: s.rest_s ?? DEFAULT_SETTINGS.defaultRestS,
      })),
    })),
  }
}

function workoutToHistory(workout: Workout): HistoryWorkout {
  return {
    id: crypto.randomUUID(),
    name: workout.name,
    date: toISODate(workout.startedAt),
    exercises: workout.exercises.map((we) => ({
      id: we.id,
      exercise: we.exercise,
      sets: we.sets.map((s) => ({ ...s })),
    })),
  }
}

function apiInviteToInvite(inv: ApiInviteOut): InviteLink {
  return {
    id: inv.id,
    token: inv.token,
    expires_at: inv.expires_at,
    used_at: inv.used_at,
  }
}

function inRange(date: string, from?: string, to?: string): boolean {
  return (!from || date >= from) && (!to || date <= to)
}

// ---------- auth ----------

export async function login(email: string, password: string): Promise<string> {
  const data = await request<TokenResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  return data.access_token
}

export async function register(
  token: string,
  email: string,
  displayName: string,
  password: string,
): Promise<string> {
  const data = await request<TokenResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ token, email, display_name: displayName, password }),
  })
  return data.access_token
}

// ---------- exercises ----------

export async function listExercises(): Promise<Exercise[]> {
  if (!authed()) return GUEST_CATALOG
  const all: Exercise[] = []
  let page = 1
  for (;;) {
    const data = await request<ApiExerciseListOut>(`/api/exercises?page=${page}&page_size=200`)
    all.push(...data.items)
    if (all.length >= data.total || data.items.length === 0) break
    page += 1
  }
  return all
}

// ---------- workouts ----------

export async function saveWorkout(workout: Workout): Promise<void> {
  if (!authed()) {
    writeJson(GUEST_WORKOUTS_KEY, [...guestWorkouts(), workoutToHistory(workout)])
    return
  }
  await request('/api/workouts', { method: 'POST', body: JSON.stringify(workoutToApi(workout)) })
}

export async function listWorkouts(opts?: {
  from?: string
  to?: string
}): Promise<HistoryWorkout[]> {
  if (!authed()) {
    return guestWorkouts()
      .filter((w) => inRange(w.date, opts?.from, opts?.to))
      .sort((a, b) => b.date.localeCompare(a.date))
  }
  const params = new URLSearchParams()
  if (opts?.from) params.set('from_date', opts.from)
  if (opts?.to) params.set('to_date', opts.to)
  const data = await request<ApiWorkoutListOut>(`/api/workouts?${params.toString()}`)
  return data.items.map(apiWorkoutToHistory)
}

export async function getLastSet(exerciseId: string): Promise<LastSet | null> {
  if (!authed()) {
    const workouts = [...guestWorkouts()].sort((a, b) => b.date.localeCompare(a.date))
    for (const w of workouts) {
      const entry = w.exercises.find((e) => e.exercise.id === exerciseId && e.sets.length > 0)
      if (entry) {
        const last = entry.sets[entry.sets.length - 1]
        return { reps: last.reps, weight_kg: last.weight_kg }
      }
    }
    return null
  }
  try {
    const log = await request<ApiWorkoutLogOut>(`/api/logs/last?exercise_id=${exerciseId}`)
    const last = log.sets[log.sets.length - 1]
    return last ? { reps: last.reps, weight_kg: last.weight_kg } : null
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

// ---------- daily check-ins ----------

export async function getDailyMetric(date: string): Promise<DailyMetric | null> {
  if (!authed()) return guestDaily()[date] ?? null
  try {
    return await request<DailyMetric>(`/api/daily/${date}`)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export async function saveDailyMetric(metric: DailyMetric): Promise<void> {
  if (!authed()) {
    const all = guestDaily()
    all[metric.date] = metric
    writeJson(GUEST_DAILY_KEY, all)
    return
  }
  const { date, ...body } = metric
  await request(`/api/daily/${date}`, { method: 'PUT', body: JSON.stringify(body) })
}

export async function listDailyMetrics(): Promise<DailyMetric[]> {
  if (!authed()) {
    return Object.values(guestDaily()).sort((a, b) => a.date.localeCompare(b.date))
  }
  return request<DailyMetric[]>('/api/daily')
}

// ---------- settings ----------

export async function getSettings(): Promise<Settings> {
  if (!authed()) return readJson<Settings>(GUEST_SETTINGS_KEY, DEFAULT_SETTINGS)
  const data = await request<ApiSettingsOut>('/api/auth/me/settings')
  return {
    units: data.units,
    defaultRestS: data.default_rest_s,
    weeklyGoal: data.weekly_goal,
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (!authed()) {
    writeJson(GUEST_SETTINGS_KEY, settings)
    return
  }
  await request('/api/auth/me/settings', {
    method: 'PUT',
    body: JSON.stringify({
      units: settings.units,
      default_rest_s: settings.defaultRestS,
      weekly_goal: settings.weeklyGoal,
    }),
  })
}

// ---------- account / invites / password ----------

export async function getAccount(): Promise<UserAccount> {
  if (!authed()) {
    return { id: 'guest', email: '', display_name: 'Guest', is_admin: false }
  }
  return request<UserAccount>('/api/auth/me')
}

export async function changePassword(current: string, next: string): Promise<void> {
  if (!authed()) throw new ApiError(400, 'Password change requires an account')
  await request('/api/auth/me/password', {
    method: 'PUT',
    body: JSON.stringify({ current_password: current, new_password: next }),
  })
}

export async function listInvites(): Promise<InviteLink[]> {
  if (!authed()) return []
  const data = await request<ApiInviteOut[]>('/api/auth/invites')
  return data.map(apiInviteToInvite)
}

export async function createInvite(): Promise<InviteLink> {
  if (!authed()) throw new ApiError(400, 'Invites require an account')
  const data = await request<ApiInviteOut>('/api/auth/invites', { method: 'POST' })
  return apiInviteToInvite(data)
}

// ---------- export ----------

export async function exportCsv(
  scope: 'range' | 'all',
  from?: string,
  to?: string,
): Promise<void> {
  if (!authed()) {
    const workouts = guestWorkouts().filter((w) =>
      scope === 'all' ? true : inRange(w.date, from, to),
    )
    const metrics = Object.values(guestDaily()).filter((m) =>
      scope === 'all' ? true : inRange(m.date, from, to),
    )
    downloadCsv('fitboii-export.csv', buildExportCsv(workouts, metrics))
    return
  }
  const params = new URLSearchParams({ scope })
  if (scope === 'range') {
    if (from) params.set('from', from)
    if (to) params.set('to', to)
  }
  const res = await fetch(`/api/export?${params.toString()}`, { headers: authHeaders() })
  if (res.status === 401) {
    storeToken(null)
    window.location.assign('/login')
    throw new ApiError(401, 'Unauthorized')
  }
  if (!res.ok) throw new ApiError(res.status, 'Export failed')
  downloadBlob('fitboii-export.csv', await res.blob())
}
