/** Validated JSON backup/restore and combined-CSV import for local guest data. */
import {
  CSV_EXPORT_COLUMNS,
  LEGACY_CSV_EXPORT_COLUMNS,
  decodeCsvTextCell,
  parseCsvRows,
} from './csv'
import { DEFAULT_PREFERRED_EXERCISE_NAMES, MAX_PREFERRED_EXERCISES } from './exercises'
import {
  getGuestPreferredExerciseNames,
  getGuestSettings,
  listGuestDailyMetrics,
  listGuestWorkouts,
  mergeGuestData,
  replaceGuestData,
} from './guest-storage'
import { DEFAULT_SETTINGS } from './settings-context'
import type {
  DailyMetric,
  Exercise,
  GuestDataPatch,
  GuestDataSnapshot,
  GuestRestoreMode,
  GuestRestoreResult,
  HistoryWorkout,
  Settings,
  WorkoutSet,
} from './types'

export interface GuestBackupFile extends GuestDataSnapshot {
  app: 'fitboii'
  format: 'fitboii-backup'
  version: 1
  exportedAt: string
}

export class TransferError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TransferError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TransferError(`${label} must be a non-empty string.`)
  }
  return value
}

function textValue(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new TransferError(`${label} must be a string.`)
  return value
}

function nullableString(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') throw new TransferError(`${label} must be a string or null.`)
  return value
}

function numberValue(
  value: unknown,
  label: string,
  options: { integer?: boolean; min?: number; max?: number; nullable?: boolean } = {},
): number | null {
  if (value === null && options.nullable) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TransferError(`${label} must be a finite number.`)
  }
  if (options.integer && !Number.isInteger(value)) {
    throw new TransferError(`${label} must be an integer.`)
  }
  if (options.min !== undefined && value < options.min) {
    throw new TransferError(`${label} must be at least ${options.min}.`)
  }
  if (options.max !== undefined && value > options.max) {
    throw new TransferError(`${label} must be at most ${options.max}.`)
  }
  return value
}

function requiredNumber(
  value: unknown,
  label: string,
  options: { integer?: boolean; min?: number; max?: number } = {},
): number {
  return numberValue(value, label, options) as number
}

function optionalNumber(
  value: unknown,
  label: string,
  options: { integer?: boolean; min?: number; max?: number } = {},
): number | null {
  if (value === null || value === undefined) return null
  return numberValue(value, label, { ...options, nullable: true })
}

function dateValue(value: unknown, label: string): string {
  const date = requiredString(value, label)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new TransferError(`${label} must use yyyy-mm-dd.`)
  }
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new TransferError(`${label} is not a valid calendar date.`)
  }
  return date
}

function timestampValue(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null
  const timestamp = requiredString(value, label)
  if (Number.isNaN(Date.parse(timestamp))) {
    throw new TransferError(`${label} must be a valid ISO timestamp.`)
  }
  return timestamp
}

function validateSettings(value: unknown, label = 'settings'): Settings {
  if (!isRecord(value)) throw new TransferError(`${label} must be an object.`)
  if (value.units !== 'kg' && value.units !== 'lbs') {
    throw new TransferError(`${label}.units must be "kg" or "lbs".`)
  }
  return {
    units: value.units,
    defaultRestS: requiredNumber(value.defaultRestS, `${label}.defaultRestS`, { min: 0 }),
    weeklyGoal: requiredNumber(value.weeklyGoal, `${label}.weeklyGoal`, { min: 0 }),
  }
}

function validateExercise(value: unknown, label: string): Exercise {
  if (!isRecord(value)) throw new TransferError(`${label} must be an object.`)
  const description = value.description === undefined ? '' : value.description
  if (typeof description !== 'string') {
    throw new TransferError(`${label}.description must be a string.`)
  }
  return {
    id: requiredString(value.id, `${label}.id`),
    name: requiredString(value.name, `${label}.name`),
    description,
    muscle_group: nullableString(value.muscle_group, `${label}.muscle_group`),
    equipment: nullableString(value.equipment, `${label}.equipment`),
    type: nullableString(value.type, `${label}.type`),
    level: nullableString(value.level, `${label}.level`),
  }
}

function validateSet(value: unknown, label: string): WorkoutSet {
  if (!isRecord(value)) throw new TransferError(`${label} must be an object.`)
  return {
    id: requiredString(value.id, `${label}.id`),
    reps: requiredNumber(value.reps, `${label}.reps`, { min: 0 }),
    weight_kg: requiredNumber(value.weight_kg, `${label}.weight_kg`, { min: 0 }),
    rir: optionalNumber(value.rir, `${label}.rir`, { min: 0 }),
    rest_s: requiredNumber(value.rest_s, `${label}.rest_s`, { min: 0 }),
  }
}

function validateWorkout(value: unknown, label: string): HistoryWorkout {
  if (!isRecord(value)) throw new TransferError(`${label} must be an object.`)
  if (!Array.isArray(value.exercises)) {
    throw new TransferError(`${label}.exercises must be an array.`)
  }
  const dailyMetricId = value.dailyMetricId === undefined ? null : value.dailyMetricId
  if (dailyMetricId !== null && typeof dailyMetricId !== 'string') {
    throw new TransferError(`${label}.dailyMetricId must be a string or null.`)
  }
  const notes = value.notes === undefined ? '' : textValue(value.notes, `${label}.notes`)
  const exercises = value.exercises.map((exercise, index) => {
    const exerciseLabel = `${label}.exercises[${index}]`
    if (!isRecord(exercise) || !Array.isArray(exercise.sets)) {
      throw new TransferError(`${exerciseLabel} must contain an exercises object and sets array.`)
    }
    return {
      id: requiredString(exercise.id, `${exerciseLabel}.id`),
      exercise: validateExercise(exercise.exercise, `${exerciseLabel}.exercise`),
      sets: exercise.sets.map((set, setIndex) =>
        validateSet(set, `${exerciseLabel}.sets[${setIndex}]`),
      ),
    }
  })
  if (new Set(exercises.map((exercise) => exercise.id)).size !== exercises.length) {
    throw new TransferError(`${label}.exercises must have unique instance IDs.`)
  }
  return {
    id: requiredString(value.id, `${label}.id`),
    name: textValue(value.name, `${label}.name`),
    date: dateValue(value.date, `${label}.date`),
    dailyMetricId,
    notes,
    startedAt: timestampValue(value.startedAt, `${label}.startedAt`),
    durationS: optionalNumber(value.durationS, `${label}.durationS`, { min: 0 }),
    exercises,
  }
}

function validateDailyMetric(value: unknown, label: string): DailyMetric {
  if (!isRecord(value)) throw new TransferError(`${label} must be an object.`)
  const notes = value.notes === undefined ? '' : value.notes
  if (typeof notes !== 'string') throw new TransferError(`${label}.notes must be a string.`)
  return {
    date: dateValue(value.date, `${label}.date`),
    bodyweight_kg: optionalNumber(value.bodyweight_kg, `${label}.bodyweight_kg`, { min: 0 }),
    sleep_h: optionalNumber(value.sleep_h, `${label}.sleep_h`, { min: 0, max: 24 }),
    calories: optionalNumber(value.calories, `${label}.calories`, { min: 0 }),
    protein_g: optionalNumber(value.protein_g, `${label}.protein_g`, { min: 0 }),
    recovery: optionalNumber(value.recovery, `${label}.recovery`, {
      integer: true,
      min: 1,
      max: 5,
    }),
    notes,
  }
}

function validatePreferredNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new TransferError('The backup must contain a preferredExerciseNames array.')
  }
  if (value.length > MAX_PREFERRED_EXERCISES) {
    throw new TransferError(`A backup can contain at most ${MAX_PREFERRED_EXERCISES} preferences.`)
  }
  const names = value.map((name, index) =>
    requiredString(name, `preferredExerciseNames[${index}]`),
  )
  if (new Set(names).size !== names.length) {
    throw new TransferError('Preferred exercise names must be unique.')
  }
  return names
}

function validateSnapshot(value: unknown): GuestDataSnapshot {
  if (!isRecord(value)) throw new TransferError('The backup must contain a JSON object.')
  if (!Array.isArray(value.workouts) || !Array.isArray(value.dailyMetrics)) {
    throw new TransferError('The backup must contain workouts and dailyMetrics arrays.')
  }
  const preferredExerciseNames = validatePreferredNames(value.preferredExerciseNames)
  const workouts = value.workouts.map((workout, index) =>
    validateWorkout(workout, `workouts[${index}]`),
  )
  const dailyMetrics = value.dailyMetrics.map((metric, index) =>
    validateDailyMetric(metric, `dailyMetrics[${index}]`),
  )
  if (new Set(workouts.map((workout) => workout.id)).size !== workouts.length) {
    throw new TransferError('Workout IDs must be unique within a backup.')
  }
  if (new Set(dailyMetrics.map((metric) => metric.date)).size !== dailyMetrics.length) {
    throw new TransferError('Daily check-in dates must be unique within a backup.')
  }

  return {
    workouts,
    dailyMetrics,
    settings: validateSettings(value.settings),
    preferredExerciseNames,
  }
}

export function validateWorkoutData(value: unknown): HistoryWorkout {
  return validateWorkout(value, 'workout')
}

export function validateDailyMetricData(value: unknown): DailyMetric {
  return validateDailyMetric(value, 'dailyMetric')
}

export function validateSettingsData(value: unknown): Settings {
  return validateSettings(value)
}

export function validatePreferredNamesData(value: unknown): string[] {
  return validatePreferredNames(value)
}

export function parseGuestBackup(text: string): GuestDataSnapshot {
  let value: unknown
  try {
    value = JSON.parse(text) as unknown
  } catch {
    throw new TransferError('The selected file is not valid JSON.')
  }
  if (!isRecord(value) || value.app !== 'fitboii' || value.format !== 'fitboii-backup') {
    throw new TransferError('This is not a Fitboii JSON backup.')
  }
  if (value.version !== 1) {
    throw new TransferError(`Unsupported backup version: ${String(value.version)}.`)
  }
  if (typeof value.exportedAt !== 'string' || Number.isNaN(Date.parse(value.exportedAt))) {
    throw new TransferError('The backup exportedAt timestamp is invalid.')
  }
  return validateSnapshot(value)
}

export async function createGuestBackup(): Promise<GuestBackupFile> {
  const [workouts, dailyMetrics, settings, preferredNames] = await Promise.all([
    listGuestWorkouts(),
    listGuestDailyMetrics(),
    getGuestSettings(),
    getGuestPreferredExerciseNames(),
  ])
  const dailyDates = new Set(dailyMetrics.map((metric) => metric.date))
  const snapshot = validateSnapshot({
    workouts: workouts.map((workout) => ({
      ...workout,
      dailyMetricId: dailyDates.has(workout.date) ? workout.date : null,
    })),
    dailyMetrics,
    settings: settings ?? DEFAULT_SETTINGS,
    preferredExerciseNames: preferredNames ?? [...DEFAULT_PREFERRED_EXERCISE_NAMES],
  })
  return {
    app: 'fitboii',
    format: 'fitboii-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...snapshot,
  }
}

export async function restoreGuestBackup(
  text: string,
  mode: GuestRestoreMode,
): Promise<GuestRestoreResult> {
  // Parse again at write time so validation always happens immediately before
  // the atomic storage operation, even if the UI held the file while confirming.
  const snapshot = parseGuestBackup(text)
  return mode === 'replace' ? replaceGuestData(snapshot) : mergeGuestData(snapshot)
}

function csvNumber(
  value: string,
  label: string,
  options: { integer?: boolean; min?: number; max?: number; optional?: boolean } = {},
): number | null {
  if (value.trim() === '') {
    if (options.optional) return null
    throw new TransferError(`${label} is required.`)
  }
  const normalized = value.trim()
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
    throw new TransferError(`${label} must be a non-negative number.`)
  }
  return requiredNumber(Number(normalized), label, options)
}

export interface GuestCsvPatch extends GuestDataPatch {
  workoutConflict: 'id' | 'natural-key'
  legacy: boolean
}

interface CsvExerciseBuilder {
  id: string
  exercise: Exercise
  sets: Map<number, WorkoutSet>
  emptyBlock?: boolean
}

interface CsvWorkoutBuilder {
  id: string
  name: string
  date: string
  startedAt: string | null
  durationS: number | null
  notes: string
  exercises: Map<string, CsvExerciseBuilder>
  emptyWorkout?: boolean
}

function sameSet(a: WorkoutSet, b: WorkoutSet): boolean {
  return (
    a.reps === b.reps &&
    a.weight_kg === b.weight_kg &&
    a.rir === b.rir &&
    a.rest_s === b.rest_s
  )
}

function headerMatches(row: string[] | undefined, columns: string[]): boolean {
  return (
    row !== undefined &&
    row.length === columns.length &&
    columns.every((column, index) => row[index] === column)
  )
}

export function parseGuestCsv(text: string, catalog: Exercise[]): GuestCsvPatch {
  let rows: string[][]
  try {
    rows = parseCsvRows(text)
  } catch (error) {
    throw new TransferError(error instanceof Error ? error.message : 'Could not parse the CSV.')
  }
  const currentFormat = headerMatches(rows[0], CSV_EXPORT_COLUMNS)
  const legacyFormat = headerMatches(rows[0], LEGACY_CSV_EXPORT_COLUMNS)
  if (!currentFormat && !legacyFormat) {
    throw new TransferError('Use the combined CSV exported from Me → Export data.')
  }
  const columns = currentFormat ? CSV_EXPORT_COLUMNS : LEGACY_CSV_EXPORT_COLUMNS
  const catalogByName = new Map(catalog.map((exercise) => [exercise.name, exercise]))
  const workouts = new Map<string, CsvWorkoutBuilder>()
  const dailyMetrics = new Map<string, DailyMetric>()

  for (const [index, rawRow] of rows.slice(1).entries()) {
    const rowNumber = index + 2
    const row = rawRow.map((cell) => decodeCsvTextCell(cell, currentFormat))
    if (row.every((cell) => cell.trim() === '')) continue
    const label = `CSV row ${rowNumber}`
    if (row.length !== columns.length) {
      throw new TransferError(`${label} has ${row.length} columns; expected ${columns.length}.`)
    }
    const type = row[0]
    const date = dateValue(row[1], `${label} date`)

    if (type === 'workout') {
      if (row.slice(9, 15).some((cell) => cell !== '')) {
        throw new TransferError(`${label} mixes workout and daily fields.`)
      }
      const name = textValue(row[2], `${label} workout`)
      const workoutId = currentFormat
        ? requiredString(row[15], `${label} workout_id`)
        : `csv:${date}:${name}`
      const startedAt =
        currentFormat && row[17] !== ''
          ? timestampValue(row[17], `${label} workout_started_at`)
          : null
      const durationS = currentFormat
        ? csvNumber(row[18], `${label} workout_duration_s`, { min: 0, optional: true })
        : null
      const notes = currentFormat ? textValue(row[19], `${label} workout_notes`) : ''
      const workoutKey = currentFormat ? workoutId : JSON.stringify([date, name])

      let workout = workouts.get(workoutKey)
      if (!workout) {
        workout = {
          id: workoutId,
          name,
          date,
          startedAt,
          durationS,
          notes,
          exercises: new Map(),
        }
        workouts.set(workoutKey, workout)
      } else if (
        workout.name !== name ||
        workout.date !== date ||
        workout.startedAt !== startedAt ||
        workout.durationS !== durationS ||
        workout.notes !== notes
      ) {
        throw new TransferError(`${label} conflicts with workout_id ${workoutId}.`)
      }

      if (currentFormat && row[4] === '') {
        if (row.slice(5, 9).some((cell) => cell !== '')) {
          throw new TransferError(`${label} has an empty set marker with set values.`)
        }
        if (row[3] === '') {
          if (row[16] !== '') {
            throw new TransferError(`${label} has an empty workout with an exercise instance.`)
          }
          if (workout.exercises.size > 0) {
            throw new TransferError(`${label} mixes empty-workout and exercise rows.`)
          }
          if (workout.emptyWorkout) continue
          workout.emptyWorkout = true
          continue
        }

        const exerciseName = requiredString(row[3], `${label} exercise`)
        const exercise = catalogByName.get(exerciseName)
        if (!exercise) throw new TransferError(`${label} has unknown exercise "${exerciseName}".`)
        const exerciseInstanceId = requiredString(row[16], `${label} exercise_instance`)
        if (workout.emptyWorkout) {
          throw new TransferError(`${label} mixes empty-workout and exercise rows.`)
        }
        let emptyBuilder = workout.exercises.get(exerciseInstanceId)
        if (!emptyBuilder) {
          emptyBuilder = { id: exerciseInstanceId, exercise, sets: new Map() }
          workout.exercises.set(exerciseInstanceId, emptyBuilder)
        } else if (emptyBuilder.exercise.id !== exercise.id) {
          throw new TransferError(`${label} conflicts with exercise_instance ${exerciseInstanceId}.`)
        }
        if (emptyBuilder.sets.size > 0) {
          throw new TransferError(`${label} mixes empty-block and set rows.`)
        }
        if (emptyBuilder.emptyBlock) continue
        emptyBuilder.emptyBlock = true
        continue
      }

      if (workout.emptyWorkout) {
        throw new TransferError(`${label} mixes empty-workout and exercise rows.`)
      }
      const exerciseName = requiredString(row[3], `${label} exercise`)
      const exercise = catalogByName.get(exerciseName)
      if (!exercise) throw new TransferError(`${label} has unknown exercise "${exerciseName}".`)
      const setNumber = csvNumber(row[4], `${label} set`, { integer: true, min: 1 }) as number
      const set: WorkoutSet = {
        id: '',
        reps: csvNumber(row[5], `${label} reps`, { min: 0 }) as number,
        weight_kg: csvNumber(row[6], `${label} weight_kg`, { min: 0 }) as number,
        rir: csvNumber(row[7], `${label} rir`, { min: 0, optional: true }),
        rest_s: (csvNumber(row[8], `${label} rest`, {
          min: 0,
          optional: true,
        }) ?? DEFAULT_SETTINGS.defaultRestS) as number,
      }
      const exerciseInstanceId = currentFormat
        ? requiredString(row[16], `${label} exercise_instance`)
        : `${workoutId}:exercise:${encodeURIComponent(exerciseName)}`
      let exerciseBuilder = workout.exercises.get(exerciseInstanceId)
      if (!exerciseBuilder) {
        exerciseBuilder = { id: exerciseInstanceId, exercise, sets: new Map() }
        workout.exercises.set(exerciseInstanceId, exerciseBuilder)
      } else if (exerciseBuilder.exercise.id !== exercise.id) {
        throw new TransferError(`${label} conflicts with exercise_instance ${exerciseInstanceId}.`)
      }
      if (exerciseBuilder.emptyBlock) {
        throw new TransferError(`${label} mixes empty-block and set rows.`)
      }
      const previous = exerciseBuilder.sets.get(setNumber)
      if (previous) {
        if (!sameSet(previous, set)) {
          throw new TransferError(`${label} conflicts with set ${setNumber} earlier in the file.`)
        }
        continue
      }
      exerciseBuilder.sets.set(setNumber, {
        ...set,
        id: `${exerciseInstanceId}:set:${setNumber}`,
      })
      continue
    }

    if (type === 'daily') {
      if (
        row.slice(2, 9).some((cell) => cell !== '') ||
        row.slice(15).some((cell) => cell !== '')
      ) {
        throw new TransferError(`${label} mixes daily and workout fields.`)
      }
      const metric = validateDailyMetric(
        {
          date,
          bodyweight_kg: csvNumber(row[9], `${label} bodyweight_kg`, { optional: true }),
          sleep_h: csvNumber(row[10], `${label} sleep_h`, { max: 24, optional: true }),
          calories: csvNumber(row[11], `${label} calories`, { optional: true }),
          protein_g: csvNumber(row[12], `${label} protein_g`, { optional: true }),
          recovery: csvNumber(row[13], `${label} recovery`, {
            integer: true,
            min: 1,
            max: 5,
            optional: true,
          }),
          notes: row[14],
        },
        label,
      )
      const previous = dailyMetrics.get(date)
      if (previous) {
        if (JSON.stringify(previous) !== JSON.stringify(metric)) {
          throw new TransferError(`${label} conflicts with the check-in for ${date}.`)
        }
        continue
      }
      dailyMetrics.set(date, metric)
      continue
    }

    throw new TransferError(`${label} has unknown type "${type}"; expected workout or daily.`)
  }

  return {
    workoutConflict: currentFormat ? 'id' : 'natural-key',
    legacy: !currentFormat,
    workouts: [...workouts.values()].map((workout) =>
      validateWorkout(
        {
          id: workout.id,
          name: workout.name,
          date: workout.date,
          dailyMetricId: null,
          startedAt: workout.startedAt,
          durationS: workout.durationS,
          notes: workout.notes,
          exercises: [...workout.exercises.values()].map((builder) => ({
            id: builder.id,
            exercise: builder.exercise,
            sets: [...builder.sets.entries()]
              .sort(([a], [b]) => a - b)
              .map(([, set]) => set),
          })),
        },
        `CSV workout ${workout.date} ${workout.name}`,
      ),
    ),
    dailyMetrics: [...dailyMetrics.values()],
  }
}

export async function importGuestCsv(
  text: string,
  catalog: Exercise[],
  options: { allowLegacy?: boolean } = {},
): Promise<GuestRestoreResult> {
  const patch = parseGuestCsv(text, catalog)
  if (patch.legacy && (patch.workouts?.length ?? 0) > 0 && !options.allowLegacy) {
    throw new TransferError('Legacy CSV workout import requires explicit confirmation.')
  }
  return mergeGuestData(patch, { workoutConflict: patch.workoutConflict })
}
