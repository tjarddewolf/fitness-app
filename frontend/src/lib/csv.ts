import type { DailyMetric, HistoryWorkout } from './types'

const HEADER = 'date,workout,exercise,set,reps,weight_kg,rir,rest'

function csvCell(value: string | number): string {
  const s = String(value)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV of the filtered workouts: date, workout, exercise, set, reps, weight_kg, rir, rest (DESIGN.md §4.2). */
export function workoutsToCsv(workouts: HistoryWorkout[]): string {
  const rows = workouts.flatMap((w) =>
    w.exercises.flatMap((e) =>
      e.sets.map((s, i) =>
        [w.date, w.name, e.exercise.name, i + 1, s.reps, s.weight_kg, s.rir ?? '', s.rest_s]
          .map(csvCell)
          .join(','),
      ),
    ),
  )
  return [HEADER, ...rows].join('\n')
}

/** Client-side CSV download (§7.8 may switch to the backend stream GET /api/export). */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

const EXPORT_HEADER =
  'type,date,workout,exercise,set,reps,weight_kg,rir,rest,bodyweight_kg,sleep_h,calories,protein_g,recovery,notes'

/**
 * Combined export for the Me screen (DESIGN.md §4.5): one CSV with workout
 * rows (type=workout) and daily check-in rows (type=daily); empty cells where
 * a column does not apply. §7.8 may switch to the backend stream
 * GET /api/export?scope=range|all&from=&to=.
 */
export function buildExportCsv(workouts: HistoryWorkout[], metrics: DailyMetric[]): string {
  const workoutRows = workouts.flatMap((w) =>
    w.exercises.flatMap((e) =>
      e.sets.map((s, i) =>
        [
          'workout',
          w.date,
          w.name,
          e.exercise.name,
          i + 1,
          s.reps,
          s.weight_kg,
          s.rir ?? '',
          s.rest_s,
          '',
          '',
          '',
          '',
          '',
          '',
        ]
          .map(csvCell)
          .join(','),
      ),
    ),
  )
  const dailyRows = metrics.map((m) =>
    [
      'daily',
      m.date,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      m.bodyweight_kg ?? '',
      m.sleep_h ?? '',
      m.calories ?? '',
      m.protein_g ?? '',
      m.recovery ?? '',
      m.notes,
    ]
      .map(csvCell)
      .join(','),
  )
  return [EXPORT_HEADER, ...workoutRows, ...dailyRows].join('\n')
}
