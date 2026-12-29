import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from './types'

const { catalog } = vi.hoisted(() => ({ catalog: [] as Exercise[] }))
vi.mock('./guest-catalog', () => ({ GUEST_CATALOG: catalog }))

import * as api from './api'
import { storeToken } from './auth'

const DEFAULT_NAMES = [
  'Romanian deadlift',
  'Back squat',
  'Pull-up',
  'Bench press',
  'Bulgarian split squat',
]

function exercise(name: string): Exercise {
  return {
    id: name,
    name,
    description: '',
    muscle_group: null,
    equipment: null,
    type: null,
    level: null,
  }
}

beforeEach(() => {
  localStorage.clear()
  storeToken(null)
  catalog.length = 0
})

describe('guest preferred-exercise initialization', () => {
  it('leaves incomplete defaults unpersisted and retries with a complete catalog', async () => {
    catalog.push(exercise('Bench press'))
    await expect(api.getPreferredExercises()).rejects.toMatchObject({ status: 503 })
    expect(localStorage.getItem('fitboii_guest_preferred_exercises')).toBeNull()

    catalog.length = 0
    for (const name of DEFAULT_NAMES) catalog.push(exercise(name))
    const initialized = await api.getPreferredExercises()
    expect(initialized.map((item) => item.name)).toEqual(DEFAULT_NAMES)
    expect(JSON.parse(localStorage.getItem('fitboii_guest_preferred_exercises') ?? 'null')).toEqual(
      DEFAULT_NAMES,
    )
  })

  it('never replaces an intentional empty list during later catalog loads', async () => {
    localStorage.setItem('fitboii_guest_preferred_exercises', '[]')
    catalog.push(exercise('Bench press'))
    expect(await api.getPreferredExercises()).toEqual([])
    expect(localStorage.getItem('fitboii_guest_preferred_exercises')).toBe('[]')
  })

  it('accepts 15 and rejects 16 without overwriting the saved list', async () => {
    const fifteen = Array.from({ length: 15 }, (_, index) => exercise(`Exercise ${index}`))
    await api.savePreferredExercises(fifteen)
    expect(
      JSON.parse(localStorage.getItem('fitboii_guest_preferred_exercises') ?? '[]'),
    ).toHaveLength(15)

    await expect(
      api.savePreferredExercises([...fifteen, exercise('Exercise 15')]),
    ).rejects.toMatchObject({ status: 422 })
    expect(
      JSON.parse(localStorage.getItem('fitboii_guest_preferred_exercises') ?? '[]'),
    ).toHaveLength(15)
  })
})
