import type { HistoryExercise, HistoryWorkout, WorkoutExercise, WorkoutSet } from './types'

export function setVolume(set: WorkoutSet): number {
  return set.reps * set.weight_kg
}

export function exerciseVolume(ex: WorkoutExercise): number {
  return ex.sets.reduce((sum, s) => sum + setVolume(s), 0)
}

export interface WorkoutStats {
  done: number
  total: number
  sets: number
  volume: number
}

export function workoutStats(exercises: WorkoutExercise[]): WorkoutStats {
  return {
    done: exercises.filter((e) => e.done).length,
    total: exercises.length,
    sets: exercises.reduce((n, e) => n + e.sets.length, 0),
    volume: exercises.reduce((sum, e) => sum + exerciseVolume(e), 0),
  }
}

/** Local-time ISO date yyyy-mm-dd (date inputs, filters, CSV export). */
export function toISODate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Default workout name: `YYYYMMDD Workout` in local time (DESIGN.md §4.1). */
export function defaultWorkoutName(date: Date): string {
  return `${toISODate(date).replace(/-/g, '')} Workout`
}

/** e1RM proxy: kg × (1 + reps/30) (DESIGN.md §4.4). */
export function e1rm(weightKg: number, reps: number): number {
  return weightKg * (1 + reps / 30)
}

/** Format elapsed seconds as m:ss or h:mm:ss for the mono timer badge. */
export function formatElapsed(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** Round to 1 decimal for volume display (82.5 kg), trimming trailing ".0". */
export function formatKg(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** Set count and volume for a past workout (History rows). */
export function historyWorkoutStats(w: HistoryWorkout): { sets: number; volume: number } {
  return {
    sets: w.exercises.reduce((n, e) => n + e.sets.length, 0),
    volume: w.exercises.reduce(
      (sum, e) => sum + e.sets.reduce((s, set) => s + setVolume(set), 0),
      0,
    ),
  }
}

/** Map a logged exercise to the read-only completed card used in History (DESIGN.md §4.2). */
export function toReadOnlyWorkoutExercise(h: HistoryExercise): WorkoutExercise {
  return { id: h.id, exercise: h.exercise, sets: h.sets, done: true, collapsed: true }
}
