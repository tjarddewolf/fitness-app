import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '@/lib/api'
import { AuthProvider } from './auth-provider'
import { setGuestMode, storeToken, useAuth } from './auth'
import { SettingsProvider } from './settings'
import { useSettings } from './settings-context'
import type { Exercise } from './types'

vi.mock('@/lib/api', () => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  getPreferredExercises: vi.fn(),
  savePreferredExercises: vi.fn(),
}))

const PREFERRED: Exercise = {
  id: 'ex1',
  name: 'Bench press',
  description: '',
  muscle_group: 'Chest',
  equipment: 'Barbell',
  type: 'Strength',
  level: null,
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function Probe() {
  const {
    settings,
    saveSettings,
    preferredExercises,
    preferencesStatus,
    preferencesError,
    savePreferredExercises,
    reloadPreferredExercises,
  } = useSettings()
  return (
    <div>
      <span data-testid="rest">{settings.defaultRestS}</span>
      <span data-testid="preferences">
        {preferredExercises.map((exercise) => exercise.name).join(',')}
      </span>
      <span data-testid="preference-status">{preferencesStatus}</span>
      <span data-testid="preference-error">{preferencesError}</span>
      <button type="button" onClick={reloadPreferredExercises}>
        retry preferences
      </button>
      <button type="button" onClick={() => saveSettings({ ...settings, defaultRestS: 120 })}>
        save
      </button>
      <button
        type="button"
        onClick={() => {
          void savePreferredExercises([]).catch(() => {})
        }}
      >
        clear preferences
      </button>
    </div>
  )
}

function LoginProbe() {
  const { login } = useAuth()
  return (
    <button type="button" onClick={() => login('new-token')}>
      log in
    </button>
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  vi.mocked(api.getSettings).mockResolvedValue({
    units: 'kg',
    defaultRestS: 90,
    weeklyGoal: 3,
  })
  vi.mocked(api.getPreferredExercises).mockResolvedValue([])
  vi.mocked(api.savePreferredExercises).mockImplementation(async (exercises) => exercises)
})

describe('settings context', () => {
  it('provides defaults without a provider', () => {
    render(<Probe />)
    expect(screen.getByTestId('rest')).toHaveTextContent('90')
  })

  it('does not load preferences or the guest catalog while logged out', async () => {
    vi.mocked(api.getSettings).mockResolvedValue({
      units: 'kg',
      defaultRestS: 90,
      weeklyGoal: 3,
    })
    render(
      <AuthProvider>
        <SettingsProvider>
          <Probe />
        </SettingsProvider>
      </AuthProvider>,
    )
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledTimes(1))
    expect(api.getPreferredExercises).not.toHaveBeenCalled()
    expect(screen.getByTestId('preferences')).toBeEmptyDOMElement()
    expect(screen.getByTestId('preference-status')).toHaveTextContent('idle')
  })

  it('loads persisted settings and saves through the api', async () => {
    vi.mocked(api.getSettings).mockResolvedValue({
      units: 'lbs',
      defaultRestS: 150,
      weeklyGoal: 5,
    })
    vi.mocked(api.saveSettings).mockResolvedValue(undefined)
    vi.mocked(api.getPreferredExercises).mockResolvedValue([PREFERRED])
    storeToken('token')
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SettingsProvider>
          <Probe />
        </SettingsProvider>
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('rest')).toHaveTextContent('150'))
    await waitFor(() => expect(screen.getByTestId('preferences')).toHaveTextContent('Bench press'))

    await user.click(screen.getByRole('button', { name: 'save' }))
    expect(api.saveSettings).toHaveBeenCalledWith({
      units: 'lbs',
      defaultRestS: 120,
      weeklyGoal: 5,
    })
    expect(screen.getByTestId('rest')).toHaveTextContent('120')

    await user.click(screen.getByRole('button', { name: 'clear preferences' }))
    await waitFor(() => expect(api.savePreferredExercises).toHaveBeenCalledWith([]))
    expect(screen.getByTestId('preferences')).toBeEmptyDOMElement()
  })

  it('does not let a late initial load overwrite a newer save', async () => {
    const pending = deferred<Exercise[]>()
    vi.mocked(api.getPreferredExercises).mockReturnValue(pending.promise)
    storeToken('token')
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SettingsProvider>
          <Probe />
        </SettingsProvider>
      </AuthProvider>,
    )
    expect(screen.getByTestId('preference-status')).toHaveTextContent('loading')

    await user.click(screen.getByRole('button', { name: 'clear preferences' }))
    await waitFor(() => expect(screen.getByTestId('preference-status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('preferences')).toBeEmptyDOMElement()

    await act(async () => {
      pending.resolve([PREFERRED])
      await pending.promise
    })
    expect(screen.getByTestId('preferences')).toBeEmptyDOMElement()
    expect(screen.getByTestId('preference-status')).toHaveTextContent('ready')
  })

  it('installs an actionable error when a save rejects during a pending load', async () => {
    const pending = deferred<Exercise[]>()
    vi.mocked(api.getPreferredExercises)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce([PREFERRED])
    vi.mocked(api.savePreferredExercises).mockRejectedValueOnce(new Error('save failed'))
    storeToken('token')
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SettingsProvider>
          <Probe />
        </SettingsProvider>
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'clear preferences' }))
    await waitFor(() => expect(screen.getByTestId('preference-status')).toHaveTextContent('error'))
    expect(screen.getByTestId('preference-error')).toHaveTextContent('save failed')

    await act(async () => {
      pending.resolve([{ ...PREFERRED, name: 'Stale result' }])
      await pending.promise
    })
    expect(screen.getByTestId('preference-status')).toHaveTextContent('error')
    expect(screen.getByTestId('preferences')).toBeEmptyDOMElement()

    await user.click(screen.getByRole('button', { name: 'retry preferences' }))
    await waitFor(() => expect(screen.getByTestId('preference-status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('preferences')).toHaveTextContent('Bench press')
  })

  it('exposes load errors and retries without treating them as an empty list', async () => {
    vi.mocked(api.getPreferredExercises)
      .mockRejectedValueOnce(new Error('load failed'))
      .mockResolvedValueOnce([PREFERRED])
    storeToken('token')
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SettingsProvider>
          <Probe />
        </SettingsProvider>
      </AuthProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('preference-status')).toHaveTextContent('error'))
    expect(screen.getByTestId('preferences')).toBeEmptyDOMElement()

    await user.click(screen.getByRole('button', { name: 'retry preferences' }))
    await waitFor(() => expect(screen.getByTestId('preference-status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('preferences')).toHaveTextContent('Bench press')
    expect(api.getPreferredExercises).toHaveBeenCalledTimes(2)
  })

  it('reloads persisted settings after login instead of keeping guest defaults', async () => {
    vi.mocked(api.getSettings)
      .mockResolvedValueOnce({ units: 'kg', defaultRestS: 90, weeklyGoal: 3 })
      .mockResolvedValueOnce({ units: 'lbs', defaultRestS: 150, weeklyGoal: 5 })
    vi.mocked(api.getPreferredExercises)
      .mockResolvedValueOnce([PREFERRED])
      .mockResolvedValueOnce([{ ...PREFERRED, id: 'ex2', name: 'Back squat' }])
    setGuestMode(true)
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SettingsProvider>
          <Probe />
          <LoginProbe />
        </SettingsProvider>
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('rest')).toHaveTextContent('90'))
    await waitFor(() => expect(screen.getByTestId('preferences')).toHaveTextContent('Bench press'))
    await user.click(screen.getByRole('button', { name: 'log in' }))

    await waitFor(() => expect(screen.getByTestId('rest')).toHaveTextContent('150'))
    await waitFor(() => expect(screen.getByTestId('preferences')).toHaveTextContent('Back squat'))
    expect(api.getSettings).toHaveBeenCalledTimes(2)
    expect(api.getPreferredExercises).toHaveBeenCalledTimes(2)
  })
})
