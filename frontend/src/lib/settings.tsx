import { useEffect, useState, type ReactNode } from 'react'
import * as api from '@/lib/api'
import type { Settings } from '@/lib/types'
import { DEFAULT_SETTINGS, SettingsContext } from './settings-context'

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)

  useEffect(() => {
    let live = true
    api.getSettings().then((s) => {
      if (live) setSettings(s)
    })
    return () => {
      live = false
    }
  }, [])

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
