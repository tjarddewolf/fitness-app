import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./runtime', () => ({ STATIC_MODE: true }))

import * as api from './api'
import { resetGuestStorageForTests } from './guest-storage'

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

beforeEach(async () => {
  localStorage.clear()
  await resetGuestStorageForTests()
  fetchMock.mockReset()
})

describe('production static API mode', () => {
  it('ignores a stale JWT and uses only the bundled catalog and IndexedDB', async () => {
    localStorage.setItem('fitboii_token', 'old-hybrid-token')

    expect(await api.getAccount()).toMatchObject({ id: 'guest', display_name: 'Guest' })
    expect(await api.listExercises()).toHaveLength(2876)
    expect(await api.listWorkouts()).toEqual([])

    await api.saveSettings({ units: 'lbs', defaultRestS: 120, weeklyGoal: 5 })
    expect(await api.getSettings()).toEqual({ units: 'lbs', defaultRestS: 120, weeklyGoal: 5 })
    await expect(api.login('a@b.c', 'password')).rejects.toMatchObject({ status: 400 })
    await expect(api.register('invite', 'a@b.c', 'A', 'password')).rejects.toMatchObject({
      status: 400,
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
