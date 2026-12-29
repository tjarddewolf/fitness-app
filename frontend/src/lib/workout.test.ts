import { describe, expect, it } from 'vitest'
import type { Exercise } from './types'
import { createWorkout, workoutReducer } from './workout'

const SQUAT: Exercise = {
  id: 'ex-squat',
  name: 'Back squat',
  description: '',
  muscle_group: 'Quadriceps',
  equipment: 'Barbell',
  type: 'Strength',
  level: 'Intermediate',
}

const BENCH: Exercise = {
  id: 'ex-bench',
  name: 'Bench press',
  description: '',
  muscle_group: 'Chest',
  equipment: 'Barbell',
  type: 'Strength',
  level: 'Intermediate',
}

const NOW = new Date(2026, 1, 14, 10, 0)

describe('createWorkout', () => {
  it('starts empty with the default YYYYMMDD name', () => {
    const w = createWorkout(NOW)
    expect(w.name).toBe('20260214 Workout')
    expect(w.exercises).toEqual([])
    expect(w.notes).toBe('')
    expect(w.startedAt).toBe(NOW)
  })
})

describe('workoutReducer', () => {
  it('adds an exercise with one prefilled set', () => {
    let w = createWorkout(NOW)
    w = workoutReducer(w, {
      type: 'addExercise',
      exercise: SQUAT,
      prefill: { reps: 8, weight_kg: 82.5 },
      defaultRestS: 120,
    })
    expect(w.exercises).toHaveLength(1)
    const we = w.exercises[0]
    expect(we.exercise.name).toBe('Back squat')
    expect(we.done).toBe(false)
    expect(we.collapsed).toBe(false)
    expect(we.sets).toHaveLength(1)
    expect(we.sets[0]).toMatchObject({ reps: 8, weight_kg: 82.5, rir: null, rest_s: 120 })
  })

  it('adds an exercise with an empty set when there is no prefill', () => {
    let w = createWorkout(NOW)
    w = workoutReducer(w, { type: 'addExercise', exercise: SQUAT, prefill: null, defaultRestS: 90 })
    expect(w.exercises[0].sets[0]).toMatchObject({ reps: 0, weight_kg: 0, rest_s: 90 })
  })

  it('adds a set prefilled from the previous session', () => {
    let w = createWorkout(NOW)
    w = workoutReducer(w, { type: 'addExercise', exercise: SQUAT, prefill: null, defaultRestS: 90 })
    const exerciseId = w.exercises[0].id
    w = workoutReducer(w, {
      type: 'addSet',
      exerciseId,
      prefill: { reps: 6, weight_kg: 90 },
      defaultRestS: 90,
    })
    expect(w.exercises[0].sets).toHaveLength(2)
    expect(w.exercises[0].sets[1]).toMatchObject({ reps: 6, weight_kg: 90 })
  })

  it('updates and deletes sets', () => {
    let w = createWorkout(NOW)
    w = workoutReducer(w, { type: 'addExercise', exercise: SQUAT, prefill: null, defaultRestS: 90 })
    const exerciseId = w.exercises[0].id
    const setId = w.exercises[0].sets[0].id
    w = workoutReducer(w, {
      type: 'updateSet',
      exerciseId,
      setId,
      patch: { reps: 10, weight_kg: 60, rir: 2 },
    })
    expect(w.exercises[0].sets[0]).toMatchObject({ reps: 10, weight_kg: 60, rir: 2 })
    w = workoutReducer(w, { type: 'deleteSet', exerciseId, setId })
    expect(w.exercises[0].sets).toHaveLength(0)
  })

  it('toggleDone completes and collapses; toggling back re-opens', () => {
    let w = createWorkout(NOW)
    w = workoutReducer(w, { type: 'addExercise', exercise: SQUAT, prefill: null, defaultRestS: 90 })
    const exerciseId = w.exercises[0].id
    w = workoutReducer(w, { type: 'toggleDone', exerciseId })
    expect(w.exercises[0].done).toBe(true)
    expect(w.exercises[0].collapsed).toBe(true)
    w = workoutReducer(w, { type: 'setCollapsed', exerciseId, collapsed: false })
    expect(w.exercises[0].collapsed).toBe(false)
    expect(w.exercises[0].done).toBe(true)
    w = workoutReducer(w, { type: 'toggleDone', exerciseId })
    expect(w.exercises[0].done).toBe(false)
    expect(w.exercises[0].collapsed).toBe(false)
  })

  it('reorders exercises and ignores out-of-range moves', () => {
    let w = createWorkout(NOW)
    w = workoutReducer(w, { type: 'addExercise', exercise: SQUAT, prefill: null, defaultRestS: 90 })
    w = workoutReducer(w, { type: 'addExercise', exercise: BENCH, prefill: null, defaultRestS: 90 })
    expect(w.exercises.map((e) => e.exercise.name)).toEqual(['Back squat', 'Bench press'])
    w = workoutReducer(w, { type: 'reorder', from: 0, to: 1 })
    expect(w.exercises.map((e) => e.exercise.name)).toEqual(['Bench press', 'Back squat'])
    const same = workoutReducer(w, { type: 'reorder', from: 0, to: 5 })
    expect(same).toBe(w)
  })

  it('removes exercises and edits name/notes', () => {
    let w = createWorkout(NOW)
    w = workoutReducer(w, { type: 'addExercise', exercise: SQUAT, prefill: null, defaultRestS: 90 })
    const exerciseId = w.exercises[0].id
    w = workoutReducer(w, { type: 'setName', name: 'Leg day' })
    w = workoutReducer(w, { type: 'setNotes', notes: 'felt strong' })
    expect(w.name).toBe('Leg day')
    expect(w.notes).toBe('felt strong')
    w = workoutReducer(w, { type: 'removeExercise', id: exerciseId })
    expect(w.exercises).toHaveLength(0)
  })
})
