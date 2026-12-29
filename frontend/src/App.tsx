import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/AppShell'
import { AccountScreen } from '@/screens/AccountScreen'
import { DailyScreen } from '@/screens/DailyScreen'
import { HistoryScreen } from '@/screens/HistoryScreen'
import { LogScreen } from '@/screens/LogScreen'
import { ProgressScreen } from '@/screens/ProgressScreen'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<LogScreen />} />
        <Route path="history" element={<HistoryScreen />} />
        <Route path="daily" element={<DailyScreen />} />
        <Route path="progress" element={<ProgressScreen />} />
        <Route path="account" element={<AccountScreen />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
