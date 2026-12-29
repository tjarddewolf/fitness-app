import { useState, type ReactNode } from 'react'
import {
  AuthContext,
  getToken,
  isGuestMode,
  setGuestMode,
  storeToken,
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
        login,
        logout,
        continueAsGuest,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
