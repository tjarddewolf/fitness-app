import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HistoryScreen } from './HistoryScreen'
import * as api from '@/lib/api'
import { downloadCsv } from '@/lib/csv'
import type { Exercise, HistoryExercise, HistoryWorkout, WorkoutSet } from '@/lib/types'
import { toISODate } from '@/lib/workout-utils'

vi.mock('@/lib/api', () => ({
  listExercises: vi.fn(),
  getLastSet: vi.fn(),
  saveWorkout: vi.fn(),
  listWorkouts: vi.fn(),
}))

vi.mock('@/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/csv')>()
  return { ...actual, downloadCsv: vi.fn() }
})

function daysAgoISO(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return toISODate(d)
}

function ex(id: string, name: string): Exercise {
  return {
    id,
    name,
    description: '',
    muscle_group: 'Chest',
    equipment: 'Barbell',
    type: 'Strength',
    level: 'Intermediate',
  }
}

function set(id: string, reps: number, kg: number, rir: number | null = null): WorkoutSet {
  return { id, reps, weight_kg: kg, rir, rest_s: 90 }
}

function he(id: string, name: string, sets: WorkoutSet[]): HistoryExercise {
  return { id, exercise: ex(id, name), sets }
}

// Deliberately unordered to exercise the date-desc sort.
const WORKOUTS: HistoryWorkout[] = [
  { id: 'w3', name: 'Pull day', date: daysAgoISO(12), exercises: [he('h3', 'Pull-ups', [set('s4', 8, 0)])] },
  { id: 'w1', name: 'Push day', date: daysAgoISO(2), exercises: [he('h1', 'Bench press', [set('s1', 8, 80, 2), set('s2', 6, 82.5)])] },
  { id: 'w4', name: 'Old full body', date: daysAgoISO(40), exercises: [he('h4', 'Deadlift', [set('s5', 5, 140, 1)])] },
  { id: 'w2', name: 'Leg day', date: daysAgoISO(5), exercises: [he('h2', 'Back squat', [set('s3', 5, 100, 2)])] },
]

const mockedApi = vi.mocked(api)
const mockedDownload = vi.mocked(downloadCsv)

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.listWorkouts.mockResolvedValue(WORKOUTS)
})

describe('HistoryScreen', () => {
  it('lists workouts most-recent first and expands the most recent by default', async () => {
    render(<HistoryScreen />)
    expect(await screen.findByText('Push day')).toBeInTheDocument()

    const rows = screen.getAllByTestId(/workout-row-/)
    expect(rows).toHaveLength(4)
    expect(rows[0]).toHaveTextContent('Push day')
    expect(rows[1]).toHaveTextContent('Leg day')
    expect(rows[2]).toHaveTextContent('Pull day')
    expect(rows[3]).toHaveTextContent('Old full body')

    // Most recent (Push day) expanded: its read-only set summary is visible.
    expect(screen.getByText('8 × 80 kg · RIR 2')).toBeInTheDocument()
    expect(screen.getByText('6 × 82.5 kg')).toBeInTheDocument()
    // Others collapsed.
    expect(screen.queryByText('5 × 100 kg · RIR 2')).not.toBeInTheDocument()
  })

  it('clicking a row expands it exclusively; clicking again collapses', async () => {
    const user = userEvent.setup()
    render(<HistoryScreen />)
    await screen.findByText('Push day')

    await user.click(screen.getByTestId('workout-row-w2'))
    expect(await screen.findByText('5 × 100 kg · RIR 2')).toBeInTheDocument()
    expect(screen.queryByText('8 × 80 kg · RIR 2')).not.toBeInTheDocument()
    expect(screen.getByTestId('workout-row-w2')).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByTestId('workout-row-w2'))
    expect(screen.queryByText('5 × 100 kg · RIR 2')).not.toBeInTheDocument()
    expect(screen.getByTestId('workout-row-w2')).toHaveAttribute('aria-expanded', 'false')
  })

  it('filters by From/To date inputs', async () => {
    render(<HistoryScreen />)
    await screen.findByText('Push day')

    fireEvent.change(screen.getByLabelText('From date'), {
      target: { value: daysAgoISO(10) },
    })
    expect(screen.getByText('Push day')).toBeInTheDocument()
    expect(screen.getByText('Leg day')).toBeInTheDocument()
    expect(screen.queryByText('Pull day')).not.toBeInTheDocument()
    expect(screen.queryByText('Old full body')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('To date'), {
      target: { value: daysAgoISO(3) },
    })
    // Range is now [10 days ago, 3 days ago]: Leg day (5d) is inside,
    // Push day (2d) is after To and correctly excluded.
    expect(screen.queryByText('Push day')).not.toBeInTheDocument()
    expect(screen.getByText('Leg day')).toBeInTheDocument()
  })

  it('applies the 1w/1m/3m/All presets', async () => {
    const user = userEvent.setup()
    render(<HistoryScreen />)
    await screen.findByText('Push day')

    await user.click(screen.getByRole('button', { name: '1w' }))
    expect(screen.getByLabelText('From date')).toHaveValue(daysAgoISO(7))
    expect(screen.getByText('Push day')).toBeInTheDocument()
    expect(screen.getByText('Leg day')).toBeInTheDocument()
    expect(screen.queryByText('Pull day')).not.toBeInTheDocument()
    expect(screen.queryByText('Old full body')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '1m' }))
    expect(screen.getByText('Pull day')).toBeInTheDocument()
    expect(screen.queryByText('Old full body')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '3m' }))
    expect(screen.getByText('Old full body')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getByLabelText('From date')).toHaveValue('')
    expect(screen.getByLabelText('To date')).toHaveValue('')
    expect(screen.getAllByTestId(/workout-row-/)).toHaveLength(4)
  })

  it('exports the filtered workouts as CSV', async () => {
    const user = userEvent.setup()
    render(<HistoryScreen />)
    await screen.findByText('Push day')

    await user.click(screen.getByRole('button', { name: '1w' }))
    await user.click(screen.getByRole('button', { name: '⬇ Export' }))

    expect(mockedDownload).toHaveBeenCalledTimes(1)
    const [filename, csv] = mockedDownload.mock.calls[0]
    expect(filename).toBe('fitboii-history.csv')
    expect(csv).toContain('date,workout,exercise,set,reps,weight_kg,rir,rest')
    expect(csv).toContain('Push day')
    expect(csv).toContain('Leg day')
    expect(csv).not.toContain('Pull day')
  })

  it('shows an empty state when nothing matches the range', async () => {
    render(<HistoryScreen />)
    await screen.findByText('Push day')

    fireEvent.change(screen.getByLabelText('From date'), {
      target: { value: daysAgoISO(-1) }, // tomorrow
    })
    expect(screen.getByText('No workouts in this range.')).toBeInTheDocument()
    expect(screen.queryAllByTestId(/workout-row-/)).toHaveLength(0)
  })
})
