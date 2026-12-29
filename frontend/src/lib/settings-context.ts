import { createContext, useContext } from 'react'
import type { Settings } from '@/lib/types'

export const DEFAULT_SETTINGS: Settings = { units: 'kg', defaultRestS: 90, weeklyGoal: 3 }

export interface SettingsContextValue {
  settings: Settings
  saveSettings: (settings: Settings) => Promise<void>
}

// Default value (no provider) keeps screens/tests working with DEFAULT_SETTINGS.
export const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  saveSettings: async () => {},
})

export function useSettings(): SettingsContextValue {
  return useContext(SettingsContext)
}
