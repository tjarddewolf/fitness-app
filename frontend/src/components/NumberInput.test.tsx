import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NumberInput } from './NumberInput'

describe('NumberInput', () => {
  it('shows empty for a null initial value and commits emptyValue when cleared', async () => {
    const user = userEvent.setup()
    const onCommit = vi.fn()
    render(<NumberInput label="Field" value={null} emptyValue={null} onCommit={onCommit} />)
    const input = screen.getByLabelText('Field')
    expect(input).toHaveValue('')
    await user.type(input, '5')
    expect(onCommit).toHaveBeenLastCalledWith(5)
    await user.clear(input)
    expect(onCommit).toHaveBeenLastCalledWith(null)
  })

  it('keeps intermediate decimal text while committing parsed values', async () => {
    const user = userEvent.setup()
    const onCommit = vi.fn()
    render(
      <NumberInput label="Weight" value={80} emptyValue={0} inputMode="decimal" onCommit={onCommit} />,
    )
    const input = screen.getByLabelText('Weight')
    expect(input).toHaveValue('80')
    await user.clear(input)
    await user.type(input, '82.5')
    expect(input).toHaveValue('82.5')
    expect(onCommit).toHaveBeenLastCalledWith(82.5)
  })

  it('does not commit non-numeric input', async () => {
    const user = userEvent.setup()
    const onCommit = vi.fn()
    render(<NumberInput label="Field" value={null} emptyValue={null} onCommit={onCommit} />)
    await user.type(screen.getByLabelText('Field'), 'abc')
    expect(onCommit).not.toHaveBeenCalled()
  })
})
