import { useEffect, useState, type ReactNode } from 'react'
import * as api from '@/lib/api'
import type { Settings } from '@/lib/types'
import { useAuth } from './auth'
import { DEFAULT_SETTINGS, SettingsContext } from './settings-context'

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const { token, isGuest } = useAuth()

  useEffect(() => {
    let live = true
    api.getSettings()
      .then((s) => {
        if (live) setSettings(s)
      })
      .catch(() => {
        // Keep the last usable settings if a request fails; the Me screen
        // exposes its own loading error for the settings form.
      })
    return () => {
      live = false
    }
  }, [token, isGuest])

  const saveSettings = async (next: Settings) => {
    await api.saveSettings(next)
    setSettings(next)
  }

  return (
    <SettingsContext.Provider value={{ settings, saveSettings }}>
      {children}
    </SettingsContext.Provider>
  )
}
