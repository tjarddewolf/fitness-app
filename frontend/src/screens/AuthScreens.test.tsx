import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginScreen } from './LoginScreen'
import { RegisterScreen } from './RegisterScreen'
import * as api from '@/lib/api'
import { AuthProvider } from '@/lib/auth-provider'

vi.mock('@/lib/api', () => ({
  login: vi.fn(),
  register: vi.fn(),
}))

const mockedApi = vi.mocked(api)

function renderAuth(route: string, element: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginScreen />} />
          <Route path="/register/:token" element={<RegisterScreen />} />
          <Route path="/" element={<div>Home page</div>} />
          <Route path="*" element={element} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('LoginScreen', () => {
  it('renders the small login form with a guest option', () => {
    renderAuth('/login', null)
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue as guest' })).toBeInTheDocument()
  })

  it('logs in via the api, stores the token, and navigates home', async () => {
    mockedApi.login.mockResolvedValue('tok-abc')
    const user = userEvent.setup()
    renderAuth('/login', null)

    await user.type(screen.getByLabelText('Email'), 'a@b.c')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(mockedApi.login).toHaveBeenCalledWith('a@b.c', 'password123')
    expect(localStorage.getItem('fitboii_token')).toBe('tok-abc')
  })

  it('shows the error message on failed login', async () => {
    mockedApi.login.mockRejectedValue(new Error('Invalid email or password'))
    const user = userEvent.setup()
    renderAuth('/login', null)

    await user.type(screen.getByLabelText('Email'), 'a@b.c')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument()
    expect(localStorage.getItem('fitboii_token')).toBeNull()
  })

  it('continues as guest without a token', async () => {
    const user = userEvent.setup()
    renderAuth('/login', null)

    await user.click(screen.getByRole('button', { name: 'Continue as guest' }))

    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(localStorage.getItem('fitboii_guest')).toBe('1')
    expect(localStorage.getItem('fitboii_token')).toBeNull()
    expect(mockedApi.login).not.toHaveBeenCalled()
  })
})

describe('RegisterScreen', () => {
  it('registers with the invite token from the URL and logs in', async () => {
    mockedApi.register.mockResolvedValue('tok-new')
    const user = userEvent.setup()
    renderAuth('/register/invite123', null)

    await user.type(screen.getByLabelText('Email'), 'new@b.c')
    await user.type(screen.getByLabelText('Display name'), 'New User')
    await user.type(screen.getByLabelText('Password'), 'newpassword123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(mockedApi.register).toHaveBeenCalledWith(
      'invite123',
      'new@b.c',
      'New User',
      'newpassword123',
    )
    expect(localStorage.getItem('fitboii_token')).toBe('tok-new')
  })

  it('shows backend errors (e.g. expired invite)', async () => {
    mockedApi.register.mockRejectedValue(new Error('Invalid or expired invite'))
    const user = userEvent.setup()
    renderAuth('/register/expired', null)

    await user.type(screen.getByLabelText('Email'), 'new@b.c')
    await user.type(screen.getByLabelText('Display name'), 'New User')
    await user.type(screen.getByLabelText('Password'), 'newpassword123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Invalid or expired invite')).toBeInTheDocument()
    expect(localStorage.getItem('fitboii_token')).toBeNull()
  })
})
