import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '@/lib/api'
import { SettingsProvider } from './settings'
import { useSettings } from './settings-context'

vi.mock('@/lib/api', () => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
}))

function Probe() {
  const { settings, saveSettings } = useSettings()
  return (
    <div>
      <span data-testid="rest">{settings.defaultRestS}</span>
      <button type="button" onClick={() => saveSettings({ ...settings, defaultRestS: 120 })}>
        save
      </button>
    </div>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('settings context', () => {
  it('provides defaults without a provider', () => {
    render(<Probe />)
    expect(screen.getByTestId('rest')).toHaveTextContent('90')
  })

  it('loads persisted settings and saves through the api', async () => {
    vi.mocked(api.getSettings).mockResolvedValue({
      units: 'lbs',
      defaultRestS: 150,
      weeklyGoal: 5,
    })
    vi.mocked(api.saveSettings).mockResolvedValue(undefined)
    const user = userEvent.setup()
    render(
      <SettingsProvider>
        <Probe />
      </SettingsProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('rest')).toHaveTextContent('150'))

    await user.click(screen.getByRole('button', { name: 'save' }))
    expect(api.saveSettings).toHaveBeenCalledWith({
      units: 'lbs',
      defaultRestS: 120,
      weeklyGoal: 5,
    })
    expect(screen.getByTestId('rest')).toHaveTextContent('120')
  })
})
