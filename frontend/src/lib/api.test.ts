/**
 * API facade tests: guest mode (IndexedDB, no fetch) and remote mode (fetch
 * mapping). Screens mock this module, so these tests pin the wire formats and
 * the guest/remote branch behavior.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from './api'
import { storeToken } from './auth'
import {
  getGuestPreferredExerciseNames,
  getGuestSettings,
  listGuestWorkouts,
  resetGuestStorageForTests,
} from './guest-storage'
import type { Exercise, Workout } from './types'

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const EXERCISE: Exercise = {
  id: 'ex1',
  name: 'Bench press',
  description: '',
  muscle_group: 'Chest',
  equipment: 'Barbell',
  type: 'Strength',
  level: 'Intermediate',
}

function makeWorkout(overrides: Partial<Workout> = {}): Workout {
  return {
    name: 'Leg day',
    startedAt: new Date(2026, 1, 14, 10, 0),
    notes: 'felt strong',
    exercises: [
      {
        id: 'we1',
        exercise: EXERCISE,
        sets: [{ id: 's1', reps: 5, weight_kg: 100, rir: 2, rest_s: 120 }],
        done: false,
        collapsed: false,
      },
    ],
    ...overrides,
  }
}

beforeEach(async () => {
  localStorage.clear()
  await resetGuestStorageForTests()
  fetchMock.mockReset()
})

describe('guest mode (no token)', () => {
  it('returns the full bundled catalog without fetching', async () => {
    const exercises = await api.listExercises()
    expect(exercises).toHaveLength(2876)
    expect(new Set(exercises.map((exercise) => exercise.id)).size).toBe(2876)
    expect(new Set(exercises.map((exercise) => exercise.name)).size).toBe(2876)
    expect(exercises[0]).toHaveProperty('muscle_group')
    expect(exercises.find((exercise) => exercise.name === 'Zercher squat')).toBeDefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('preserves the original sample IDs for existing guest workouts', async () => {
    const exercises = await api.listExercises()
    expect(exercises.find((exercise) => exercise.name === 'Back squat')?.id).toBe('sample-01')
    expect(
      exercises.find((exercise) => exercise.name === 'Isometric Neck Exercise - Front And Back')
        ?.id,
    ).toBe('sample-17')
  })

  it('round-trips workouts through IndexedDB', async () => {
    await api.saveWorkout(makeWorkout())
    const list = await api.listWorkouts()
    expect(list).toHaveLength(1)
    expect(list[0].name).toBe('Leg day')
    expect(list[0].date).toBe('2026-02-14')
    expect(list[0].exercises[0].exercise.name).toBe('Bench press')
    expect(list[0].exercises[0].sets[0]).toMatchObject({ reps: 5, weight_kg: 100, rest_s: 120 })
    expect(fetchMock).not.toHaveBeenCalled()
    // New guest writes do not recreate the legacy localStorage key.
    expect(await listGuestWorkouts()).toHaveLength(1)
    expect(localStorage.getItem('fitboii_guest_workouts')).toBeNull()
  })

  it('filters guest workouts by from/to', async () => {
    await api.saveWorkout(makeWorkout())
    await api.saveWorkout(
      makeWorkout({ startedAt: new Date(2025, 0, 1, 10, 0), name: 'Old' }),
    )
    expect(await api.listWorkouts({ from: '2026-01-01' })).toHaveLength(1)
    expect(await api.listWorkouts({ to: '2025-12-31' })).toHaveLength(1)
  })

  it('computes last-set prefill from the most recent guest workout', async () => {
    await api.saveWorkout(makeWorkout())
    await api.saveWorkout(
      makeWorkout({
        startedAt: new Date(2026, 1, 20, 10, 0),
        exercises: [
          {
            id: 'we2',
            exercise: EXERCISE,
            sets: [{ id: 's2', reps: 6, weight_kg: 85, rir: null, rest_s: 90 }],
            done: false,
            collapsed: false,
          },
        ],
      }),
    )
    expect(await api.getLastSet('ex1')).toEqual({ reps: 6, weight_kg: 85 })
    expect(await api.getLastSet('unknown')).toBeNull()
  })

  it('uses the newest same-day session for history and prefill and preserves metadata', async () => {
    const older = makeWorkout({
      name: 'Older session',
      startedAt: new Date(2026, 1, 14, 9, 0),
      notes: 'older notes',
    })
    const newer = makeWorkout({
      name: 'Newer session',
      startedAt: new Date(2026, 1, 14, 18, 0),
      notes: 'newer notes',
      exercises: [
        {
          id: 'we-new',
          exercise: EXERCISE,
          sets: [{ id: 's-new', reps: 6, weight_kg: 85, rir: null, rest_s: 90 }],
          done: false,
          collapsed: false,
        },
      ],
    })
    await api.saveWorkout(older)
    await api.saveWorkout(newer)

    const list = await api.listWorkouts()
    expect(list.map((workout) => workout.name)).toEqual(['Newer session', 'Older session'])
    expect(list[0]).toMatchObject({
      notes: 'newer notes',
      startedAt: newer.startedAt.toISOString(),
      durationS: expect.any(Number),
    })
    expect(await api.getLastSet('ex1')).toEqual({ reps: 6, weight_kg: 85 })
  })

  it('rejects invalid guest writes without persisting them', async () => {
    await expect(
      api.saveSettings({ units: 'kg', defaultRestS: -1, weeklyGoal: 3 }),
    ).rejects.toThrow(/at least 0/)
    await expect(
      api.saveDailyMetric({
        date: '2026-02-14',
        bodyweight_kg: null,
        sleep_h: null,
        calories: null,
        protein_g: null,
        recovery: 6,
        notes: '',
      }),
    ).rejects.toThrow(/at most 5/)
    const invalid = makeWorkout()
    invalid.exercises[0].sets[0].reps = -1
    await expect(api.saveWorkout(invalid)).rejects.toThrow(/at least 0/)

    expect(await api.listWorkouts()).toEqual([])
    expect(await api.getSettings()).toEqual({ units: 'kg', defaultRestS: 90, weeklyGoal: 3 })
  })

  it('round-trips daily metrics and settings through IndexedDB', async () => {
    expect(await api.getDailyMetric('2026-02-14')).toBeNull()
    await api.saveDailyMetric({
      date: '2026-02-14',
      bodyweight_kg: 82.5,
      sleep_h: 7.5,
      calories: 2200,
      protein_g: 180,
      recovery: 2,
      notes: 'good',
    })
    expect(await api.getDailyMetric('2026-02-14')).toMatchObject({ bodyweight_kg: 82.5 })
    expect(await api.listDailyMetrics()).toHaveLength(1)

    expect(await api.getSettings()).toEqual({ units: 'kg', defaultRestS: 90, weeklyGoal: 3 })
    await api.saveSettings({ units: 'lbs', defaultRestS: 120, weeklyGoal: 5 })
    expect(await api.getSettings()).toEqual({ units: 'lbs', defaultRestS: 120, weeklyGoal: 5 })
    expect(await getGuestSettings()).toEqual({ units: 'lbs', defaultRestS: 120, weeklyGoal: 5 })
    expect(localStorage.getItem('fitboii_guest_settings')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('initializes guest preferences once and preserves an intentional empty list', async () => {
    const defaults = await api.getPreferredExercises()
    expect(defaults.map((exercise) => exercise.name)).toEqual([
      'Romanian deadlift',
      'Back squat',
      'Pull-up',
      'Bench press',
      'Bulgarian split squat',
    ])

    await api.savePreferredExercises([])
    expect(await getGuestPreferredExerciseNames()).toEqual([])
    expect(localStorage.getItem('fitboii_guest_preferred_exercises')).toBeNull()
    expect(await api.getPreferredExercises()).toEqual([])

    await api.savePreferredExercises([EXERCISE])
    expect((await api.getPreferredExercises()).map((exercise) => exercise.name)).toEqual([
      'Bench press',
    ])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('links same-day guest check-ins and deletes guest workouts', async () => {
    await api.saveWorkout(makeWorkout())
    const [workout] = await api.listWorkouts()
    expect(workout.dailyMetricId).toBeNull()

    await api.saveDailyMetric({
      date: workout.date,
      bodyweight_kg: 82.5,
      sleep_h: null,
      calories: null,
      protein_g: null,
      recovery: null,
      notes: '',
    })
    expect((await api.listWorkouts())[0].dailyMetricId).toBe(workout.date)

    await api.deleteWorkout(workout.id)
    expect(await api.listWorkouts()).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns a guest account and refuses account-only operations', async () => {
    expect(await api.getAccount()).toMatchObject({ display_name: 'Guest', is_admin: false })
    expect(await api.listInvites()).toEqual([])
    await expect(api.changePassword('a', 'b')).rejects.toThrow(/account/)
    await expect(api.createInvite()).rejects.toThrow(/account/)
  })
})

describe('remote mode (token set)', () => {
  beforeEach(() => {
    storeToken('tok123')
  })

  it('login posts credentials and returns the access token', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        access_token: 'abc',
        token_type: 'bearer',
        user_id: 'u1',
        display_name: 'U',
      }),
    )
    const token = await api.login('a@b.c', 'password123')
    expect(token).toBe('abc')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/auth/login')
    expect(JSON.parse(init.body as string)).toEqual({ email: 'a@b.c', password: 'password123' })
  })

  it('sends the Authorization header and maps the workout payload', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: 'sess1',
        name: 'Leg day',
        log_date: '2026-02-14',
        started_at: null,
        duration_s: null,
        notes: '',
        exercises: [],
      }),
    )
    await api.saveWorkout(makeWorkout())
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/workouts')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok123')
    const body = JSON.parse(init.body as string)
    expect(body.name).toBe('Leg day')
    expect(body.log_date).toBe('2026-02-14')
    expect(body.notes).toBe('felt strong')
    expect(body.exercises[0].exercise_id).toBe('ex1')
    expect(body.exercises[0].sets[0]).toMatchObject({
      set: 1,
      reps: 5,
      weight_kg: 100,
      rir: 2,
      rest_s: 120,
    })
  })

  it('maps API workouts to HistoryWorkout', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        total: 1,
        items: [
          {
            id: 'sess1',
            name: 'Push day',
            log_date: '2026-02-14',
            daily_metric_id: 'daily1',
            started_at: null,
            duration_s: 3600,
            notes: 'n',
            exercises: [
              {
                id: 'row1',
                exercise: EXERCISE,
                position: 0,
                sets: [{ set: 1, reps: 8, weight_kg: 80, rir: 2, rest_s: 90 }],
                notes: '',
                volume_kg: 640,
              },
            ],
          },
        ],
      }),
    )
    const list = await api.listWorkouts({ from: '2026-01-01', to: '2026-12-31' })
    const [url] = fetchMock.mock.calls[0]
    expect(url).toContain('/api/workouts?')
    expect(url).toContain('from_date=2026-01-01')
    expect(url).toContain('to_date=2026-12-31')
    expect(list[0]).toMatchObject({
      id: 'sess1',
      name: 'Push day',
      date: '2026-02-14',
      dailyMetricId: 'daily1',
    })
    expect(list[0].exercises[0].exercise.name).toBe('Bench press')
    expect(list[0].exercises[0].sets[0]).toMatchObject({ reps: 8, weight_kg: 80, rest_s: 90 })
  })

  it('deletes a remote workout with the user token', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await api.deleteWorkout('sess1')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/workouts/sess1')
    expect(init.method).toBe('DELETE')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok123')
  })

  it('gets and replaces remote preferred exercises in order', async () => {
    fetchMock.mockResolvedValue(jsonResponse([EXERCISE]))
    expect(await api.getPreferredExercises()).toEqual([EXERCISE])
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/me/preferred-exercises')

    fetchMock.mockResolvedValue(jsonResponse([EXERCISE]))
    await api.savePreferredExercises([EXERCISE])
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('/api/auth/me/preferred-exercises')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({ exercise_ids: ['ex1'] })
  })

  it('maps 404 to null for prefill and daily lookups', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'not found' }, 404))
    expect(await api.getLastSet('ex1')).toBeNull()
    expect(await api.getDailyMetric('2026-02-14')).toBeNull()
  })

  it('maps settings field names both ways', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ units: 'lbs', default_rest_s: 150, weekly_goal: 5 }),
    )
    expect(await api.getSettings()).toEqual({ units: 'lbs', defaultRestS: 150, weeklyGoal: 5 })

    fetchMock.mockResolvedValue(jsonResponse({ units: 'lbs', default_rest_s: 150, weekly_goal: 5 }))
    await api.saveSettings({ units: 'lbs', defaultRestS: 150, weeklyGoal: 5 })
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('/api/auth/me/settings')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({
      units: 'lbs',
      default_rest_s: 150,
      weekly_goal: 5,
    })
  })

  it('fetches all exercise pages', async () => {
    const ex = (id: string): Exercise => ({ ...EXERCISE, id, name: `Ex ${id}` })
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ total: 3, page: 1, page_size: 2, items: [ex('a'), ex('b')] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ total: 3, page: 2, page_size: 2, items: [ex('c')] }),
      )
    const all = await api.listExercises()
    expect(all.map((e) => e.id)).toEqual(['a', 'b', 'c'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][0]).toContain('page=1')
    expect(fetchMock.mock.calls[1][0]).toContain('page=2')
  })

  it('throws ApiError with the backend detail on failures', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Invalid email or password' }, 401))
    // 401 also clears the token; use a 400 to test detail extraction without navigation.
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Bad thing' }, 400))
    await expect(api.login('a@b.c', 'x')).rejects.toMatchObject({
      status: 400,
      message: 'Bad thing',
    })
  })
})
