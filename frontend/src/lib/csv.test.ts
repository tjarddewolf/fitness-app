import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadCsv, workoutsToCsv } from './csv'
import type { HistoryWorkout } from './types'

const WORKOUTS: HistoryWorkout[] = [
  {
    id: 'w1',
    name: 'Push day',
    date: '2026-02-14',
    exercises: [
      {
        id: 'h1',
        exercise: {
          id: 'e1',
          name: 'Bench press',
          description: '',
          muscle_group: 'Chest',
          equipment: 'Barbell',
          type: 'Strength',
          level: 'Intermediate',
        },
        sets: [
          { id: 's1', reps: 8, weight_kg: 80, rir: 2, rest_s: 90 },
          { id: 's2', reps: 6, weight_kg: 82.5, rir: null, rest_s: 120 },
        ],
      },
    ],
  },
]

describe('workoutsToCsv', () => {
  it('writes the header and one row per set', () => {
    const lines = workoutsToCsv(WORKOUTS).split('\n')
    expect(lines[0]).toBe('date,workout,exercise,set,reps,weight_kg,rir,rest')
    expect(lines[1]).toBe('2026-02-14,Push day,Bench press,1,8,80,2,90')
    expect(lines[2]).toBe('2026-02-14,Push day,Bench press,2,6,82.5,,120')
    expect(lines).toHaveLength(3)
  })

  it('quotes cells containing commas or quotes', () => {
    const csv = workoutsToCsv([{ ...WORKOUTS[0], name: 'Leg, "heavy" day' }])
    expect(csv.split('\n')[1]).toContain('"Leg, ""heavy"" day"')
  })

  it('returns just the header when there are no workouts', () => {
    expect(workoutsToCsv([])).toBe('date,workout,exercise,set,reps,weight_kg,rir,rest')
  })
})

describe('downloadCsv', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('creates an object URL, clicks a download anchor, and revokes the URL', () => {
    const createSpy = vi.fn(() => 'blob:mock')
    const revokeSpy = vi.fn()
    Object.assign(URL, { createObjectURL: createSpy, revokeObjectURL: revokeSpy })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    downloadCsv('export.csv', 'a,b\n1,2')

    expect(createSpy).toHaveBeenCalledWith(expect.any(Blob))
    expect(clickSpy).toHaveBeenCalled()
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock')
  })
})
