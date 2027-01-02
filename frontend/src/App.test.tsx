import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App, { AppRoutes } from './App'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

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

describe('auth guard (App)', () => {
  it('redirects to the login screen when there is no token or guest mode', () => {
    window.history.pushState({}, '', '/')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue as guest' })).toBeInTheDocument()
  })

  it('lets guest mode into the app', () => {
    localStorage.setItem('fitboii_guest', '1')
    window.history.pushState({}, '', '/')
    render(<App />)
    expect(screen.getByLabelText('Workout name')).toBeInTheDocument()
  })

  it('lets a stored token into the app', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/exercises')) {
        return Promise.resolve(jsonResponse({ total: 0, page: 1, page_size: 200, items: [] }))
      }
      if (url === '/api/auth/me/settings') {
        return Promise.resolve(
          jsonResponse({ units: 'kg', default_rest_s: 90, weekly_goal: 3 }),
        )
      }
      if (url === '/api/auth/me/preferred-exercises') {
        return Promise.resolve(jsonResponse([]))
      }
      return Promise.reject(new Error(`Unexpected fetch in App test: ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    localStorage.setItem('fitboii_token', 'tok')
    window.history.pushState({}, '', '/')
    render(<App />)
    expect(screen.getByLabelText('Workout name')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
  })
})
