import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/AppShell'
import { useAuth } from '@/lib/auth'
import { AuthProvider, StaticAuthProvider } from '@/lib/auth-provider'
import { STATIC_MODE } from '@/lib/runtime'
import { SettingsProvider } from '@/lib/settings'
import { AccountScreen } from '@/screens/AccountScreen'
import { DailyScreen } from '@/screens/DailyScreen'
import { HistoryScreen } from '@/screens/HistoryScreen'
import { LoginScreen } from '@/screens/LoginScreen'
import { LogScreen } from '@/screens/LogScreen'
import { ProgressScreen } from '@/screens/ProgressScreen'
import { RegisterScreen } from '@/screens/RegisterScreen'

/** Shell routes only — rendered directly by tests; the auth guard lives in App. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<LogScreen />} />
        <Route path="history" element={<HistoryScreen />} />
        <Route path="daily" element={<DailyScreen />} />
        <Route path="progress" element={<ProgressScreen />} />
        <Route path="account" element={<AccountScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

function Guard({ children }: { children: ReactNode }) {
  const { canAccess } = useAuth()
  return canAccess ? <>{children}</> : <Navigate to="/login" replace />
}

function AppRouter({ children }: { children: ReactNode }) {
  return <BrowserRouter basename={import.meta.env.BASE_URL}>{children}</BrowserRouter>
}

export function StaticApp() {
  return (
    <AppRouter>
      <StaticAuthProvider>
        <SettingsProvider>
          <AppRoutes />
        </SettingsProvider>
      </StaticAuthProvider>
    </AppRouter>
  )
}

export default function App() {
  if (STATIC_MODE) return <StaticApp />
  return (
    <AppRouter>
      <AuthProvider>
        <SettingsProvider>
          <Routes>
            <Route path="/login" element={<LoginScreen />} />
            <Route path="/register/:token" element={<RegisterScreen />} />
            <Route
              path="*"
              element={
                <Guard>
                  <AppRoutes />
                </Guard>
              }
            />
          </Routes>
        </SettingsProvider>
      </AuthProvider>
    </AppRouter>
  )
}
