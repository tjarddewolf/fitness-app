import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LogScreen } from './LogScreen'
import * as api from '@/lib/api'
import { SettingsProvider } from '@/lib/settings'
import type { Exercise } from '@/lib/types'
import { defaultWorkoutName } from '@/lib/workout-utils'

vi.mock('@/lib/api', () => ({
  listExercises: vi.fn(),
  getLastSet: vi.fn(),
  saveWorkout: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
}))

const CATALOG: Exercise[] = [
  {
    id: 'ex-1',
    name: 'Back squat',
    description: '',
    muscle_group: 'Quadriceps',
    equipment: 'Barbell',
    type: 'Strength',
    level: 'Intermediate',
  },
  {
    id: 'ex-2',
    name: 'Bench press',
    description: '',
    muscle_group: 'Chest',
    equipment: 'Barbell',
    type: 'Strength',
    level: 'Intermediate',
  },
]

const mockedApi = vi.mocked(api)

function renderLog() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<LogScreen />} />
        <Route path="/progress" element={<div>Progress page</div>} />
        <Route path="/history" element={<div>History page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

async function pickExercise(user: ReturnType<typeof userEvent.setup>, name: string) {
  const search = screen.getByRole('combobox', { name: 'Search exercises' })
  await user.click(search)
  await user.click(await screen.findByRole('option', { name: new RegExp(name) }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.listExercises.mockResolvedValue(CATALOG)
  mockedApi.getLastSet.mockImplementation(async (id: string) =>
    id === 'ex-1' ? { reps: 8, weight_kg: 82.5 } : null,
  )
  mockedApi.saveWorkout.mockResolvedValue(undefined)
  mockedApi.getSettings.mockResolvedValue({ units: 'kg', defaultRestS: 90, weeklyGoal: 3 })
  mockedApi.saveSettings.mockResolvedValue(undefined)
})

describe('LogScreen', () => {
  it('renders the default workout name, timer, and empty state', async () => {
    renderLog()
    expect(screen.getByLabelText('Workout name')).toHaveValue(defaultWorkoutName(new Date()))
    expect(screen.getByText(/⏱ 0:00/)).toBeInTheDocument()
    expect(screen.getByText(/No exercises yet/)).toBeInTheDocument()
    expect(screen.getByText('0/0 done · 0 sets · 0 kg')).toBeInTheDocument()
    // catalog loads into the picker
    expect(mockedApi.listExercises).toHaveBeenCalled()
  })

  it('adds an exercise via the picker, prefilled from the previous session', async () => {
    const user = userEvent.setup()
    renderLog()
    await pickExercise(user, 'Back squat')
    expect(await screen.findByTestId('exercise-block-ex-1')).toBeInTheDocument()
    expect(mockedApi.getLastSet).toHaveBeenCalledWith('ex-1')
    expect(screen.getByLabelText('Set 1 reps')).toHaveValue('8')
    expect(screen.getByLabelText('Set 1 weight kg')).toHaveValue('82.5')
    await user.click(screen.getByRole('button', { name: 'Optional details' }))
    expect(screen.getByLabelText('Set 1 rest seconds')).toHaveValue('90')
    expect(screen.getByText('0/1 done · 1 sets · 660 kg')).toBeInTheDocument()
  })

  it('adds a set with the previous-session prefill and hint', async () => {
    const user = userEvent.setup()
    renderLog()
    await pickExercise(user, 'Back squat')
    const addSet = await screen.findByRole('button', { name: /Add set/ })
    expect(addSet).toHaveTextContent('(last: 8 reps / 82.5 kg)')
    await user.click(addSet)
    expect(screen.getByLabelText('Set 2 reps')).toHaveValue('8')
    expect(screen.getByLabelText('Set 2 weight kg')).toHaveValue('82.5')
    expect(screen.getByText('0/1 done · 2 sets · 1320 kg')).toBeInTheDocument()
  })

  it('edits set values and updates the progress badge volume', async () => {
    const user = userEvent.setup()
    renderLog()
    await pickExercise(user, 'Back squat')
    const reps = await screen.findByLabelText('Set 1 reps')
    await user.clear(reps)
    await user.type(reps, '5')
    // 5 × 82.5 = 412.5
    expect(screen.getByText('0/1 done · 1 sets · 412.5 kg')).toBeInTheDocument()
  })

  it('completing an exercise collapses it to a summary and updates the badge', async () => {
    const user = userEvent.setup()
    renderLog()
    await pickExercise(user, 'Back squat')
    await user.click(await screen.findByRole('button', { name: 'Mark Back squat done' }))
    expect(screen.getByText('8 × 82.5 kg')).toBeInTheDocument()
    expect(screen.queryByLabelText('Set 1 reps')).not.toBeInTheDocument()
    expect(screen.getByText('1/1 done · 1 sets · 660 kg')).toBeInTheDocument()
    // open to edit re-opens the card
    await user.click(screen.getByRole('button', { name: 'open to edit' }))
    expect(screen.getByLabelText('Set 1 reps')).toBeInTheDocument()
  })

  it('edits the workout name and session notes', async () => {
    const user = userEvent.setup()
    renderLog()
    const name = screen.getByLabelText('Workout name')
    await user.clear(name)
    await user.type(name, 'Leg day')
    expect(name).toHaveValue('Leg day')
    await user.type(screen.getByLabelText('Session notes'), 'felt strong')
    expect(screen.getByLabelText('Session notes')).toHaveValue('felt strong')
  })

  it('save dialog shows the summary; Keep training closes it', async () => {
    const user = userEvent.setup()
    renderLog()
    await pickExercise(user, 'Back squat')
    await user.click(screen.getByRole('button', { name: 'Save workout' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Save workout?')).toBeInTheDocument()
    expect(
      within(dialog).getByText('Saving ends the timer for this session.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('660 kg')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Keep training' }))
    expect(screen.queryByText('Save workout?')).not.toBeInTheDocument()
    expect(mockedApi.saveWorkout).not.toHaveBeenCalled()
  })

  it('Save & quit persists via the api and routes to Progress', async () => {
    const user = userEvent.setup()
    renderLog()
    await pickExercise(user, 'Back squat')
    await user.click(screen.getByRole('button', { name: 'Save workout' }))
    await user.click(await screen.findByRole('button', { name: 'Save & quit' }))
    expect(await screen.findByText('Progress page')).toBeInTheDocument()
    expect(mockedApi.saveWorkout).toHaveBeenCalledWith(
      expect.objectContaining({
        exercises: [
          expect.objectContaining({
            exercise: expect.objectContaining({ id: 'ex-1' }),
            sets: [expect.objectContaining({ reps: 8, weight_kg: 82.5 })],
          }),
        ],
      }),
    )
  })

  it('See previous workout routes to History', async () => {
    const user = userEvent.setup()
    renderLog()
    await user.click(screen.getByRole('button', { name: '↩ See previous workout' }))
    expect(await screen.findByText('History page')).toBeInTheDocument()
  })

  it('+ Add exercise focuses the picker search input', async () => {
    const user = userEvent.setup()
    renderLog()
    await user.click(screen.getByRole('button', { name: 'Add exercise' }))
    expect(screen.getByRole('combobox', { name: 'Search exercises' })).toHaveFocus()
    expect(await screen.findByRole('listbox')).toBeInTheDocument()
  })

  it('uses the settings default rest for new sets (§7.7)', async () => {
    mockedApi.getSettings.mockResolvedValue({ units: 'kg', defaultRestS: 150, weeklyGoal: 3 })
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <SettingsProvider>
          <LogScreen />
        </SettingsProvider>
      </MemoryRouter>,
    )
    await pickExercise(user, 'Back squat')
    await user.click(await screen.findByRole('button', { name: 'Optional details' }))
    expect(await screen.findByLabelText('Set 1 rest seconds')).toHaveValue('150')
  })
})
