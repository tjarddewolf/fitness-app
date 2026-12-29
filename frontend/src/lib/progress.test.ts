import { describe, expect, it } from 'vitest'
import type { DailyMetric, HistoryExercise, HistoryWorkout, WorkoutSet } from './types'
import {
  bodyweightSeries,
  daysAgoISO,
  filterWindow,
  inWindow,
  latestBodyweight,
  selectWindow,
  sessionCount,
  topExercises,
  weeklyVolume,
} from './progress'

const NOW = new Date(2026, 1, 14, 12, 0) // 2026-02-14 local

function set(id: string, reps: number, kg: number): WorkoutSet {
  return { id, reps, weight_kg: kg, rir: null, rest_s: 90 }
}

function he(id: string, exId: string, name: string, sets: WorkoutSet[]): HistoryExercise {
  return {
    id,
    exercise: {
      id: exId,
      name,
      description: '',
      muscle_group: null,
      equipment: null,
      type: null,
      level: null,
    },
    sets,
  }
}

function w(id: string, daysAgo: number, exercises: HistoryExercise[]): HistoryWorkout {
  return { id, name: id, date: daysAgoISO(daysAgo, NOW), exercises }
}

function metric(date: string, kg: number | null): DailyMetric {
  return {
    date,
    bodyweight_kg: kg,
    sleep_h: null,
    calories: null,
    protein_g: null,
    recovery: null,
    notes: '',
  }
}

describe('window filtering', () => {
  it('includes boundary dates and excludes future dates', () => {
    expect(inWindow(daysAgoISO(7, NOW), 7, NOW)).toBe(true) // exactly 7 days ago
    expect(inWindow(daysAgoISO(0, NOW), 7, NOW)).toBe(true) // today
    expect(inWindow(daysAgoISO(8, NOW), 7, NOW)).toBe(false)
    expect(inWindow(daysAgoISO(-1, NOW), 7, NOW)).toBe(false) // tomorrow
  })

  it('selectWindow returns the first non-empty window, or null', () => {
    const recent = [w('w1', 2, [he('h1', 'e1', 'A', [set('s1', 5, 100)])])]
    expect(selectWindow(recent, NOW)).toMatchObject({ days: 90 })
    expect(selectWindow(recent, NOW)?.workouts).toHaveLength(1)

    const old = [w('w2', 100, [he('h2', 'e1', 'A', [set('s2', 5, 100)])])]
    expect(selectWindow(old, NOW)).toBeNull()
    expect(selectWindow([], NOW)).toBeNull()
  })

  it('filterWindow filters by recency', () => {
    const workouts = [w('w1', 2, []), w('w2', 10, []), w('w3', 40, [])]
    expect(filterWindow(workouts, 7, NOW).map((x) => x.id)).toEqual(['w1'])
    expect(filterWindow(workouts, 30, NOW).map((x) => x.id)).toEqual(['w1', 'w2'])
    expect(filterWindow(workouts, 90, NOW)).toHaveLength(3)
  })
})

describe('stat card math', () => {
  const workouts = [
    w('w1', 2, [he('h1', 'e1', 'A', [set('s1', 8, 80), set('s2', 6, 82.5)])]), // 1135 kg
    w('w2', 5, [he('h2', 'e2', 'B', [set('s3', 5, 100), set('s4', 5, 100)])]), // 1000 kg
    w('w3', 10, [he('h3', 'e3', 'C', [set('s5', 10, 0)])]), // 0 kg (bodyweight)
    w('w4', 20, [he('h4', 'e4', 'D', [set('s6', 5, 140)])]), // 700 kg
  ]

  it('weeklyVolume sums only the last 7 days', () => {
    expect(weeklyVolume(workouts, NOW)).toBe(2135) // w1 + w2
  })

  it('sessionCount counts the last 7 days by default and accepts custom windows', () => {
    expect(sessionCount(workouts, NOW)).toBe(2)
    expect(sessionCount(workouts, NOW, 28)).toBe(4)
  })
})

describe('topExercises', () => {
  const workouts = [
    // 2 days ago
    w('w1', 2, [
      he('h1', 'bench', 'Bench press', [set('s1', 8, 80), set('s2', 6, 82.5)]),
      he('h2', 'pullup', 'Pull-ups', [set('s3', 8, 0), set('s4', 6, 0)]),
    ]),
    // 5 days ago
    w('w2', 5, [
      he('h3', 'squat', 'Back squat', [set('s5', 5, 100), set('s6', 5, 100)]),
      he('h4', 'bench', 'Bench press', [set('s7', 5, 100)]),
    ]),
    // 10 days ago
    w('w3', 10, [he('h5', 'pullup', 'Pull-ups', [set('s8', 10, 0)])]),
    // 20 days ago
    w('w4', 20, [
      he('h6', 'bench', 'Bench press', [set('s9', 8, 60)]),
      he('h7', 'dead', 'Deadlift', [set('s10', 5, 140)]),
    ]),
  ]

  it('ranks by number of sessions, ties broken by name', () => {
    const top = topExercises(workouts)
    expect(top.map((e) => e.name)).toEqual(['Bench press', 'Pull-ups', 'Back squat', 'Deadlift'])
    expect(top.map((e) => e.sessions)).toEqual([3, 2, 1, 1])
  })

  it('limits to 5 exercises', () => {
    const many = Array.from({ length: 7 }, (_, i) =>
      w(`w${i}`, i + 1, [he(`h${i}`, `e${i}`, `Ex ${i}`, [set(`s${i}`, 5, 100)])]),
    )
    expect(topExercises(many)).toHaveLength(5)
  })

  it('computes weighted improvement from first→last session best e1RM', () => {
    const bench = topExercises(workouts).find((e) => e.exerciseId === 'bench')!
    // oldest (20d): e1rm(60,8) = 76; newest (2d): max(e1rm(80,8)=101.33, e1rm(82.5,6)=99)
    // (101.333 - 76) / 76 = 33.33%
    expect(bench.improvementPct).toBeCloseTo(33.33, 1)
    expect(bench.isBodyweight).toBe(false)
    expect(bench.series).toHaveLength(3)
    // series sorted oldest→newest with top-set kg and total reps
    expect(bench.series[0]).toMatchObject({ topKg: 60, totalReps: 8 })
    expect(bench.series[2]).toMatchObject({ topKg: 82.5, totalReps: 14 })
    expect(bench.series.map((s) => s.date)).toEqual([
      daysAgoISO(20, NOW),
      daysAgoISO(5, NOW),
      daysAgoISO(2, NOW),
    ])
  })

  it('falls back to reps for bodyweight exercises', () => {
    const pullup = topExercises(workouts).find((e) => e.exerciseId === 'pullup')!
    expect(pullup.isBodyweight).toBe(true)
    // oldest (10d): 10 reps; newest (2d): 8 reps → (8-10)/10 = -20%
    expect(pullup.improvementPct).toBeCloseTo(-20, 1)
    expect(pullup.series.every((s) => s.topKg === 0)).toBe(true)
  })

  it('returns null improvement for single-session exercises', () => {
    const squat = topExercises(workouts).find((e) => e.exerciseId === 'squat')!
    expect(squat.sessions).toBe(1)
    expect(squat.improvementPct).toBeNull()
  })

  it('skips exercises with no sets', () => {
    const empty = [w('w1', 1, [he('h1', 'e1', 'A', [])])]
    expect(topExercises(empty)).toEqual([])
  })
})

describe('bodyweight series', () => {
  it('skips days without a reading and sorts oldest→newest', () => {
    const metrics = [
      metric(daysAgoISO(3, NOW), 81.8),
      metric(daysAgoISO(1, NOW), null),
      metric(daysAgoISO(10, NOW), 82.5),
    ]
    expect(bodyweightSeries(metrics)).toEqual([
      { date: daysAgoISO(10, NOW), kg: 82.5 },
      { date: daysAgoISO(3, NOW), kg: 81.8 },
    ])
    expect(latestBodyweight(metrics)).toEqual({ date: daysAgoISO(3, NOW), kg: 81.8 })
  })

  it('returns null when there are no readings', () => {
    expect(latestBodyweight([])).toBeNull()
    expect(latestBodyweight([metric(daysAgoISO(1, NOW), null)])).toBeNull()
  })
})
