import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from './App'

function renderAt(route: string) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}

describe('App shell', () => {
  it('renders the Fitboii logo and all five nav tabs', () => {
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Fitboii home' })).toBeInTheDocument()
    for (const label of ['Log', 'History', 'Daily', 'Progress', 'Me']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('marks only the active tab with aria-current', () => {
    renderAt('/history')
    expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Log' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('renders the Log screen at / and highlights Log', () => {
    renderAt('/')
    expect(screen.getByLabelText('Workout name')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it.each([
    ['/daily', 'Daily check-in'],
    ['/progress', 'Progress'],
    ['/account', 'Me'],
  ])('renders %s', (route, heading) => {
    renderAt(route)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  })

  it('renders /history with its filter bar', () => {
    renderAt('/history')
    expect(screen.getByLabelText('From date')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '⬇ Export' })).toBeInTheDocument()
  })

  it('navigates between tabs on click', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.click(screen.getByRole('link', { name: 'Progress' }))
    expect(screen.getByRole('heading', { name: 'Progress' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Progress' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})
