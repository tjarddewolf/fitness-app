import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DailyScreen } from './DailyScreen'
import * as api from '@/lib/api'
import type { DailyMetric } from '@/lib/types'
import { toISODate } from '@/lib/workout-utils'

vi.mock('@/lib/api', () => ({
  listExercises: vi.fn(),
  getLastSet: vi.fn(),
  saveWorkout: vi.fn(),
  listWorkouts: vi.fn(),
  getDailyMetric: vi.fn(),
  saveDailyMetric: vi.fn(),
}))

const mockedApi = vi.mocked(api)
const TODAY = toISODate(new Date())

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.getDailyMetric.mockResolvedValue(null)
  mockedApi.saveDailyMetric.mockResolvedValue(undefined)
})

describe('DailyScreen', () => {
  it('renders the date, all inputs, the recovery scale, and the save button', async () => {
    render(<DailyScreen />)
    expect(await screen.findByRole('heading', { name: 'Daily check-in' })).toBeInTheDocument()
    expect(screen.getByText(TODAY)).toBeInTheDocument()
    expect(mockedApi.getDailyMetric).toHaveBeenCalledWith(TODAY)

    expect(await screen.findByLabelText('Bodyweight (kg)')).toHaveValue('')
    expect(screen.getByLabelText('Sleep (h)')).toHaveValue('')
    expect(screen.getByLabelText('Calories')).toHaveValue('')
    expect(screen.getByLabelText('Protein (g)')).toHaveValue('')
    expect(screen.getByLabelText('Notes')).toHaveValue('')
    expect(screen.getAllByRole('button', { name: /^Recovery: / })).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Save check-in' })).toBeInTheDocument()
  })

  it('prefills an existing check-in for today (one entry per day)', async () => {
    const existing: DailyMetric = {
      date: TODAY,
      bodyweight_kg: 82.5,
      sleep_h: 7.5,
      calories: 2200,
      protein_g: 180,
      recovery: 2,
      notes: 'felt good',
    }
    mockedApi.getDailyMetric.mockResolvedValue(existing)
    render(<DailyScreen />)

    expect(await screen.findByLabelText('Bodyweight (kg)')).toHaveValue('82.5')
    expect(screen.getByLabelText('Sleep (h)')).toHaveValue('7.5')
    expect(screen.getByLabelText('Calories')).toHaveValue('2200')
    expect(screen.getByLabelText('Protein (g)')).toHaveValue('180')
    expect(screen.getByLabelText('Notes')).toHaveValue('felt good')
    expect(screen.getByRole('button', { name: 'Recovery: Good' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Recovery: Great' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('selects recovery emojis exclusively, teal when selected', async () => {
    const user = userEvent.setup()
    render(<DailyScreen />)
    await screen.findByLabelText('Bodyweight (kg)')

    const bad = screen.getByRole('button', { name: 'Recovery: Bad' })
    await user.click(bad)
    expect(bad).toHaveAttribute('aria-pressed', 'true')
    expect(bad.className).toContain('border-teal-500')
    expect(screen.getByRole('button', { name: 'Recovery: Great' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    await user.click(screen.getByRole('button', { name: 'Recovery: Great' }))
    expect(screen.getByRole('button', { name: 'Recovery: Great' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(bad).toHaveAttribute('aria-pressed', 'false')
  })

  it('saves the check-in via the api and shows saved feedback', async () => {
    const user = userEvent.setup()
    render(<DailyScreen />)
    await screen.findByLabelText('Bodyweight (kg)')

    await user.type(screen.getByLabelText('Bodyweight (kg)'), '82.5')
    await user.type(screen.getByLabelText('Sleep (h)'), '7.5')
    await user.type(screen.getByLabelText('Calories'), '2200')
    await user.type(screen.getByLabelText('Protein (g)'), '180')
    await user.click(screen.getByRole('button', { name: 'Recovery: Good' }))
    await user.type(screen.getByLabelText('Notes'), 'leg day tomorrow')
    await user.click(screen.getByRole('button', { name: 'Save check-in' }))

    expect(await screen.findByText('✓ Saved')).toBeInTheDocument()
    expect(mockedApi.saveDailyMetric).toHaveBeenCalledWith({
      date: TODAY,
      bodyweight_kg: 82.5,
      sleep_h: 7.5,
      calories: 2200,
      protein_g: 180,
      recovery: 2,
      notes: 'leg day tomorrow',
    })
  })

  it('clears the saved indicator when the form is edited again', async () => {
    const user = userEvent.setup()
    render(<DailyScreen />)
    await screen.findByLabelText('Bodyweight (kg)')

    await user.click(screen.getByRole('button', { name: 'Save check-in' }))
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Calories'), '2000')
    expect(screen.queryByText('✓ Saved')).not.toBeInTheDocument()
  })

  it('commits null when a field is cleared', async () => {
    const user = userEvent.setup()
    const existing: DailyMetric = {
      date: TODAY,
      bodyweight_kg: 82.5,
      sleep_h: null,
      calories: null,
      protein_g: null,
      recovery: null,
      notes: '',
    }
    mockedApi.getDailyMetric.mockResolvedValue(existing)
    render(<DailyScreen />)

    const bw = await screen.findByLabelText('Bodyweight (kg)')
    expect(bw).toHaveValue('82.5')
    await user.clear(bw)
    await user.click(screen.getByRole('button', { name: 'Save check-in' }))
    expect(mockedApi.saveDailyMetric).toHaveBeenCalledWith(
      expect.objectContaining({ bodyweight_kg: null }),
    )
  })
})
