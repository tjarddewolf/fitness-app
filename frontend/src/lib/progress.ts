import type { DailyMetric, HistoryExercise, HistoryWorkout } from './types'
import { e1rm, historyWorkoutStats, toISODate } from './workout-utils'

/**
 * Window chain per DESIGN.md §4.4 ("if no data in 90 days, fall back to
 * shorter windows 90→30→7"). Note: shorter windows are subsets of the 90-day
 * window, so when 90 days is empty the fallbacks are empty too — effectively
 * "past 90 days or empty state". If the intent was to reach *older* data,
 * widen the chain instead (e.g. [90, 180, 365]).
 */
export const WINDOW_CHAIN = [90, 30, 7] as const

export function daysAgoISO(days: number, now: Date): string {
  const d = new Date(now)
  d.setDate(d.getDate() - days)
  return toISODate(d)
}

export function inWindow(date: string, days: number, now: Date): boolean {
  return date >= daysAgoISO(days, now) && date <= toISODate(now)
}

export function filterWindow(workouts: HistoryWorkout[], days: number, now: Date): HistoryWorkout[] {
  return workouts.filter((w) => inWindow(w.date, days, now))
}

/** First window in the chain that contains workouts, or null when none do. */
export function selectWindow(
  workouts: HistoryWorkout[],
  now: Date,
): { days: number; workouts: HistoryWorkout[] } | null {
  for (const days of WINDOW_CHAIN) {
    const filtered = filterWindow(workouts, days, now)
    if (filtered.length > 0) return { days, workouts: filtered }
  }
  return null
}

/** Total volume (kg) of the last 7 days. */
export function weeklyVolume(workouts: HistoryWorkout[], now: Date): number {
  return filterWindow(workouts, 7, now).reduce((sum, w) => sum + historyWorkoutStats(w).volume, 0)
}

/** Number of workout sessions in the last `days` days (default 28 = 4 weeks). */
export function sessionCount(workouts: HistoryWorkout[], now: Date, days = 28): number {
  return filterWindow(workouts, days, now).length
}

export interface ExerciseSession {
  date: string
  /** Heaviest set's kg in this session (0 for bodyweight). */
  topKg: number
  /** Sum of reps across all sets. */
  totalReps: number
  /** Best set's e1RM proxy: kg × (1 + reps/30). */
  bestE1rm: number
  /** Highest reps of any single set (used for bodyweight exercises). */
  topReps: number
}

export interface ExerciseProgress {
  exerciseId: string
  name: string
  sessions: number
  /** True when every set in the window has weight_kg = 0. */
  isBodyweight: boolean
  /** First→last session improvement; null when < 2 sessions or no baseline. */
  improvementPct: number | null
  series: ExerciseSession[]
}

function sessionStats(date: string, entry: HistoryExercise): ExerciseSession | null {
  if (entry.sets.length === 0) return null
  return {
    date,
    topKg: Math.max(...entry.sets.map((s) => s.weight_kg)),
    totalReps: entry.sets.reduce((n, s) => n + s.reps, 0),
    bestE1rm: Math.max(...entry.sets.map((s) => e1rm(s.weight_kg, s.reps))),
    topReps: Math.max(...entry.sets.map((s) => s.reps)),
  }
}

/**
 * The `limit` most-done exercises in the window (by number of sessions),
 * with improvement % and a per-session series sorted oldest→newest.
 * Improvement uses the e1RM proxy; bodyweight exercises fall back to reps
 * (DESIGN.md §4.4).
 */
export function topExercises(workouts: HistoryWorkout[], limit = 5): ExerciseProgress[] {
  const byExercise = new Map<
    string,
    { name: string; sessions: ExerciseSession[]; allBodyweight: boolean }
  >()
  for (const w of workouts) {
    for (const entry of w.exercises) {
      const stats = sessionStats(w.date, entry)
      if (!stats) continue
      const cur = byExercise.get(entry.exercise.id) ?? {
        name: entry.exercise.name,
        sessions: [],
        allBodyweight: true,
      }
      cur.sessions.push(stats)
      if (entry.sets.some((s) => s.weight_kg > 0)) cur.allBodyweight = false
      byExercise.set(entry.exercise.id, cur)
    }
  }
  return [...byExercise.entries()]
    .map(([exerciseId, info]) => {
      const series = [...info.sessions].sort((a, b) => a.date.localeCompare(b.date))
      const first = series[0]
      const last = series[series.length - 1]
      let improvementPct: number | null = null
      if (series.length >= 2) {
        if (info.allBodyweight) {
          improvementPct =
            first.topReps > 0 ? ((last.topReps - first.topReps) / first.topReps) * 100 : null
        } else {
          improvementPct =
            first.bestE1rm > 0
              ? ((last.bestE1rm - first.bestE1rm) / first.bestE1rm) * 100
              : null
        }
      }
      return {
        exerciseId,
        name: info.name,
        sessions: series.length,
        isBodyweight: info.allBodyweight,
        improvementPct,
        series,
      }
    })
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name))
    .slice(0, limit)
}

export interface BodyweightPoint {
  date: string
  kg: number
}

/** Bodyweight readings sorted oldest→newest; days without a reading are skipped. */
export function bodyweightSeries(metrics: DailyMetric[]): BodyweightPoint[] {
  return metrics
    .filter((m): m is DailyMetric & { bodyweight_kg: number } => m.bodyweight_kg != null)
    .map((m) => ({ date: m.date, kg: m.bodyweight_kg }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function latestBodyweight(metrics: DailyMetric[]): BodyweightPoint | null {
  const series = bodyweightSeries(metrics)
  return series.length > 0 ? series[series.length - 1] : null
}
