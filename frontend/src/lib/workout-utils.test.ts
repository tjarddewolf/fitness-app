import { describe, expect, it } from 'vitest'
import type { HistoryExercise, HistoryWorkout, WorkoutExercise, WorkoutSet } from './types'
import {
  defaultWorkoutName,
  e1rm,
  exerciseVolume,
  formatElapsed,
  formatKg,
  historyWorkoutStats,
  setVolume,
  toISODate,
  toReadOnlyWorkoutExercise,
  workoutStats,
} from './workout-utils'

function set(reps: number, kg: number): WorkoutSet {
  return { id: `${reps}-${kg}`, reps, weight_kg: kg, rir: null, rest_s: 90 }
}

function we(done: boolean, sets: WorkoutSet[]): WorkoutExercise {
  return {
    id: Math.random().toString(36).slice(2),
    exercise: {
      id: 'e',
      name: 'E',
      description: '',
      muscle_group: null,
      equipment: null,
      type: null,
      level: null,
    },
    sets,
    done,
    collapsed: false,
  }
}

describe('volume', () => {
  it('computes per-set, per-exercise, and workout volume', () => {
    expect(setVolume(set(8, 82.5))).toBe(660)
    const a = we(true, [set(8, 82.5), set(8, 82.5)])
    const b = we(false, [set(5, 100)])
    expect(exerciseVolume(a)).toBe(1320)
    expect(workoutStats([a, b])).toEqual({ done: 1, total: 2, sets: 3, volume: 1820 })
  })

  it('handles an empty workout', () => {
    expect(workoutStats([])).toEqual({ done: 0, total: 0, sets: 0, volume: 0 })
  })
})

describe('defaultWorkoutName', () => {
  it('formats YYYYMMDD Workout in local time', () => {
    expect(defaultWorkoutName(new Date(2026, 1, 14, 10, 30))).toBe('20260214 Workout')
    expect(defaultWorkoutName(new Date(2026, 11, 31, 23, 59))).toBe('20261231 Workout')
  })
})

describe('e1rm', () => {
  it('uses the kg × (1 + reps/30) proxy', () => {
    expect(e1rm(100, 0)).toBe(100)
    expect(e1rm(100, 30)).toBe(200)
    expect(e1rm(82.5, 8)).toBeCloseTo(104.5)
  })
})

describe('formatElapsed', () => {
  it('formats m:ss below an hour', () => {
    expect(formatElapsed(0)).toBe('0:00')
    expect(formatElapsed(65)).toBe('1:05')
    expect(formatElapsed(599)).toBe('9:59')
  })

  it('formats h:mm:ss at and above an hour', () => {
    expect(formatElapsed(3600)).toBe('1:00:00')
    expect(formatElapsed(3661)).toBe('1:01:01')
  })

  it('clamps negatives to zero', () => {
    expect(formatElapsed(-5)).toBe('0:00')
  })
})

describe('formatKg', () => {
  it('trims trailing .0 but keeps one decimal otherwise', () => {
    expect(formatKg(100)).toBe('100')
    expect(formatKg(82.5)).toBe('82.5')
    expect(formatKg(82.55)).toBe('82.6')
  })
})

describe('toISODate', () => {
  it('formats local yyyy-mm-dd with zero padding', () => {
    expect(toISODate(new Date(2026, 1, 4, 23, 30))).toBe('2026-02-04')
    expect(toISODate(new Date(2026, 11, 31, 1, 0))).toBe('2026-12-31')
  })
})

const EX = {
  id: 'e',
  name: 'E',
  description: '',
  muscle_group: null,
  equipment: null,
  type: null,
  level: null,
}

describe('historyWorkoutStats', () => {
  it('sums sets and volume across exercises', () => {
    const w: HistoryWorkout = {
      id: 'w1',
      name: 'Leg day',
      date: '2026-02-14',
      exercises: [
        { id: 'h1', exercise: EX, sets: [set(5, 100), set(5, 100)] },
        { id: 'h2', exercise: EX, sets: [set(8, 60)] },
      ],
    }
    // 2×(5×100) + 8×60 = 1480
    expect(historyWorkoutStats(w)).toEqual({ sets: 3, volume: 1480 })
  })
})

describe('toReadOnlyWorkoutExercise', () => {
  it('maps a logged exercise to a done, collapsed card', () => {
    const h: HistoryExercise = { id: 'h1', exercise: EX, sets: [set(8, 82.5)] }
    const we = toReadOnlyWorkoutExercise(h)
    expect(we).toMatchObject({ id: 'h1', done: true, collapsed: true })
    expect(we.exercise).toBe(EX)
    expect(we.sets).toHaveLength(1)
  })
})
