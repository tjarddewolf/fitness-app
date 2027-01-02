import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as api from '@/lib/api'
import type { Exercise, Settings } from '@/lib/types'
import { useAuth } from './auth'
import {
  DEFAULT_SETTINGS,
  SettingsContext,
  type PreferenceStatus,
} from './settings-context'

const NO_PREFERRED_EXERCISES: Exercise[] = []

interface PreferenceState {
  owner: string
  items: Exercise[]
  status: 'loading' | 'ready' | 'error'
  error: string | null
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [preferenceState, setPreferenceState] = useState<PreferenceState>({
    owner: '',
    items: [],
    status: 'loading',
    error: null,
  })
  const [preferenceReloadKey, setPreferenceReloadKey] = useState(0)
  const preferenceRequestRef = useRef(0)
  const { token, isGuest } = useAuth()
  const owner = token ?? (isGuest ? 'guest' : 'logged-out')
  const hasAuthOwner = token !== null || isGuest
  const preferencesStatus: PreferenceStatus =
    preferenceState.owner === owner
      ? preferenceState.status
      : hasAuthOwner
        ? 'loading'
        : 'idle'
  const preferredExercises =
    preferenceState.owner === owner ? preferenceState.items : NO_PREFERRED_EXERCISES
  const preferencesError = preferenceState.owner === owner ? preferenceState.error : null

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
  }, [token, isGuest, owner])

  useEffect(() => {
    let live = true
    const requestId = ++preferenceRequestRef.current
    if (token || isGuest) {
      api.getPreferredExercises()
        .then((items) => {
          if (live && preferenceRequestRef.current === requestId) {
            setPreferenceState({ owner, items, status: 'ready', error: null })
          }
        })
        .catch((error: unknown) => {
          if (live && preferenceRequestRef.current === requestId) {
            setPreferenceState({
              owner,
              items: [],
              status: 'error',
              error: errorMessage(error, 'Could not load preferred exercises.'),
            })
          }
        })
    }
    return () => {
      live = false
    }
  }, [token, isGuest, owner, preferenceReloadKey])

  const saveSettings = async (next: Settings) => {
    await api.saveSettings(next)
    setSettings(next)
  }

  const savePreferredExercises = async (next: Exercise[]) => {
    // A newer save invalidates any pending initial load or older save.
    const requestId = ++preferenceRequestRef.current
    try {
      const saved = await api.savePreferredExercises(next)
      if (preferenceRequestRef.current === requestId) {
        setPreferenceState({ owner, items: saved, status: 'ready', error: null })
      }
    } catch (error) {
      if (preferenceRequestRef.current === requestId) {
        // Do not leave a pending load stranded, and do not let its stale result win.
        setPreferenceState((current) => {
          if (current.owner === owner && current.status === 'ready') {
            return current // The Me screen shows the save error inline with the list.
          }
          return {
            owner,
            items: current.owner === owner ? current.items : NO_PREFERRED_EXERCISES,
            status: 'error',
            error: errorMessage(error, 'Could not save preferred exercises.'),
          }
        })
      }
      throw error
    }
  }

  const reloadSettings = async () => {
    const next = await api.getSettings()
    setSettings(next)
    return next
  }

  const reloadPreferredExercises = () => {
    if (!token && !isGuest) return
    preferenceRequestRef.current += 1
    setPreferenceState({ owner, items: [], status: 'loading', error: null })
    setPreferenceReloadKey((key) => key + 1)
  }

  return (
    <SettingsContext.Provider
      value={{
        settings,
        saveSettings,
        reloadSettings,
        preferredExercises,
        preferencesStatus,
        preferencesError,
        savePreferredExercises,
        reloadPreferredExercises,
      }}
    >
      {children}
    </SettingsContext.Provider>
  )
}
