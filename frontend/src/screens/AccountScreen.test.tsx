import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountScreen } from './AccountScreen'
import * as api from '@/lib/api'
import { downloadCsv } from '@/lib/csv'
import { SettingsProvider } from '@/lib/settings'
import type { DailyMetric, HistoryExercise, HistoryWorkout, InviteLink, WorkoutSet } from '@/lib/types'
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
}))

vi.mock('@/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/csv')>()
  return { ...actual, downloadCsv: vi.fn() }
})

const mockedApi = vi.mocked(api)
const mockedDownload = vi.mocked(downloadCsv)

function now(): Date {
  return new Date()
}

function set(id: string, reps: number, kg: number): WorkoutSet {
  return { id, reps, weight_kg: kg, rir: null, rest_s: 90 }
}

function he(id: string, name: string, sets: WorkoutSet[]): HistoryExercise {
  return {
    id,
    exercise: {
      id,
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
  return { id, name: id, date: daysAgoISO(daysAgo, now()), exercises }
}

function metric(daysAgo: number, kg: number | null): DailyMetric {
  return {
    date: daysAgoISO(daysAgo, now()),
    bodyweight_kg: kg,
    sleep_h: null,
    calories: null,
    protein_g: null,
    recovery: null,
    notes: '',
  }
}

const ACCOUNT = {
  id: 'u1',
  email: 'tjard@example.com',
  display_name: 'Tjard',
  is_admin: true,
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

const WORKOUTS: HistoryWorkout[] = [
  w('recent', 5, [he('h1', 'Bench press', [set('s1', 8, 80)])]),
  w('old', 100, [he('h2', 'Deadlift', [set('s2', 5, 140)])]),
]

const METRICS: DailyMetric[] = [metric(3, 82.5)]

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.getAccount.mockResolvedValue(ACCOUNT)
  mockedApi.listInvites.mockResolvedValue(INVITES)
  mockedApi.listWorkouts.mockResolvedValue(WORKOUTS)
  mockedApi.listDailyMetrics.mockResolvedValue(METRICS)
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
})

describe('AccountScreen', () => {
  it('renders account info with the Admin role badge and invite statuses', async () => {
    render(<AccountScreen />)
    expect(await screen.findByText('tjard@example.com')).toBeInTheDocument()
    expect(screen.getByText('Tjard')).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(screen.getByText('active-token-123')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('Used')).toBeInTheDocument()
  })

  it('validates the new password length before calling the api', async () => {
    const user = userEvent.setup()
    render(<AccountScreen />)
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
    render(<AccountScreen />)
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
    render(<AccountScreen />)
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
    render(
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

  it('exports the default 3-month range as a combined CSV', async () => {
    const user = userEvent.setup()
    render(<AccountScreen />)
    await screen.findByText('tjard@example.com')

    expect(screen.getByLabelText('Export from')).toHaveValue(daysAgoISO(90, now()))
    expect(screen.getByLabelText('Export to')).toHaveValue(toISODate(now()))

    await user.click(screen.getByRole('button', { name: '⬇ Export CSV' }))
    expect(mockedDownload).toHaveBeenCalledTimes(1)
    const [filename, csv] = mockedDownload.mock.calls[0]
    expect(filename).toBe('fitboii-export.csv')
    expect(csv).toContain('type,date,workout,exercise,set,reps,weight_kg,rir,rest')
    expect(csv).toContain('workout') // recent workout row
    expect(csv).toContain('Bench press')
    expect(csv).not.toContain('Deadlift') // 100 days old: outside the 90-day range
    expect(csv).toContain('daily') // daily check-in row
  })

  it('exports everything when the Everything scope is selected', async () => {
    const user = userEvent.setup()
    render(<AccountScreen />)
    await screen.findByText('tjard@example.com')

    await user.click(screen.getByRole('button', { name: 'Everything' }))
    expect(screen.queryByLabelText('Export from')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '⬇ Export CSV' }))
    const [, csv] = mockedDownload.mock.calls[0]
    expect(csv).toContain('Bench press')
    expect(csv).toContain('Deadlift') // old workout now included
    expect(csv).toContain('daily')
  })
})
