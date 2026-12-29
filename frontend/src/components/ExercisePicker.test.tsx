import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ExercisePicker } from './ExercisePicker'
import { DEFAULT_PREFERRED_EXERCISE_NAMES } from '@/lib/exercises'
import type { Exercise } from '@/lib/types'

function ex(id: string, name: string, muscleGroup: string | null, equipment = 'Barbell'): Exercise {
  return {
    id,
    name,
    description: '',
    muscle_group: muscleGroup,
    equipment,
    type: 'Strength',
    level: 'Intermediate',
  }
}

const CATALOG: Exercise[] = [
  ex('1', 'Back squat', 'Quadriceps'),
  ex('2', 'Bench press', 'Chest'),
  ex('3', 'Incline dumbbell press', 'Chest', 'Dumbbell'),
  ex('4', 'Pull-ups (band-assisted)', 'Lats', 'Bands'),
  ex('5', 'Plank', 'Abdominals', 'Bodyweight'),
]

function setup(onPick = vi.fn(), preferredExercises: Exercise[] = []) {
  const utils = render(
    <ExercisePicker
      exercises={CATALOG}
      onPick={onPick}
      preferredExercises={preferredExercises}
    />,
  )
  const input = screen.getByRole('combobox', { name: 'Search exercises' })
  return { onPick, input, ...utils }
}

describe('ExercisePicker', () => {
  it('opens the dropdown on focus with both chip rows and all results', async () => {
    const user = userEvent.setup()
    setup()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    await user.click(screen.getByRole('combobox', { name: 'Search exercises' }))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.getByLabelText('Category filters')).toBeInTheDocument()
    expect(screen.getByLabelText('Body part filters')).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(5)
    // 4 category chips + All, 17 body parts + All body parts
    expect(screen.getByRole('button', { name: 'Push' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quadriceps' })).toBeInTheDocument()
  })

  it('shows the supplied preferred exercises first, then the remaining catalog', async () => {
    const user = userEvent.setup()
    const catalog = [
      ex('6', 'Other first', 'Chest'),
      ex('7', 'Bench press', 'Chest'),
      ex('8', 'Pull-up', 'Lats'),
      ex('9', 'Romanian deadlift', 'Hamstrings'),
      ex('10', 'Back squat', 'Quadriceps'),
      ex('11', 'Bulgarian split squat', 'Quadriceps'),
      ex('12', 'Other last', 'Glutes'),
    ]
    const preferred = DEFAULT_PREFERRED_EXERCISE_NAMES.map(
      (name) => catalog.find((exercise) => exercise.name === name)!,
    )
    render(
      <ExercisePicker
        exercises={catalog}
        onPick={vi.fn()}
        preferredExercises={preferred}
      />,
    )

    await user.click(screen.getByRole('combobox', { name: 'Search exercises' }))
    const options = screen.getAllByRole('option')
    expect(options.slice(0, 5).map((option) => option.textContent)).toEqual([
      expect.stringContaining('Romanian deadlift'),
      expect.stringContaining('Back squat'),
      expect.stringContaining('Pull-up'),
      expect.stringContaining('Bench press'),
      expect.stringContaining('Bulgarian split squat'),
    ])
    expect(options[5]).toHaveTextContent('Other first')
    expect(options[6]).toHaveTextContent('Other last')
  })

  it('does not apply global pins when no preferences are supplied', async () => {
    const user = userEvent.setup()
    const catalog = [ex('6', 'Other first', 'Chest'), ex('7', 'Bench press', 'Chest')]
    render(<ExercisePicker exercises={catalog} onPick={vi.fn()} />)
    await user.click(screen.getByRole('combobox', { name: 'Search exercises' }))
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('Other first')
  })

  it('filters results by search text, case-insensitively', async () => {
    const user = userEvent.setup()
    const { input } = setup()
    await user.click(input)
    await user.type(input, 'PRESS')
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[0]).toHaveTextContent('Bench press')
  })

  it('finds the closest exercise for a typo and picks it on Enter', async () => {
    const user = userEvent.setup()
    const { input, onPick } = setup()
    await user.click(input)
    await user.type(input, 'sqaut')
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('Back squat')
    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenCalledWith(CATALOG[0])
  })

  it('ranks closest search matches ahead of preference order', async () => {
    const user = userEvent.setup()
    setup(vi.fn(), [CATALOG[2]])
    const input = screen.getByRole('combobox', { name: 'Search exercises' })
    await user.click(input)
    await user.type(input, 'press')
    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveTextContent('Bench press')
    expect(options[1]).toHaveTextContent('Incline dumbbell press')
  })

  it('filters by category chip derived from body part', async () => {
    const user = userEvent.setup()
    const { input } = setup()
    await user.click(input)
    await user.click(screen.getByRole('button', { name: 'Push' }))
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[0]).toHaveTextContent('Bench press')
    expect(screen.getByRole('button', { name: 'Push' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('filters by body part chip and combines with search', async () => {
    const user = userEvent.setup()
    const { input } = setup()
    await user.click(input)
    await user.click(screen.getByRole('button', { name: 'Chest' }))
    expect(screen.getAllByRole('option')).toHaveLength(2)
    await user.type(input, 'incline')
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('shows an empty message when nothing matches', async () => {
    const user = userEvent.setup()
    const { input } = setup()
    await user.click(input)
    await user.type(input, 'zzzz')
    expect(screen.getByText('No exercises match.')).toBeInTheDocument()
  })

  it('picks the first result on Enter, then closes and clears', async () => {
    const user = userEvent.setup()
    const { input, onPick } = setup()
    await user.click(input)
    await user.type(input, 'press')
    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenCalledWith(CATALOG[1])
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('picks a result on click', async () => {
    const user = userEvent.setup()
    const { input, onPick } = setup()
    await user.click(input)
    await user.click(screen.getByRole('option', { name: /Plank/ }))
    expect(onPick).toHaveBeenCalledWith(CATALOG[4])
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('closes on Escape without picking', async () => {
    const user = userEvent.setup()
    const { input, onPick } = setup()
    await user.click(input)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onPick).not.toHaveBeenCalled()
  })

  it('closes when clicking outside', async () => {
    const user = userEvent.setup()
    render(
      <div>
        <ExercisePicker exercises={CATALOG} onPick={vi.fn()} />
        <button type="button">Outside</button>
      </div>,
    )
    await user.click(screen.getByRole('combobox', { name: 'Search exercises' }))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('does not pick on Enter when there are no results', async () => {
    const user = userEvent.setup()
    const { input, onPick } = setup()
    await user.click(input)
    await user.type(input, 'zzzz')
    await user.keyboard('{Enter}')
    expect(onPick).not.toHaveBeenCalled()
  })
})
