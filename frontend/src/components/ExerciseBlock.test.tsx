import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ExerciseBlock } from './ExerciseBlock'
import type { WorkoutExercise } from '@/lib/types'

function makeWE(overrides: Partial<WorkoutExercise> = {}): WorkoutExercise {
  return {
    id: 'we-1',
    exercise: {
      id: 'ex-1',
      name: 'Back squat',
      description: 'A classic lower-body lift.',
      muscle_group: 'Quadriceps',
      equipment: 'Barbell',
      type: 'Strength',
      level: 'Intermediate',
    },
    sets: [
      { id: 's1', reps: 8, weight_kg: 82.5, rir: 2, rest_s: 120 },
      { id: 's2', reps: 8, weight_kg: 82.5, rir: null, rest_s: 120 },
    ],
    done: false,
    collapsed: false,
    ...overrides,
  }
}

describe('ExerciseBlock (editing)', () => {
  it('renders the exercise name and volume badge', () => {
    render(<ExerciseBlock workoutExercise={makeWE()} />)
    expect(screen.getByText('Back squat')).toBeInTheDocument()
    // 2 sets × 8 × 82.5 = 1320
    expect(screen.getByText('1320 kg')).toBeInTheDocument()
  })

  it('hides optional inputs by default and preserves their values when revealed', async () => {
    const user = userEvent.setup()
    render(<ExerciseBlock workoutExercise={makeWE()} />)
    expect(screen.getByLabelText('Set 1 reps')).toHaveValue('8')
    expect(screen.getByLabelText('Set 1 weight kg')).toHaveValue('82.5')
    expect(screen.queryByLabelText('Set 1 RIR')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Set 1 rest seconds')).not.toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: 'Optional details' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Set 1 RIR')).toHaveValue('2')
    expect(screen.getByLabelText('Set 1 rest seconds')).toHaveValue('120')
    expect(screen.getByLabelText('Set 2 RIR')).toHaveValue('')

    await user.click(toggle)
    expect(screen.queryByLabelText('Set 1 RIR')).not.toBeInTheDocument()
  })

  it('commits edits through onUpdateSet', async () => {
    const user = userEvent.setup()
    const onUpdateSet = vi.fn()
    render(<ExerciseBlock workoutExercise={makeWE()} onUpdateSet={onUpdateSet} />)
    const reps = screen.getByLabelText('Set 1 reps')
    await user.clear(reps)
    expect(onUpdateSet).toHaveBeenLastCalledWith('s1', { reps: 0 })
    await user.type(reps, '10')
    expect(onUpdateSet).toHaveBeenLastCalledWith('s1', { reps: 10 })
  })

  it('allows intermediate decimal typing in weight', async () => {
    const user = userEvent.setup()
    const onUpdateSet = vi.fn()
    render(<ExerciseBlock workoutExercise={makeWE()} onUpdateSet={onUpdateSet} />)
    const weight = screen.getByLabelText('Set 1 weight kg')
    await user.clear(weight)
    await user.type(weight, '90.5')
    expect(onUpdateSet).toHaveBeenLastCalledWith('s1', { weight_kg: 90.5 })
    expect(weight).toHaveValue('90.5')
  })

  it('shows the prefill hint on Add set and calls onAddSet', async () => {
    const user = userEvent.setup()
    const onAddSet = vi.fn()
    render(
      <ExerciseBlock
        workoutExercise={makeWE()}
        lastSet={{ reps: 8, weight_kg: 82.5 }}
        onAddSet={onAddSet}
      />,
    )
    const addButton = screen.getByRole('button', { name: /Add set/ })
    expect(addButton).toHaveTextContent('(last: 8 reps / 82.5 kg)')
    await user.click(addButton)
    expect(onAddSet).toHaveBeenCalled()
  })

  it('hides the prefill hint when there is no last set', () => {
    render(<ExerciseBlock workoutExercise={makeWE()} />)
    expect(screen.getByRole('button', { name: /Add set/ })).not.toHaveTextContent('last:')
  })

  it('deletes a set via the rose ✕ button', async () => {
    const user = userEvent.setup()
    const onDeleteSet = vi.fn()
    render(<ExerciseBlock workoutExercise={makeWE()} onDeleteSet={onDeleteSet} />)
    await user.click(screen.getByRole('button', { name: 'Delete set 2' }))
    expect(onDeleteSet).toHaveBeenCalledWith('s2')
  })

  it('toggles done via the circular ✓ button', async () => {
    const user = userEvent.setup()
    const onToggleDone = vi.fn()
    render(<ExerciseBlock workoutExercise={makeWE()} onToggleDone={onToggleDone} />)
    const toggle = screen.getByRole('button', { name: 'Mark Back squat done' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggle)
    expect(onToggleDone).toHaveBeenCalled()
  })

  it('removes the exercise via onRemove', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    render(<ExerciseBlock workoutExercise={makeWE()} onRemove={onRemove} />)
    await user.click(screen.getByRole('button', { name: 'Remove Back squat' }))
    expect(onRemove).toHaveBeenCalled()
  })

  it('shows exercise info in the ⓘ popover', async () => {
    const user = userEvent.setup()
    render(<ExerciseBlock workoutExercise={makeWE()} />)
    await user.click(screen.getByRole('button', { name: 'About Back squat' }))
    expect(await screen.findByText('A classic lower-body lift.')).toBeInTheDocument()
    expect(screen.getByText('Quadriceps')).toBeInTheDocument()
    expect(screen.getByText('Barbell')).toBeInTheDocument()
  })
})

describe('ExerciseBlock (collapsed summary)', () => {
  it('shows one line per set with an "open to edit" button', async () => {
    const user = userEvent.setup()
    const onOpenEdit = vi.fn()
    render(
      <ExerciseBlock workoutExercise={makeWE({ done: true, collapsed: true })} onOpenEdit={onOpenEdit} />,
    )
    expect(screen.getAllByText('8 × 82.5 kg')).toHaveLength(2)
    expect(screen.queryByText(/RIR/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Rest/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Set 1 reps')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'open to edit' }))
    expect(onOpenEdit).toHaveBeenCalled()
  })

  it('formats bodyweight sets without kg', () => {
    render(
      <ExerciseBlock
        workoutExercise={makeWE({
          done: true,
          collapsed: true,
          sets: [{ id: 's1', reps: 12, weight_kg: 0, rir: null, rest_s: 60 }],
        })}
      />,
    )
    expect(screen.getByText('12 reps')).toBeInTheDocument()
  })
})

describe('ExerciseBlock (read-only, History reuse)', () => {
  it('renders the completed summary without any editing controls', () => {
    render(<ExerciseBlock workoutExercise={makeWE({ done: true })} readOnly />)
    expect(screen.getAllByText('8 × 82.5 kg')).toHaveLength(2)
    expect(screen.queryByText(/RIR/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Set 1 reps')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add set/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Delete set/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark Back squat/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'open to edit' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Back squat done')).toBeInTheDocument()
  })
})
