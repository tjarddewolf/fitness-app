import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountScreen } from './AccountScreen'
import * as api from '@/lib/api'
import { storeToken } from '@/lib/auth'
import { LEGACY_CSV_EXPORT_HEADER } from '@/lib/csv'
import { AuthProvider } from '@/lib/auth-provider'
import { SettingsProvider } from '@/lib/settings'
import type { Exercise, GuestDataSnapshot, InviteLink } from '@/lib/types'
import { MAX_PREFERRED_EXERCISES } from '@/lib/exercises'
import { daysAgoISO } from '@/lib/progress'
import { toISODate } from '@/lib/workout-utils'

vi.mock('@/lib/api', () => ({
  listExercises: vi.fn(),
  getLastSet: vi.fn(),
  saveWorkout: vi.fn(),
  listWorkouts: vi.fn(),
  getDailyMetric: vi.fn(),
  saveDailyMetric: vi.fn(),
  listDailyMetrics: vi.fn(),
  getAccount: vi.fn(),
  changePassword: vi.fn(),
  listInvites: vi.fn(),
  createInvite: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  getPreferredExercises: vi.fn(),
  savePreferredExercises: vi.fn(),
  exportCsv: vi.fn(),
  exportJsonBackup: vi.fn(),
  parseJsonBackup: vi.fn(),
  restoreJsonBackup: vi.fn(),
  importCsv: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
}))

const mockedApi = vi.mocked(api)

/** AccountScreen uses useNavigate, so tests must render inside a router. */
function renderScreen(ui: ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

function renderPreferences() {
  storeToken('token')
  return renderScreen(
    <AuthProvider>
      <SettingsProvider>
        <AccountScreen />
      </SettingsProvider>
    </AuthProvider>,
  )
}

function renderGuest() {
  localStorage.setItem('fitboii_guest', '1')
  return renderScreen(
    <AuthProvider>
      <SettingsProvider>
        <AccountScreen />
      </SettingsProvider>
    </AuthProvider>,
  )
}

function now(): Date {
  return new Date()
}

const ACCOUNT = {
  id: 'u1',
  email: 'tjard@example.com',
  display_name: 'Tjard',
  is_admin: true,
}

function exercise(id: string, name: string): Exercise {
  return {
    id,
    name,
    description: '',
    muscle_group: null,
    equipment: null,
    type: 'Strength',
    level: null,
  }
}

const DEFAULT_PREFERENCES = [
  exercise('ex1', 'Romanian deadlift'),
  exercise('ex2', 'Back squat'),
  exercise('ex3', 'Pull-up'),
  exercise('ex4', 'Bench press'),
  exercise('ex5', 'Bulgarian split squat'),
]
const EXTRA_EXERCISE = exercise('ex6', 'Overhead press')
const CATALOG = [...DEFAULT_PREFERENCES, EXTRA_EXERCISE]
const BACKUP_SNAPSHOT: GuestDataSnapshot = {
  workouts: [
    {
      id: 'w1',
      name: 'Push day',
      date: '2026-02-14',
      dailyMetricId: '2026-02-14',
      exercises: [],
    },
  ],
  dailyMetrics: [
    {
      date: '2026-02-14',
      bodyweight_kg: 82.5,
      sleep_h: null,
      calories: null,
      protein_g: null,
      recovery: null,
      notes: '',
    },
  ],
  settings: { units: 'kg', defaultRestS: 90, weeklyGoal: 3 },
  preferredExerciseNames: ['Bench press'],
}
const RESTORE_RESULT = {
  workoutsAdded: 1,
  workoutsSkipped: 0,
  dailyAdded: 1,
  dailySkipped: 0,
  settingsChanged: true,
  preferencesChanged: true,
}

function transferFile(name: string, content: string, type: string): File {
  const file = new File([content], name, { type })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) })
  return file
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const INVITES: InviteLink[] = [
  {
    id: 'i1',
    token: 'active-token-123',
    created_at: new Date(now().getTime() - 86400000).toISOString(),
    expires_at: new Date(now().getTime() + 86400000).toISOString(),
    used_at: null,
  },
  {
    id: 'i2',
    token: 'used-token-456',
    created_at: new Date(now().getTime() - 10 * 86400000).toISOString(),
    expires_at: new Date(now().getTime() - 8 * 86400000).toISOString(),
    used_at: new Date(now().getTime() - 9 * 86400000).toISOString(),
  },
]

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  mockedApi.listExercises.mockResolvedValue(CATALOG)
  mockedApi.getPreferredExercises.mockResolvedValue([])
  mockedApi.savePreferredExercises.mockImplementation(async (exercises) => exercises)
  mockedApi.getAccount.mockResolvedValue(ACCOUNT)
  mockedApi.listInvites.mockResolvedValue(INVITES)
  mockedApi.changePassword.mockResolvedValue(undefined)
  mockedApi.createInvite.mockResolvedValue({
    id: 'i3',
    token: 'newtoken789',
    created_at: now().toISOString(),
    expires_at: new Date(now().getTime() + 72 * 3600000).toISOString(),
    used_at: null,
  })
  mockedApi.getSettings.mockResolvedValue({ units: 'kg', defaultRestS: 90, weeklyGoal: 3 })
  mockedApi.saveSettings.mockResolvedValue(undefined)
  mockedApi.exportCsv.mockResolvedValue(undefined)
  mockedApi.exportJsonBackup.mockResolvedValue(undefined)
  mockedApi.parseJsonBackup.mockReturnValue(BACKUP_SNAPSHOT)
  mockedApi.restoreJsonBackup.mockResolvedValue(RESTORE_RESULT)
  mockedApi.importCsv.mockResolvedValue(RESTORE_RESULT)
})

describe('AccountScreen (logged in)', () => {
  it('renders account info with the Admin role badge and invite statuses', async () => {
    renderScreen(<AccountScreen />)
    expect(await screen.findByText('tjard@example.com')).toBeInTheDocument()
    expect(screen.getByText('Tjard')).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(screen.getByText('active-token-123')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('Used')).toBeInTheDocument()
  })

  it('validates the new password length before calling the api', async () => {
    const user = userEvent.setup()
    renderScreen(<AccountScreen />)
    await screen.findByText('tjard@example.com')

    await user.click(screen.getByRole('button', { name: 'Change password' }))
    await user.type(screen.getByLabelText('Current password'), 'oldpassword123')
    await user.type(screen.getByLabelText('New password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Update password' }))

    expect(
      screen.getByText('New password must be at least 10 characters.'),
    ).toBeInTheDocument()
    expect(mockedApi.changePassword).not.toHaveBeenCalled()
  })

  it('changes the password via the api and confirms', async () => {
    const user = userEvent.setup()
    renderScreen(<AccountScreen />)
    await screen.findByText('tjard@example.com')

    await user.click(screen.getByRole('button', { name: 'Change password' }))
    await user.type(screen.getByLabelText('Current password'), 'oldpassword123')
    await user.type(screen.getByLabelText('New password'), 'newpassword456')
    await user.click(screen.getByRole('button', { name: 'Update password' }))

    expect(await screen.findByText('Password updated.')).toBeInTheDocument()
    expect(mockedApi.changePassword).toHaveBeenCalledWith('oldpassword123', 'newpassword456')
  })

  it('creates an invite and shows the shareable link with copy', async () => {
    const user = userEvent.setup()
    // userEvent.setup() installs its own clipboard stub, so override it after.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    renderScreen(<AccountScreen />)
    await screen.findByText('tjard@example.com')

    await user.click(screen.getByRole('button', { name: 'Create invite' }))
    const linkInput = await screen.findByLabelText('New invite link')
    expect((linkInput as HTMLInputElement).value).toContain('/register/newtoken789')
    expect(screen.getByText('newtoken789')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/register/newtoken789'))
    expect(await screen.findByText('Copied')).toBeInTheDocument()
  })

  it('loads settings into the form and saves them via the api', async () => {
    mockedApi.getSettings.mockResolvedValue({ units: 'kg', defaultRestS: 100, weeklyGoal: 4 })
    const user = userEvent.setup()
    renderScreen(
      <SettingsProvider>
        <AccountScreen />
      </SettingsProvider>,
    )

    expect(await screen.findByLabelText('Default rest (s)')).toHaveValue('100')
    expect(screen.getByLabelText('Weekly session goal')).toHaveValue('4')

    const rest = screen.getByLabelText('Default rest (s)')
    await user.clear(rest)
    await user.type(rest, '120')
    const goal = screen.getByLabelText('Weekly session goal')
    await user.clear(goal)
    await user.type(goal, '5')
    await user.click(screen.getByRole('button', { name: 'lbs' }))
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('✓ Saved')).toBeInTheDocument()
    expect(mockedApi.saveSettings).toHaveBeenCalledWith({
      units: 'lbs',
      defaultRestS: 120,
      weeklyGoal: 5,
    })
  })

  it('loads settings for a non-admin without requesting admin invites', async () => {
    mockedApi.getAccount.mockResolvedValue({ ...ACCOUNT, is_admin: false })
    mockedApi.getSettings.mockResolvedValue({ units: 'lbs', defaultRestS: 120, weeklyGoal: 5 })
    mockedApi.listInvites.mockRejectedValue(new Error('Admin only'))

    renderScreen(<AccountScreen />)

    expect(await screen.findByLabelText('Default rest (s)')).toHaveValue('120')
    expect(screen.getByLabelText('Weekly session goal')).toHaveValue('5')
    expect(mockedApi.listInvites).not.toHaveBeenCalled()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('exports the default 3-month range via the api', async () => {
    const user = userEvent.setup()
    renderScreen(<AccountScreen />)
    await screen.findByText('tjard@example.com')

    expect(screen.getByLabelText('Export from')).toHaveValue(daysAgoISO(90, now()))
    expect(screen.getByLabelText('Export to')).toHaveValue(toISODate(now()))

    await user.click(screen.getByRole('button', { name: '⬇ Export CSV' }))
    expect(mockedApi.exportCsv).toHaveBeenCalledWith(
      'range',
      daysAgoISO(90, now()),
      toISODate(now()),
    )
  })

  it('exports everything when the Everything scope is selected', async () => {
    const user = userEvent.setup()
    renderScreen(<AccountScreen />)
    await screen.findByText('tjard@example.com')

    await user.click(screen.getByRole('button', { name: 'Everything' }))
    expect(screen.queryByLabelText('Export from')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '⬇ Export CSV' }))
    expect(mockedApi.exportCsv).toHaveBeenCalledWith('all', undefined, undefined)
  })
})

describe('AccountScreen preferred exercises', () => {
  it('does not render the editor while preferences are loading', async () => {
    const pending = deferred<Exercise[]>()
    mockedApi.getPreferredExercises.mockReturnValue(pending.promise)
    renderPreferences()
    expect(await screen.findByText('Loading preferred exercises…')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Search exercises' })).not.toBeInTheDocument()

    await act(async () => {
      pending.resolve(DEFAULT_PREFERENCES)
      await pending.promise
    })
    expect(await screen.findByRole('list', { name: 'Preferred exercises' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Search exercises' })).toBeInTheDocument()
  })

  it('blocks editing after a load error and allows retry', async () => {
    mockedApi.getPreferredExercises
      .mockRejectedValueOnce(new Error('load failed'))
      .mockResolvedValueOnce(DEFAULT_PREFERENCES)
    const user = userEvent.setup()
    renderPreferences()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('load failed')
    expect(screen.queryByRole('combobox', { name: 'Search exercises' })).not.toBeInTheDocument()

    await user.click(within(alert).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('list', { name: 'Preferred exercises' })).toBeInTheDocument()
    expect(mockedApi.getPreferredExercises).toHaveBeenCalledTimes(2)
  })

  it('shows the five defaults in order and applies the requested button colours', async () => {
    mockedApi.getPreferredExercises.mockResolvedValue(DEFAULT_PREFERENCES)
    renderPreferences()
    const list = await screen.findByRole('list', { name: 'Preferred exercises' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(5)
    DEFAULT_PREFERENCES.forEach((exercise, index) => {
      expect(items[index]).toHaveTextContent(exercise.name)
    })
    expect(
      within(items[0]).getByRole('button', { name: 'Move Romanian deadlift up' }),
    ).toBeDisabled()
    expect(
      within(items[4]).getByRole('button', { name: 'Move Bulgarian split squat down' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Log out' }).className).toContain('text-rose-300')
    expect(screen.getByRole('button', { name: 'Change password' }).className).toContain(
      'border-teal-500/60',
    )
  })

  it('adds an exercise through fuzzy search and autosaves the new order', async () => {
    mockedApi.getPreferredExercises.mockResolvedValue([DEFAULT_PREFERENCES[0]])
    const user = userEvent.setup()
    renderPreferences()
    await screen.findByRole('list', { name: 'Preferred exercises' })
    const input = screen.getByRole('combobox', { name: 'Search exercises' })
    await user.click(input)
    await user.type(input, 'ohp')
    await user.click(await screen.findByRole('option', { name: /Overhead press/ }))

    await waitFor(() =>
      expect(mockedApi.savePreferredExercises).toHaveBeenCalledWith([
        DEFAULT_PREFERENCES[0],
        EXTRA_EXERCISE,
      ]),
    )
    expect(
      await within(screen.getByRole('list', { name: 'Preferred exercises' })).findByText(
        'Overhead press',
      ),
    ).toBeInTheDocument()
  })

  it('reorders and removes exercises through the api', async () => {
    mockedApi.getPreferredExercises.mockResolvedValue(DEFAULT_PREFERENCES.slice(0, 2))
    const user = userEvent.setup()
    renderPreferences()
    await screen.findByRole('list', { name: 'Preferred exercises' })

    await user.click(screen.getByRole('button', { name: 'Move Back squat up' }))
    await waitFor(() =>
      expect(mockedApi.savePreferredExercises).toHaveBeenLastCalledWith([
        DEFAULT_PREFERENCES[1],
        DEFAULT_PREFERENCES[0],
      ]),
    )
    await waitFor(() => {
      const items = within(
        screen.getByRole('list', { name: 'Preferred exercises' }),
      ).getAllByRole('listitem')
      expect(items[0]).toHaveTextContent('Back squat')
    })

    await user.click(
      screen.getByRole('button', { name: 'Remove Romanian deadlift from preferred exercises' }),
    )
    await waitFor(() =>
      expect(mockedApi.savePreferredExercises).toHaveBeenLastCalledWith([
        DEFAULT_PREFERENCES[1],
      ]),
    )
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Preferred exercises' })).getAllByRole('listitem'),
      ).toHaveLength(1),
    )
  })

  it('allows remove-then-add at the 15-exercise limit', async () => {
    const limitPreferences = Array.from({ length: MAX_PREFERRED_EXERCISES }, (_, index) =>
      exercise(`limit-${index}`, `Limit ${index}`),
    )
    const extra = exercise('extra', 'Extra exercise')
    mockedApi.getPreferredExercises.mockResolvedValue(limitPreferences)
    mockedApi.listExercises.mockResolvedValue([...limitPreferences, extra])
    const user = userEvent.setup()
    renderPreferences()

    const list = await screen.findByRole('list', { name: 'Preferred exercises' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(MAX_PREFERRED_EXERCISES)
    expect(screen.getByTestId('preference-count')).toHaveTextContent('15/15')
    expect(screen.getByText(/Maximum of 15 reached/)).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Search exercises' })).not.toBeInTheDocument()

    const remove = screen.getByRole('button', { name: 'Remove Limit 0 from preferred exercises' })
    expect(remove).toBeEnabled()
    await user.click(remove)
    await waitFor(() =>
      expect(mockedApi.savePreferredExercises).toHaveBeenLastCalledWith(
        limitPreferences.slice(1),
      ),
    )
    await waitFor(() => expect(screen.getByTestId('preference-count')).toHaveTextContent('14/15'))

    const input = screen.getByRole('combobox', { name: 'Search exercises' })
    await user.click(input)
    await user.type(input, 'Extra exercise')
    await user.click(await screen.findByRole('option', { name: /Extra exercise/ }))
    await waitFor(() =>
      expect(mockedApi.savePreferredExercises).toHaveBeenLastCalledWith([
        ...limitPreferences.slice(1),
        extra,
      ]),
    )
    await waitFor(() => expect(screen.getByTestId('preference-count')).toHaveTextContent('15/15'))
    expect(screen.queryByRole('combobox', { name: 'Search exercises' })).not.toBeInTheDocument()
  })

  it('preserves an intentionally empty preference list', async () => {
    mockedApi.getPreferredExercises.mockResolvedValue([])
    renderPreferences()
    expect(
      await screen.findByText('No preferred exercises yet. Add one above.'),
    ).toBeInTheDocument()
    expect(mockedApi.savePreferredExercises).not.toHaveBeenCalled()
  })

  it('keeps the last saved list and shows an error when saving fails', async () => {
    mockedApi.getPreferredExercises.mockResolvedValue([DEFAULT_PREFERENCES[0]])
    mockedApi.savePreferredExercises.mockRejectedValueOnce(new Error('Save failed'))
    const user = userEvent.setup()
    renderPreferences()
    await screen.findByRole('list', { name: 'Preferred exercises' })
    await user.click(
      screen.getByRole('button', { name: 'Remove Romanian deadlift from preferred exercises' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed')
    expect(
      within(screen.getByRole('list', { name: 'Preferred exercises' })).getByText(
        'Romanian deadlift',
      ),
    ).toBeInTheDocument()
  })
})

describe('AccountScreen (guest mode)', () => {
  it('shows the guest panel instead of account details and invites', async () => {
    localStorage.setItem('fitboii_guest', '1')
    mockedApi.getAccount.mockResolvedValue({
      id: 'guest',
      email: '',
      display_name: 'Guest',
      is_admin: false,
    })
    renderScreen(
      <AuthProvider>
        <AccountScreen />
      </AuthProvider>,
    )
    expect(await screen.findByText('Guest mode')).toBeInTheDocument()
    expect(
      screen.getByText('Your data is stored in this browser only and is not synced to an account.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Log in or create account' })).toBeInTheDocument()
    expect(screen.queryByText('tjard@example.com')).not.toBeInTheDocument()
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create invite' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change password' })).not.toBeInTheDocument()
    // Settings and export still work for guests.
    expect(await screen.findByLabelText('Default rest (s)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '⬇ Export CSV' })).toBeInTheDocument()
  })
})

describe('AccountScreen local backup and restore', () => {
  it('downloads a JSON backup', async () => {
    const user = userEvent.setup()
    renderGuest()
    await screen.findByLabelText('Default rest (s)')

    await user.click(screen.getByRole('button', { name: '⬇ Download JSON backup' }))
    await waitFor(() => expect(mockedApi.exportJsonBackup).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('JSON backup downloaded.')).toBeInTheDocument()
  })

  it('shows validation errors without opening a restore dialog', async () => {
    mockedApi.parseJsonBackup.mockImplementation(() => {
      throw new Error('Invalid backup')
    })
    const user = userEvent.setup()
    renderGuest()
    await screen.findByLabelText('Default rest (s)')

    await user.upload(
      screen.getByLabelText('JSON backup file'),
      transferFile('invalid.json', 'not json', 'application/json'),
    )
    expect(await screen.findByText('Invalid backup')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockedApi.restoreJsonBackup).not.toHaveBeenCalled()
  })

  it('allows replacement to be cancelled without writing', async () => {
    const user = userEvent.setup()
    renderGuest()
    await screen.findByLabelText('Default rest (s)')

    await user.click(screen.getByRole('button', { name: 'Replace from JSON' }))
    await user.upload(
      screen.getByLabelText('JSON backup file'),
      transferFile('backup.json', '{"backup":true}', 'application/json'),
    )
    expect(await screen.findByRole('dialog')).toHaveTextContent('Replace all local data?')
    expect(mockedApi.restoreJsonBackup).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(mockedApi.restoreJsonBackup).not.toHaveBeenCalled()
  })

  it('restores only after confirmation and refreshes providers', async () => {
    const user = userEvent.setup()
    renderGuest()
    await screen.findByLabelText('Default rest (s)')
    mockedApi.getSettings.mockClear()
    mockedApi.getPreferredExercises.mockClear()

    await user.click(screen.getByRole('button', { name: 'Replace from JSON' }))
    await user.upload(
      screen.getByLabelText('JSON backup file'),
      transferFile('backup.json', '{"backup":true}', 'application/json'),
    )
    await user.click(await screen.findByRole('button', { name: 'Replace everything' }))

    await waitFor(() =>
      expect(mockedApi.restoreJsonBackup).toHaveBeenCalledWith('{"backup":true}', 'replace'),
    )
    expect(
      await screen.findByText(
        'Restore complete: 1 workout and 1 check-in added. Settings and preferences restored.',
      ),
    ).toBeInTheDocument()
    await waitFor(() => expect(mockedApi.getSettings).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mockedApi.getPreferredExercises).toHaveBeenCalledTimes(1))
  })

  it('shows restore failures inside the confirmation dialog', async () => {
    mockedApi.restoreJsonBackup.mockRejectedValue(new Error('Restore failed'))
    const user = userEvent.setup()
    renderGuest()
    await screen.findByLabelText('Default rest (s)')

    await user.click(screen.getByRole('button', { name: 'Replace from JSON' }))
    await user.upload(
      screen.getByLabelText('JSON backup file'),
      transferFile('backup.json', '{"backup":true}', 'application/json'),
    )
    await user.click(await screen.findByRole('button', { name: 'Replace everything' }))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Restore failed')).toBeInTheDocument()
  })

  it('requires explicit confirmation before importing a legacy workout CSV', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const user = userEvent.setup()
    renderGuest()
    await screen.findByLabelText('Default rest (s)')
    const text = `${LEGACY_CSV_EXPORT_HEADER}\nworkout,legacy-row`

    await user.upload(
      screen.getByLabelText('CSV import file'),
      transferFile('legacy.csv', text, 'text/csv'),
    )
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(mockedApi.importCsv).not.toHaveBeenCalled()
    expect(await screen.findByText('Import cancelled; no data changed.')).toBeInTheDocument()

    confirm.mockReturnValue(true)
    await user.upload(
      screen.getByLabelText('CSV import file'),
      transferFile('legacy.csv', text, 'text/csv'),
    )
    await waitFor(() =>
      expect(mockedApi.importCsv).toHaveBeenCalledWith(text, { allowLegacy: true }),
    )
    confirm.mockRestore()
  })

  it('reports CSV duplicates and keeps existing data', async () => {
    mockedApi.importCsv.mockResolvedValue({
      workoutsAdded: 0,
      workoutsSkipped: 2,
      dailyAdded: 0,
      dailySkipped: 1,
      settingsChanged: false,
      preferencesChanged: false,
    })
    const user = userEvent.setup()
    renderGuest()
    await screen.findByLabelText('Default rest (s)')

    await user.upload(
      screen.getByLabelText('CSV import file'),
      transferFile('export.csv', 'csv content', 'text/csv'),
    )
    await waitFor(() => expect(mockedApi.importCsv).toHaveBeenCalledWith('csv content'))
    expect(
      await screen.findByText(/3 duplicates skipped; existing data was kept/),
    ).toBeInTheDocument()
  })
})
