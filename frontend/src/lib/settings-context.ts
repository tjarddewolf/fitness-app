import { createContext, useContext } from 'react'
import type { Exercise, Settings } from '@/lib/types'

export const DEFAULT_SETTINGS: Settings = { units: 'kg', defaultRestS: 90, weeklyGoal: 3 }

export type PreferenceStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface SettingsContextValue {
  settings: Settings
  saveSettings: (settings: Settings) => Promise<void>
  reloadSettings: () => Promise<Settings>
  preferredExercises: Exercise[]
  preferencesStatus: PreferenceStatus
  preferencesError: string | null
  savePreferredExercises: (exercises: Exercise[]) => Promise<void>
  reloadPreferredExercises: () => void
}

// Default value (no provider) keeps isolated screens/tests usable.
export const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  saveSettings: async () => {},
  reloadSettings: async () => DEFAULT_SETTINGS,
  preferredExercises: [],
  preferencesStatus: 'ready',
  preferencesError: null,
  savePreferredExercises: async () => {},
  reloadPreferredExercises: () => {},
})

export function useSettings(): SettingsContextValue {
  return useContext(SettingsContext)
}
