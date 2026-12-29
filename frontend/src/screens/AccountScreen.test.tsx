import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountScreen } from './AccountScreen'
import * as api from '@/lib/api'
import { AuthProvider } from '@/lib/auth-provider'
import { SettingsProvider } from '@/lib/settings'
import type { InviteLink } from '@/lib/types'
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
  exportCsv: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
}))

const mockedApi = vi.mocked(api)

/** AccountScreen uses useNavigate, so tests must render inside a router. */
function renderScreen(ui: ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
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
  vi.clearAllMocks()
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
