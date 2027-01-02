import { useState, type ReactNode } from 'react'
import {
  AuthContext,
  getToken,
  isGuestMode,
  setGuestMode,
  storeToken,
  type AuthContextValue,
} from './auth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getToken())
  const [guest, setGuest] = useState<boolean>(() => isGuestMode())

  const login = (newToken: string) => {
    storeToken(newToken)
    setGuestMode(false)
    setToken(newToken)
    setGuest(false)
  }

  const logout = () => {
    storeToken(null)
    setGuestMode(false)
    setToken(null)
    setGuest(false)
  }

  const continueAsGuest = () => {
    storeToken(null)
    setGuestMode(true)
    setToken(null)
    setGuest(true)
  }

  return (
    <AuthContext.Provider
      value={{
        token,
        isGuest: guest,
        canAccess: token !== null || guest,
        staticMode: false,
        login,
        logout,
        continueAsGuest,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

const STATIC_AUTH_VALUE: AuthContextValue = {
  token: null,
  isGuest: true,
  canAccess: true,
  staticMode: true,
  login: () => {},
  logout: () => {},
  continueAsGuest: () => {},
}

/** Production static mode: always local, with no account or route guard. */
export function StaticAuthProvider({ children }: { children: ReactNode }) {
  return <AuthContext.Provider value={STATIC_AUTH_VALUE}>{children}</AuthContext.Provider>
}
