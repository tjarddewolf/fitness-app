import type { DailyMetric, HistoryExercise, HistoryWorkout, WorkoutSet } from './types'

const HEADER = 'date,workout,exercise,set,reps,weight_kg,rir,rest'
export const CSV_TEXT_ESCAPE = '~fitboii:'

function csvCell(value: string | number): string {
  const raw = String(value)
  const s =
    typeof value === 'string' && (/^(?:[=+\-@]|\s)/.test(raw) || raw.startsWith(CSV_TEXT_ESCAPE))
      ? CSV_TEXT_ESCAPE + raw
      : raw
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Reverse the versioned spreadsheet-formula escape for the current CSV header. */
export function decodeCsvTextCell(value: string, encoded: boolean): string {
  return encoded && value.startsWith(CSV_TEXT_ESCAPE) ? value.slice(CSV_TEXT_ESCAPE.length) : value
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

/** Trigger a browser download for an in-memory blob. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** Client-side CSV download (guest mode; logged-in export uses the backend stream). */
export function downloadCsv(filename: string, csv: string): void {
  downloadBlob(filename, new Blob([csv], { type: 'text/csv;charset=utf-8' }))
}

export const LEGACY_CSV_EXPORT_HEADER =
  'type,date,workout,exercise,set,reps,weight_kg,rir,rest,bodyweight_kg,sleep_h,calories,protein_g,recovery,notes'
export const LEGACY_CSV_EXPORT_COLUMNS = LEGACY_CSV_EXPORT_HEADER.split(',')
// Version 2 adds stable session/block identities and session metadata.
export const CSV_EXPORT_HEADER = `${LEGACY_CSV_EXPORT_HEADER},workout_id,exercise_instance,workout_started_at,workout_duration_s,workout_notes`
export const CSV_EXPORT_COLUMNS = CSV_EXPORT_HEADER.split(',')

/** Serialize one set row or an explicit empty-workout/empty-block marker. */
function workoutCsvRow(
  workout: HistoryWorkout,
  exercise: HistoryExercise | null,
  set: WorkoutSet | null,
  setNumber: number | null,
): string {
  return [
    'workout',
    workout.date,
    workout.name,
    exercise?.exercise.name ?? '',
    setNumber ?? '',
    set?.reps ?? '',
    set?.weight_kg ?? '',
    set?.rir ?? '',
    set?.rest_s ?? '',
    '',
    '',
    '',
    '',
    '',
    '',
    workout.id,
    exercise?.id ?? '',
    workout.startedAt ?? '',
    workout.durationS ?? '',
    workout.notes ?? '',
  ]
    .map(csvCell)
    .join(',')
}

/** Combined workout/daily export for Me; empty cells mark fields not applicable. */
export function buildExportCsv(workouts: HistoryWorkout[], metrics: DailyMetric[]): string {
  const workoutRows = workouts.flatMap((workout) => {
    if (workout.exercises.length === 0) return [workoutCsvRow(workout, null, null, null)]
    return workout.exercises.flatMap((exercise) => {
      if (exercise.sets.length === 0) return [workoutCsvRow(workout, exercise, null, null)]
      return exercise.sets.map((set, index) => workoutCsvRow(workout, exercise, set, index + 1))
    })
  })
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
      '',
      '',
      '',
      '',
      '',
    ]
      .map(csvCell)
      .join(','),
  )
  return [CSV_EXPORT_HEADER, ...workoutRows, ...dailyRows].join('\n')
}

/** Parse RFC-style quoted CSV, including escaped quotes and embedded newlines. */
export function parseCsvRows(text: string): string[][] {
  // Only record delimiters are normalized. CR/CRLF inside quoted cells is data.
  const input = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  let quoteClosed = false

  const pushCell = () => {
    row.push(cell)
    cell = ''
    quoteClosed = false
  }
  const pushRow = () => {
    pushCell()
    rows.push(row)
    row = []
  }

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          inQuotes = false
          quoteClosed = true
        }
      } else {
        cell += char
      }
      continue
    }

    if (quoteClosed) {
      if (char === ',') pushCell()
      else if (char === '\n' || char === '\r') {
        pushRow()
        if (char === '\r' && input[index + 1] === '\n') index += 1
      } else {
        throw new Error(`Unexpected character after a closing quote in CSV row ${rows.length + 1}`)
      }
      continue
    }

    if (char === '"') {
      if (cell.length > 0) {
        throw new Error(`Unexpected quote in an unquoted CSV cell in row ${rows.length + 1}`)
      }
      inQuotes = true
    } else if (char === ',') {
      pushCell()
    } else if (char === '\n' || char === '\r') {
      pushRow()
      if (char === '\r' && input[index + 1] === '\n') index += 1
    } else {
      cell += char
    }
  }

  if (inQuotes) throw new Error('Unterminated quoted CSV cell')
  if (cell.length > 0 || row.length > 0 || quoteClosed) pushRow()
  return rows
}
