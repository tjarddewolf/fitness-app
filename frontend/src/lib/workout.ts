import type { Exercise, LastSet, Workout, WorkoutExercise, WorkoutSet } from './types'
import { defaultWorkoutName } from './workout-utils'

export function uid(): string {
  return crypto.randomUUID()
}

export function createWorkout(now: Date = new Date()): Workout {
  return { name: defaultWorkoutName(now), startedAt: now, exercises: [], notes: '' }
}

export function makeSet(prefill: LastSet | null, defaultRestS: number): WorkoutSet {
  return {
    id: uid(),
    reps: prefill?.reps ?? 0,
    weight_kg: prefill?.weight_kg ?? 0,
    rir: null,
    rest_s: defaultRestS,
  }
}

export type WorkoutAction =
  | { type: 'setName'; name: string }
  | { type: 'setNotes'; notes: string }
  | { type: 'addExercise'; exercise: Exercise; prefill: LastSet | null; defaultRestS: number }
  | { type: 'removeExercise'; id: string }
  | { type: 'addSet'; exerciseId: string; prefill: LastSet | null; defaultRestS: number }
  | {
      type: 'updateSet'
      exerciseId: string
      setId: string
      patch: Partial<Omit<WorkoutSet, 'id'>>
    }
  | { type: 'deleteSet'; exerciseId: string; setId: string }
  | { type: 'toggleDone'; exerciseId: string }
  | { type: 'setCollapsed'; exerciseId: string; collapsed: boolean }
  | { type: 'reorder'; from: number; to: number }

function mapExercise(
  workout: Workout,
  exerciseId: string,
  fn: (ex: WorkoutExercise) => WorkoutExercise,
): Workout {
  return {
    ...workout,
    exercises: workout.exercises.map((ex) => (ex.id === exerciseId ? fn(ex) : ex)),
  }
}

function mapSet(
  ex: WorkoutExercise,
  setId: string,
  fn: (set: WorkoutSet) => WorkoutSet,
): WorkoutExercise {
  return { ...ex, sets: ex.sets.map((s) => (s.id === setId ? fn(s) : s)) }
}

export function workoutReducer(workout: Workout, action: WorkoutAction): Workout {
  switch (action.type) {
    case 'setName':
      return { ...workout, name: action.name }
    case 'setNotes':
      return { ...workout, notes: action.notes }
    case 'addExercise': {
      const we: WorkoutExercise = {
        id: uid(),
        exercise: action.exercise,
        sets: [makeSet(action.prefill, action.defaultRestS)],
        done: false,
        collapsed: false,
      }
      return { ...workout, exercises: [...workout.exercises, we] }
    }
    case 'removeExercise':
      return { ...workout, exercises: workout.exercises.filter((ex) => ex.id !== action.id) }
    case 'addSet':
      return mapExercise(workout, action.exerciseId, (ex) => ({
        ...ex,
        sets: [...ex.sets, makeSet(action.prefill, action.defaultRestS)],
      }))
    case 'updateSet':
      return mapExercise(workout, action.exerciseId, (ex) =>
        mapSet(ex, action.setId, (s) => ({ ...s, ...action.patch })),
      )
    case 'deleteSet':
      return mapExercise(workout, action.exerciseId, (ex) => ({
        ...ex,
        sets: ex.sets.filter((s) => s.id !== action.setId),
      }))
    case 'toggleDone':
      return mapExercise(workout, action.exerciseId, (ex) => {
        const done = !ex.done
        // Completing collapses the card; un-completing re-opens it for editing.
        return { ...ex, done, collapsed: done }
      })
    case 'setCollapsed':
      return mapExercise(workout, action.exerciseId, (ex) => ({
        ...ex,
        collapsed: action.collapsed,
      }))
    case 'reorder': {
      const { from, to } = action
      if (from === to || from < 0 || to < 0 || from >= workout.exercises.length || to >= workout.exercises.length)
        return workout
      const exercises = [...workout.exercises]
      const [moved] = exercises.splice(from, 1)
      exercises.splice(to, 0, moved)
      return { ...workout, exercises }
    }
  }
}
