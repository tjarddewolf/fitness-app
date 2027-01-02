/**
 * Auth state: JWT token (logged in) or explicit guest mode (local-only data).
 * Pure TS — the provider component lives in auth-provider.tsx.
 */
import { createContext, useContext } from 'react'

const TOKEN_KEY = 'fitboii_token'
const GUEST_KEY = 'fitboii_guest'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function storeToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export function isGuestMode(): boolean {
  return localStorage.getItem(GUEST_KEY) === '1'
}

export function setGuestMode(on: boolean): void {
  if (on) localStorage.setItem(GUEST_KEY, '1')
  else localStorage.removeItem(GUEST_KEY)
}

/** Imperial check used by the route guard: token or explicit guest mode. */
export function canAccessApp(): boolean {
  return getToken() !== null || isGuestMode()
}

export interface AuthContextValue {
  token: string | null
  isGuest: boolean
  canAccess: boolean
  /** True for the production static build with no account/backend features. */
  staticMode: boolean
  /** Store a JWT and leave guest mode. */
  login: (token: string) => void
  /** Clear token and guest mode (back to the login screen). */
  logout: () => void
  /** Enter guest mode: no account, data stays in this browser. */
  continueAsGuest: () => void
}

// Default (no provider): logged out, not guest — screens render their
// logged-in branches with whatever the (mocked) api returns.
export const AuthContext = createContext<AuthContextValue>({
  token: null,
  isGuest: false,
  canAccess: false,
  staticMode: false,
  login: () => {},
  logout: () => {},
  continueAsGuest: () => {},
})

export function useAuth(): AuthContextValue {
  return useContext(AuthContext)
}
