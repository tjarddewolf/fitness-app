import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GUEST_DAILY_KEY,
  GUEST_DATABASE_NAME,
  GUEST_DATABASE_VERSION,
  GUEST_PREFERRED_EXERCISES_KEY,
  GUEST_SETTINGS_KEY,
  GUEST_WORKOUTS_KEY,
  getGuestPreferredExerciseNames,
  getGuestSettings,
  listGuestDailyMetrics,
  listGuestWorkouts,
  resetGuestStorageForTests,
} from './guest-storage'
import type { DailyMetric, HistoryWorkout, Settings } from './types'

const EXERCISE = {
  id: 'exercise-1',
  name: 'Bench press',
  description: '',
  muscle_group: 'Chest',
  equipment: 'Barbell',
  type: 'Strength',
  level: 'Intermediate',
}

function workout(id: string, name: string, date = '2026-02-14'): HistoryWorkout {
  return {
    id,
    name,
    date,
    dailyMetricId: null,
    exercises: [
      {
        id: `${id}-exercise`,
        exercise: EXERCISE,
        sets: [{ id: `${id}-set`, reps: 5, weight_kg: 100, rir: 2, rest_s: 120 }],
      },
    ],
  }
}

function daily(date: string, bodyweight: number): DailyMetric {
  return {
    date,
    bodyweight_kg: bodyweight,
    sleep_h: 8,
    calories: 2200,
    protein_g: 180,
    recovery: 2,
    notes: '',
  }
}

const SETTINGS: Settings = { units: 'kg', defaultRestS: 90, weeklyGoal: 3 }

function openRawDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(GUEST_DATABASE_NAME, GUEST_DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      const workouts = db.createObjectStore('workouts', { keyPath: 'id' })
      workouts.createIndex('date', 'date', { unique: false })
      db.createObjectStore('daily', { keyPath: 'date' })
      db.createObjectStore('meta', { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** Seed version-1 data without the migration marker to exercise import conflicts. */
async function seedExistingDatabase() {
  const db = await openRawDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(['workouts', 'daily', 'meta'], 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
      transaction.objectStore('workouts').put({
        id: 'existing-workout',
        date: '2026-02-14',
        order: 0,
        value: workout('existing-workout', 'Existing workout'),
      })
      transaction.objectStore('daily').put(daily('2026-02-14', 80))
      transaction.objectStore('meta').put({
        key: 'settings',
        value: { units: 'lbs', defaultRestS: 150, weeklyGoal: 5 },
      })
      transaction.objectStore('meta').put({
        key: 'preferredExercises',
        value: ['Existing exercise'],
      })
    })
  } finally {
    db.close()
  }
}

beforeEach(async () => {
  localStorage.clear()
  await resetGuestStorageForTests()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('guest localStorage migration', () => {
  it('imports every legacy data type once and retains the legacy backup keys', async () => {
    const legacyWorkout = workout('legacy-workout', 'Legacy workout')
    const legacyDaily = daily('2026-02-14', 82.5)
    localStorage.setItem(GUEST_WORKOUTS_KEY, JSON.stringify([legacyWorkout]))
    localStorage.setItem(GUEST_DAILY_KEY, JSON.stringify({ [legacyDaily.date]: legacyDaily }))
    localStorage.setItem(GUEST_SETTINGS_KEY, JSON.stringify(SETTINGS))
    localStorage.setItem(GUEST_PREFERRED_EXERCISES_KEY, JSON.stringify([]))

    expect(await listGuestWorkouts()).toMatchObject([
      { id: 'legacy-workout', name: 'Legacy workout' },
    ])
    expect(await listGuestDailyMetrics()).toEqual([legacyDaily])
    expect(await getGuestSettings()).toEqual(SETTINGS)
    expect(await getGuestPreferredExerciseNames()).toEqual([])

    // The source keys are a backup, not an active second copy of the data.
    expect(localStorage.getItem(GUEST_WORKOUTS_KEY)).toBe(JSON.stringify([legacyWorkout]))
    expect(localStorage.getItem(GUEST_PREFERRED_EXERCISES_KEY)).toBe('[]')

    localStorage.setItem(
      GUEST_WORKOUTS_KEY,
      JSON.stringify([workout('later-legacy-workout', 'Should not import')]),
    )
    localStorage.setItem(
      GUEST_SETTINGS_KEY,
      JSON.stringify({ units: 'lbs', defaultRestS: 200, weeklyGoal: 9 }),
    )
    localStorage.setItem(GUEST_PREFERRED_EXERCISES_KEY, JSON.stringify(['Should not import']))

    expect(await listGuestWorkouts()).toHaveLength(1)
    expect(await getGuestSettings()).toEqual(SETTINGS)
    expect(await getGuestPreferredExerciseNames()).toEqual([])
  })

  it('does not overwrite existing IndexedDB records and imports only missing rows', async () => {
    await seedExistingDatabase()
    localStorage.setItem(
      GUEST_WORKOUTS_KEY,
      JSON.stringify([
        workout('existing-workout', 'Legacy replacement'),
        workout('legacy-only', 'Legacy only', '2026-02-15'),
      ]),
    )
    localStorage.setItem(
      GUEST_DAILY_KEY,
      JSON.stringify({
        '2026-02-14': daily('2026-02-14', 99),
        '2026-02-15': daily('2026-02-15', 81),
      }),
    )
    localStorage.setItem(
      GUEST_SETTINGS_KEY,
      JSON.stringify({ units: 'kg', defaultRestS: 10, weeklyGoal: 1 }),
    )
    localStorage.setItem(GUEST_PREFERRED_EXERCISES_KEY, JSON.stringify(['Legacy exercise']))

    const workouts = await listGuestWorkouts()
    expect(workouts).toHaveLength(2)
    expect(workouts.find((item) => item.id === 'existing-workout')?.name).toBe('Existing workout')
    expect(workouts.find((item) => item.id === 'legacy-only')?.name).toBe('Legacy only')

    const metrics = await listGuestDailyMetrics()
    expect(metrics.find((item) => item.date === '2026-02-14')?.bodyweight_kg).toBe(80)
    expect(metrics.find((item) => item.date === '2026-02-15')?.bodyweight_kg).toBe(81)
    expect(await getGuestSettings()).toEqual({
      units: 'lbs',
      defaultRestS: 150,
      weeklyGoal: 5,
    })
    expect(await getGuestPreferredExerciseNames()).toEqual(['Existing exercise'])
  })

  it('keeps missing preferences distinct from an intentional empty list', async () => {
    expect(await getGuestPreferredExerciseNames()).toBeUndefined()
  })

  it('imports an intentional empty preference list without initializing defaults', async () => {
    localStorage.setItem(GUEST_PREFERRED_EXERCISES_KEY, '[]')
    expect(await getGuestPreferredExerciseNames()).toEqual([])
  })

  it('retries the import after a transient legacy localStorage read failure', async () => {
    const originalGetItem = Storage.prototype.getItem
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => {
      if (key === GUEST_WORKOUTS_KEY) throw new Error('temporary legacy read failure')
      return originalGetItem.call(localStorage, key)
    })

    await expect(listGuestWorkouts()).rejects.toThrow('temporary legacy read failure')
    getItemSpy.mockRestore()

    localStorage.setItem(
      GUEST_WORKOUTS_KEY,
      JSON.stringify([workout('recovered-legacy', 'Recovered legacy')]),
    )
    expect(await listGuestWorkouts()).toMatchObject([
      { id: 'recovered-legacy', name: 'Recovered legacy' },
    ])
  })

  it('retries after a synchronous IndexedDB open failure', async () => {
    const openSpy = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('temporary open failure')
    })

    await expect(listGuestWorkouts()).rejects.toThrow('temporary open failure')
    openSpy.mockRestore()

    localStorage.setItem(
      GUEST_WORKOUTS_KEY,
      JSON.stringify([workout('opened-legacy', 'Opened legacy')]),
    )
    expect(await listGuestWorkouts()).toMatchObject([
      { id: 'opened-legacy', name: 'Opened legacy' },
    ])
  })
})
