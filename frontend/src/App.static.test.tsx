import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StaticApp } from './App'

const mocks = vi.hoisted(() => ({
  listExercises: vi.fn(),
  getSettings: vi.fn(),
  getPreferredExercises: vi.fn(),
  getAccount: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  listExercises: mocks.listExercises,
  getSettings: mocks.getSettings,
  getPreferredExercises: mocks.getPreferredExercises,
  getAccount: mocks.getAccount,
  saveSettings: vi.fn(),
  savePreferredExercises: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listExercises.mockResolvedValue([])
  mocks.getSettings.mockResolvedValue({ units: 'kg', defaultRestS: 90, weeklyGoal: 3 })
  mocks.getPreferredExercises.mockResolvedValue([])
  mocks.getAccount.mockResolvedValue({
    id: 'guest',
    email: '',
    display_name: 'Guest',
    is_admin: false,
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('StaticApp', () => {
  it('redirects auth URLs to the app instead of showing login', async () => {
    window.history.pushState({}, '', '/login')
    render(<StaticApp />)

    expect(await screen.findByLabelText('Workout name')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Log in' })).not.toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('shows local-only backup controls without account or admin actions', async () => {
    window.history.pushState({}, '', '/account')
    render(<StaticApp />)

    expect(await screen.findByText('Local-only mode')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Backup & restore' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '⬇ Download JSON backup' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log in or create account' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change password' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create invite' })).not.toBeInTheDocument()
  })

  it('honors the GitHub Pages project base path', async () => {
    vi.stubEnv('BASE_URL', '/fitness-app/')
    window.history.pushState({}, '', '/fitness-app/login')
    render(<StaticApp />)

    expect(await screen.findByLabelText('Workout name')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/fitness-app/')
    expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute(
      'href',
      '/fitness-app/history',
    )
  })
})
