import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DailyScreen } from './DailyScreen'
import * as api from '@/lib/api'
import type { DailyMetric, HistoryWorkout } from '@/lib/types'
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
const WORKOUT: HistoryWorkout = {
  id: 'w1',
  name: 'Push day',
  date: TODAY,
  dailyMetricId: null,
  exercises: [
    {
      id: 'h1',
      exercise: {
        id: 'ex1',
        name: 'Bench press',
        description: '',
        muscle_group: 'Chest',
        equipment: 'Barbell',
        type: 'Strength',
        level: null,
      },
      sets: [],
    },
  ],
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

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.getDailyMetric.mockResolvedValue(null)
  mockedApi.saveDailyMetric.mockResolvedValue(undefined)
  mockedApi.listWorkouts.mockResolvedValue([])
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

  it('lists same-day workouts and marks them linked after saving', async () => {
    mockedApi.listWorkouts.mockResolvedValue([WORKOUT])
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DailyScreen />
      </MemoryRouter>,
    )

    const link = await screen.findByRole('link', { name: /Push day/ })
    expect(link).toHaveAttribute('href', '/history')
    expect(mockedApi.listWorkouts).toHaveBeenCalledWith({ from: TODAY, to: TODAY })
    expect(screen.getByText('Save check-in to link')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save check-in' }))
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument()
    expect(screen.getByText('✓ Check-in linked')).toBeInTheDocument()
    expect(screen.queryByText('Save check-in to link')).not.toBeInTheDocument()
  })

  it('keeps the link when an older workout fetch resolves after saving', async () => {
    const pending = deferred<HistoryWorkout[]>()
    mockedApi.listWorkouts
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce([WORKOUT])
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DailyScreen />
      </MemoryRouter>,
    )
    await screen.findByLabelText('Bodyweight (kg)')
    await user.click(screen.getByRole('button', { name: 'Save check-in' }))
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument()

    await act(async () => {
      pending.resolve([WORKOUT])
      await pending.promise
    })
    expect(await screen.findByText('✓ Check-in linked')).toBeInTheDocument()
    expect(screen.queryByText('Save check-in to link')).not.toBeInTheDocument()
  })

  it('ignores a stale workout rejection after a successful save', async () => {
    const pending = deferred<HistoryWorkout[]>()
    mockedApi.listWorkouts
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce([WORKOUT])
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DailyScreen />
      </MemoryRouter>,
    )
    await screen.findByLabelText('Bodyweight (kg)')
    await user.click(screen.getByRole('button', { name: 'Save check-in' }))
    expect(await screen.findByText('✓ Check-in linked')).toBeInTheDocument()

    await act(async () => {
      pending.reject(new Error('stale failure'))
      await pending.promise.catch(() => {})
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('✓ Check-in linked')).toBeInTheDocument()
  })

  it('shows current workout load errors with a working Retry', async () => {
    mockedApi.listWorkouts
      .mockRejectedValueOnce(new Error('load failed'))
      .mockResolvedValueOnce([])
    const user = userEvent.setup()
    render(<DailyScreen />)
    expect(await screen.findByRole('alert')).toHaveTextContent('load failed')

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No workouts logged on this day.')).toBeInTheDocument()
    expect(mockedApi.listWorkouts).toHaveBeenCalledTimes(2)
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
