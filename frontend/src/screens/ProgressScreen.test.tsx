import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProgressScreen } from './ProgressScreen'
import * as api from '@/lib/api'
import type { DailyMetric, HistoryExercise, HistoryWorkout, WorkoutSet } from '@/lib/types'
import { daysAgoISO } from '@/lib/progress'

vi.mock('@/lib/api', () => ({
  listExercises: vi.fn(),
  getLastSet: vi.fn(),
  saveWorkout: vi.fn(),
  listWorkouts: vi.fn(),
  getDailyMetric: vi.fn(),
  saveDailyMetric: vi.fn(),
  listDailyMetrics: vi.fn(),
}))

// Lightweight recharts stand-ins that expose the chart data for assertions
// (jsdom cannot measure ResponsiveContainer, and SVG output is not assertable).
vi.mock('recharts', async () => {
  const { createElement: h } = await import('react')
  return {
    ResponsiveContainer: ({ children }: { children?: ReactNode }) =>
      h('div', { 'data-testid': 'chart-container' }, children),
    BarChart: ({ data, children }: { data: unknown[]; children?: ReactNode }) =>
      h('div', { 'data-testid': 'bar-chart', 'data-series': JSON.stringify(data) }, children),
    Bar: (props: { dataKey: string; name?: string; fill?: string }) =>
      h('div', {
        'data-testid': `bar-${props.dataKey}`,
        'data-name': props.name,
        'data-fill': props.fill,
      }),
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
  }
})

const mockedApi = vi.mocked(api)

function renderProgress() {
  return render(
    <MemoryRouter>
      <ProgressScreen />
    </MemoryRouter>,
  )
}

function now(): Date {
  return new Date()
}

function set(id: string, reps: number, kg: number): WorkoutSet {
  return { id, reps, weight_kg: kg, rir: null, rest_s: 90 }
}

function he(id: string, exId: string, name: string, sets: WorkoutSet[]): HistoryExercise {
  return {
    id,
    exercise: {
      id: exId,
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

const WORKOUTS: HistoryWorkout[] = [
  w('w1', 2, [
    he('h1', 'bench', 'Bench press', [set('s1', 8, 80), set('s2', 6, 82.5)]),
    he('h2', 'pullup', 'Pull-ups', [set('s3', 8, 0), set('s4', 6, 0)]),
  ]),
  w('w2', 5, [
    he('h3', 'squat', 'Back squat', [set('s5', 5, 100), set('s6', 5, 100)]),
    he('h4', 'bench', 'Bench press', [set('s7', 5, 100)]),
  ]),
  w('w3', 10, [he('h5', 'pullup', 'Pull-ups', [set('s8', 10, 0)])]),
  w('w4', 20, [
    he('h6', 'bench', 'Bench press', [set('s9', 8, 60)]),
    he('h7', 'dead', 'Deadlift', [set('s10', 5, 140)]),
  ]),
]

const METRICS: DailyMetric[] = [metric(10, 82.5), metric(3, 81.8), metric(1, null)]

/** The exercise chart is the one whose series has topKg; the other is bodyweight. */
function exerciseChart(): HTMLElement {
  const charts = screen.getAllByTestId('bar-chart')
  const chart = charts.find((c) => (c.getAttribute('data-series') ?? '').includes('topKg'))
  if (!chart) throw new Error('exercise chart not found')
  return chart
}

function chartSeries(chart: HTMLElement): Array<Record<string, unknown>> {
  return JSON.parse(chart.getAttribute('data-series') ?? '[]')
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.listWorkouts.mockResolvedValue(WORKOUTS)
  mockedApi.listDailyMetrics.mockResolvedValue(METRICS)
})

describe('ProgressScreen', () => {
  it('renders Sessions (7 days), Bodyweight, then Weekly volume with a Daily plus link', async () => {
    renderProgress()
    // weekly volume: w1 (8×80 + 6×82.5 = 1135) + w2 (2×5×100 + 5×100 = 1500) = 2635
    expect(await screen.findByText('2635 kg')).toBeInTheDocument()
    const stats = screen.getByTestId('progress-stats')
    expect(within(stats).getAllByTestId(/^stat-/).map((card) => card.getAttribute('data-testid'))).toEqual([
      'stat-sessions',
      'stat-bodyweight',
      'stat-volume',
    ])
    expect(screen.getByTestId('stat-sessions')).toHaveTextContent('2')
    expect(screen.getByTestId('stat-sessions')).toHaveTextContent('last 7 days · goal 3')
    expect(screen.getByText('81.8 kg')).toBeInTheDocument()
    expect(screen.getByText(`as of ${daysAgoISO(3, now())}`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add bodyweight check-in' })).toHaveAttribute(
      'href',
      '/daily',
    )
  })

  it('ranks exercise pills by sessions with improvement % (default: most-done selected)', async () => {
    renderProgress()
    const bench = await screen.findByRole('button', { name: /Bench press/ })
    expect(bench).toHaveTextContent('+33%')
    expect(bench).toHaveAttribute('aria-pressed', 'true')

    const pullup = screen.getByRole('button', { name: /Pull-ups/ })
    expect(pullup).toHaveTextContent('-20%')
    expect(pullup).toHaveAttribute('aria-pressed', 'false')

    expect(screen.getByRole('button', { name: /Back squat/ })).toHaveTextContent('—')
    expect(screen.getByRole('button', { name: /Deadlift/ })).toHaveTextContent('—')

    // Default chart = most-done exercise (Bench), series oldest→newest
    const series = chartSeries(exerciseChart())
    expect(series).toHaveLength(3)
    expect(series[0]).toMatchObject({ date: daysAgoISO(20, now()), topKg: 60, totalReps: 8 })
    expect(series[2]).toMatchObject({ date: daysAgoISO(2, now()), topKg: 82.5, totalReps: 14 })
  })

  it('switches the chart when a pill is clicked', async () => {
    const user = userEvent.setup()
    renderProgress()
    const pullup = await screen.findByRole('button', { name: /Pull-ups/ })
    await user.click(pullup)

    expect(pullup).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Bench press/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    const series = chartSeries(exerciseChart())
    expect(series).toHaveLength(2)
    expect(series.every((s) => s.topKg === 0)).toBe(true)
    expect(series[0]).toMatchObject({ date: daysAgoISO(10, now()), totalReps: 10 })
    expect(series[1]).toMatchObject({ date: daysAgoISO(2, now()), totalReps: 14 })
  })

  it('uses the design chart colors: teal weight, violet reps/bodyweight', async () => {
    renderProgress()
    await screen.findByRole('button', { name: /Bench press/ })
    expect(screen.getByTestId('bar-topKg')).toHaveAttribute('data-fill', '#2dd4bf')
    expect(screen.getByTestId('bar-totalReps')).toHaveAttribute('data-fill', '#a78bfa')
    expect(screen.getByTestId('bar-kg')).toHaveAttribute('data-fill', '#a78bfa')
  })

  it('renders the bodyweight trend from daily metrics, skipping missed days', async () => {
    renderProgress()
    await screen.findByText('81.8 kg')
    const charts = screen.getAllByTestId('bar-chart')
    const bwChart = charts.find((c) => (c.getAttribute('data-series') ?? '').includes('"kg"'))
    expect(bwChart).toBeDefined()
    expect(chartSeries(bwChart!)).toEqual([
      { date: daysAgoISO(10, now()), kg: 82.5 },
      { date: daysAgoISO(3, now()), kg: 81.8 },
    ])
  })

  it('shows an empty state when there are no workouts', async () => {
    mockedApi.listWorkouts.mockResolvedValue([])
    renderProgress()
    expect(
      await screen.findByText('No workouts yet — log one on the Log tab.'),
    ).toBeInTheDocument()
    expect(screen.getByText('0 kg')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Bench press/ })).not.toBeInTheDocument()
  })

  it('shows an empty state when there is no bodyweight data', async () => {
    mockedApi.listDailyMetrics.mockResolvedValue([])
    renderProgress()
    expect(
      await screen.findByText('No bodyweight data yet — add check-ins on the Daily tab.'),
    ).toBeInTheDocument()
    // The Bodyweight stat card shows "—" (single-session pills also show "—",
    // so scope the assertion to the card containing the label).
    expect(screen.getByText('Bodyweight').parentElement).toHaveTextContent('—')
    expect(screen.getByText('no data yet')).toBeInTheDocument()
  })
})
