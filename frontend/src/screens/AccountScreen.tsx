import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ExercisePicker } from '@/components/ExercisePicker'
import { NumberInput } from '@/components/NumberInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import * as api from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { LEGACY_CSV_EXPORT_HEADER } from '@/lib/csv'
import { MAX_PREFERRED_EXERCISES } from '@/lib/exercises'
import { daysAgoISO } from '@/lib/progress'
import { useSettings } from '@/lib/settings-context'
import type {
  Exercise,
  GuestDataSnapshot,
  GuestRestoreMode,
  GuestRestoreResult,
  InviteLink,
  Settings,
  UserAccount,
} from '@/lib/types'
import { cn } from '@/lib/utils'
import { toISODate } from '@/lib/workout-utils'

function inviteStatus(inv: InviteLink, now: Date): 'Active' | 'Used' | 'Expired' {
  if (inv.used_at) return 'Used'
  return new Date(inv.expires_at) > now ? 'Active' : 'Expired'
}

const STATUS_CLASS: Record<string, string> = {
  Active: 'text-emerald-400',
  Used: 'text-slate-500',
  Expired: 'text-rose-400',
}

function restoreResultMessage(result: GuestRestoreResult, mode: GuestRestoreMode): string {
  const workouts = `${result.workoutsAdded} workout${result.workoutsAdded === 1 ? '' : 's'}`
  const checkIns = `${result.dailyAdded} check-in${result.dailyAdded === 1 ? '' : 's'}`
  const duplicates = result.workoutsSkipped + result.dailySkipped
  const duplicateText =
    mode === 'merge' && duplicates > 0
      ? ` ${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped; existing data was kept.`
      : ''
  const extras =
    mode === 'replace'
      ? ' Settings and preferences restored.'
      : result.settingsChanged || result.preferencesChanged
        ? ' Missing settings or preferences imported.'
        : ''
  return `${mode === 'replace' ? 'Restore complete' : 'Import complete'}: ${workouts} and ${checkIns} added.${duplicateText}${extras}`
}

function transferErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The selected file could not be imported.'
}

export function AccountScreen() {
  // Fixed at mount (lazy initializers keep render pure).
  const [now] = useState(() => new Date())
  const {
    saveSettings,
    reloadSettings,
    preferredExercises,
    preferencesStatus,
    preferencesError: preferencesLoadError,
    savePreferredExercises,
    reloadPreferredExercises,
  } = useSettings()
  const { isGuest, logout, staticMode } = useAuth()
  const navigate = useNavigate()

  const [account, setAccount] = useState<UserAccount | null>(null)
  const [invites, setInvites] = useState<InviteLink[]>([])
  const [catalog, setCatalog] = useState<Exercise[]>([])
  const [preferencesSaving, setPreferencesSaving] = useState(false)
  const [preferencesError, setPreferencesError] = useState<string | null>(null)

  // Change password form
  const [pwOpen, setPwOpen] = useState(false)
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null)

  // Settings form (local copy, saved through the settings context).
  // null until persisted settings have loaded, so NumberInputs mount with
  // the persisted values (they keep local text state from mount).
  const [form, setForm] = useState<Settings | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSaved, setSettingsSaved] = useState(false)

  // Export
  const [scope, setScope] = useState<'range' | 'all'>('range')
  const [from, setFrom] = useState(() => daysAgoISO(90, now)) // default: last 3 months
  const [to, setTo] = useState(() => toISODate(now))
  const [exportError, setExportError] = useState<string | null>(null)

  // Local backup / restore
  const jsonFileRef = useRef<HTMLInputElement>(null)
  const csvFileRef = useRef<HTMLInputElement>(null)
  const jsonModeRef = useRef<GuestRestoreMode>('merge')
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string
    text: string
    snapshot: GuestDataSnapshot
    mode: GuestRestoreMode
  } | null>(null)
  const [transferBusy, setTransferBusy] = useState(false)
  const [transferMessage, setTransferMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  )

  // Invites
  const [newInviteLink, setNewInviteLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let live = true

    // Settings and account data are independent: an admin-only invite failure
    // must never prevent a member's settings from loading.
    api.getSettings()
      .then((s) => {
        if (live) setForm(s)
      })
      .catch((err: unknown) => {
        if (live) {
          setSettingsError(err instanceof Error ? err.message : 'Could not load settings.')
        }
      })

    api.listExercises()
      .then((exercises) => {
        if (live) setCatalog(exercises)
      })
      .catch(() => {
        // The rest of Me remains usable if the catalog cannot be loaded.
      })

    api.getAccount()
      .then((acc) => {
        if (!live) return
        setAccount(acc)
        if (!acc.is_admin) return
        api.listInvites()
          .then((inv) => {
            if (live) setInvites(inv)
          })
          .catch(() => {
            // Invites are optional here; account and settings remain usable.
          })
      })
      .catch(() => {
        // Account details are independent of the settings form as well.
      })

    return () => {
      live = false
    }
  }, [])

  const patchForm = (p: Partial<Settings>) => {
    setForm((f) => (f ? { ...f, ...p } : f))
    setSettingsSaved(false)
    setSettingsError(null)
  }

  const handleChangePassword = async () => {
    if (newPw.length < 10) {
      setPwMessage({ ok: false, text: 'New password must be at least 10 characters.' })
      return
    }
    await api.changePassword(currentPw, newPw)
    setPwMessage({ ok: true, text: 'Password updated.' })
    setCurrentPw('')
    setNewPw('')
    setPwOpen(false)
  }

  const handleSaveSettings = async () => {
    if (!form) return
    setSettingsError(null)
    setSettingsSaved(false)
    try {
      await saveSettings(form)
      setSettingsSaved(true)
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : 'Could not save settings.')
    }
  }

  const updatePreferences = async (next: Exercise[]) => {
    if (next.length > MAX_PREFERRED_EXERCISES) {
      setPreferencesError(`You can choose up to ${MAX_PREFERRED_EXERCISES} preferred exercises.`)
      return
    }
    setPreferencesSaving(true)
    setPreferencesError(null)
    try {
      await savePreferredExercises(next)
    } catch (error) {
      setPreferencesError(
        error instanceof Error ? error.message : 'Could not save preferred exercises.',
      )
    } finally {
      setPreferencesSaving(false)
    }
  }

  const handleAddPreferred = (exercise: Exercise) => {
    if (preferredExercises.length >= MAX_PREFERRED_EXERCISES) return
    const exists = preferredExercises.some(
      (item) => item.id === exercise.id || item.name === exercise.name,
    )
    if (!exists) void updatePreferences([...preferredExercises, exercise])
  }

  const handleRemovePreferred = (exerciseId: string) => {
    void updatePreferences(preferredExercises.filter((item) => item.id !== exerciseId))
  }

  const handleMovePreferred = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= preferredExercises.length) return
    const next = [...preferredExercises]
    const moved = next[index]
    next[index] = next[target]
    next[target] = moved
    void updatePreferences(next)
  }

  const handleCreateInvite = async () => {
    const inv = await api.createInvite()
    setInvites((prev) => [...prev, inv])
    setNewInviteLink(`${window.location.origin}/register/${inv.token}`)
    setCopied(false)
  }

  const copyInviteLink = async () => {
    if (!newInviteLink) return
    try {
      await navigator.clipboard.writeText(newInviteLink)
      setCopied(true)
    } catch {
      // Clipboard unavailable (e.g. non-secure context); the link stays selectable.
    }
  }

  const handleExport = async () => {
    setExportError(null)
    try {
      await api.exportCsv(
        scope,
        scope === 'range' ? from : undefined,
        scope === 'range' ? to : undefined,
      )
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Could not export data.')
    }
  }

  const handleExportJson = async () => {
    setTransferBusy(true)
    setTransferMessage(null)
    try {
      await api.exportJsonBackup()
      setTransferMessage({ ok: true, text: 'JSON backup downloaded.' })
    } catch (error) {
      setTransferMessage({ ok: false, text: transferErrorMessage(error) })
    } finally {
      setTransferBusy(false)
    }
  }

  const chooseJsonRestore = (mode: GuestRestoreMode) => {
    jsonModeRef.current = mode
    setTransferMessage(null)
    jsonFileRef.current?.click()
  }

  const handleJsonFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setTransferBusy(true)
    setTransferMessage(null)
    try {
      const text = await file.text()
      const snapshot = api.parseJsonBackup(text)
      setPendingRestore({ fileName: file.name, text, snapshot, mode: jsonModeRef.current })
    } catch (error) {
      setTransferMessage({ ok: false, text: transferErrorMessage(error) })
    } finally {
      setTransferBusy(false)
    }
  }

  const handleCsvFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setTransferBusy(true)
    setTransferMessage(null)
    try {
      const text = await file.text()
      const firstLine = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/, 1)[0]
      const legacyWorkout =
        firstLine === LEGACY_CSV_EXPORT_HEADER && /(?:\r\n|\r|\n)workout,/.test(text)
      if (legacyWorkout) {
        const confirmed = window.confirm(
          'This legacy CSV has no workout or exercise-block IDs. Sessions with the same date and workout name will be grouped, identical duplicate rows collapsed, and existing date/name duplicates skipped. Continue with import?',
        )
        if (!confirmed) {
          setTransferMessage({ ok: true, text: 'Import cancelled; no data changed.' })
          return
        }
      }
      const result = legacyWorkout
        ? await api.importCsv(text, { allowLegacy: true })
        : await api.importCsv(text)
      setTransferMessage({ ok: true, text: restoreResultMessage(result, 'merge') })
    } catch (error) {
      setTransferMessage({ ok: false, text: transferErrorMessage(error) })
    } finally {
      setTransferBusy(false)
    }
  }

  const confirmRestore = async () => {
    if (!pendingRestore) return
    setTransferBusy(true)
    setTransferMessage(null)
    try {
      const result = await api.restoreJsonBackup(pendingRestore.text, pendingRestore.mode)
      const mode = pendingRestore.mode
      setPendingRestore(null)
      setTransferMessage({ ok: true, text: restoreResultMessage(result, mode) })
      try {
        const restoredSettings = await reloadSettings()
        setForm(restoredSettings)
        reloadPreferredExercises()
      } catch {
        setTransferMessage({
          ok: false,
          text: 'Data was restored, but the screen could not refresh. Reload the app to continue.',
        })
      }
    } catch (error) {
      setTransferMessage({ ok: false, text: transferErrorMessage(error) })
    } finally {
      setTransferBusy(false)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const pillButtonClass = (active: boolean) =>
    cn(
      'inline-flex h-9 items-center rounded-full border px-4 text-sm transition-colors',
      active
        ? 'border-teal-500 bg-teal-500/15 text-teal-300'
        : 'border-slate-700 bg-[#16243f] text-slate-300 hover:bg-slate-800',
    )

  const preferenceLimitReached = preferredExercises.length >= MAX_PREFERRED_EXERCISES
  const availableExercises = catalog.filter(
    (exercise) =>
      !preferredExercises.some(
        (item) => item.id === exercise.id || item.name === exercise.name,
      ),
  )

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-100">Me</h1>

      <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4">
          <h2 className="font-medium text-slate-100">Account</h2>
        </div>
        {isGuest || staticMode ? (
          <div className="space-y-2 px-4">
            <Badge variant="secondary" className="bg-[#16243f] text-slate-300">
              {staticMode ? 'Local-only mode' : 'Guest mode'}
            </Badge>
            <p className="text-sm text-slate-400">
              {staticMode
                ? 'Your data stays in this browser on this device. Use JSON backup to move it; there is no account or automatic sync.'
                : 'Your data is stored in this browser only and is not synced to an account.'}
            </p>
            {!staticMode && (
              <Button
                type="button"
                size="sm"
                onClick={() => navigate('/login')}
                className="h-8 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
              >
                Log in or create account
              </Button>
            )}
          </div>
        ) : (
          <>
            {account && (
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 px-4 text-sm">
                <dt className="text-slate-500">Email</dt>
                <dd className="text-slate-100">{account.email}</dd>
                <dt className="text-slate-500">Name</dt>
                <dd className="text-slate-100">{account.display_name}</dd>
                <dt className="text-slate-500">Role</dt>
                <dd>
                  {account.is_admin ? (
                    <Badge className="bg-teal-500/15 text-teal-300">Admin</Badge>
                  ) : (
                    <Badge variant="secondary" className="bg-[#16243f] text-slate-400">
                      Member
                    </Badge>
                  )}
                </dd>
              </dl>
            )}
            <div className="px-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setPwOpen((o) => !o)
                  setPwMessage(null)
                }}
                className={cn(
                  pwOpen
                    ? 'border-slate-700 bg-[#16243f] text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    : 'border-teal-500/60 bg-teal-500/5 text-teal-300 hover:bg-teal-500/10 hover:text-teal-200',
                )}
              >
                {pwOpen ? 'Cancel' : 'Change password'}
              </Button>
              {pwOpen && (
                <div className="mt-2 space-y-2">
                  <Input
                    type="password"
                    aria-label="Current password"
                    placeholder="Current password"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    className="h-9 border-slate-700 bg-[#16243f] text-slate-100"
                  />
                  <Input
                    type="password"
                    aria-label="New password"
                    placeholder="New password (min 10 characters)"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="h-9 border-slate-700 bg-[#16243f] text-slate-100"
                  />
                  <Button
                    type="button"
                    onClick={handleChangePassword}
                    className="h-9 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
                  >
                    Update password
                  </Button>
                </div>
              )}
              {pwMessage && (
                <p
                  className={cn(
                    'mt-2 text-sm',
                    pwMessage.ok ? 'text-emerald-400' : 'text-rose-400',
                  )}
                >
                  {pwMessage.text}
                </p>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                className="mt-1 text-rose-300 hover:bg-rose-500/10 hover:text-rose-200"
              >
                Log out
              </Button>
            </div>
          </>
        )}
      </Card>

      <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium text-slate-100">Preferred exercises</h2>
            {preferencesStatus === 'ready' && (
              <span data-testid="preference-count" className="text-xs text-slate-500">
                {preferredExercises.length}/{MAX_PREFERRED_EXERCISES}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Shown first in the exercise menu. Add up to {MAX_PREFERRED_EXERCISES}; changes save
            automatically.
          </p>
        </div>
        {preferencesStatus === 'loading' ? (
          <p role="status" className="px-4 text-sm text-slate-500">
            Loading preferred exercises…
          </p>
        ) : preferencesStatus === 'error' ? (
          <div role="alert" className="space-y-2 px-4 text-sm text-rose-400">
            <p>{preferencesLoadError ?? 'Could not load preferred exercises.'}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPreferencesError(null)
                reloadPreferredExercises()
              }}
              className="border-rose-400/50 text-rose-300 hover:bg-rose-500/10"
            >
              Retry
            </Button>
          </div>
        ) : (
          <>
        {preferenceLimitReached ? (
          <p role="status" className="px-4 text-sm text-amber-300">
            Maximum of {MAX_PREFERRED_EXERCISES} reached. Remove one to add another.
          </p>
        ) : (
          <fieldset disabled={preferencesSaving} className="px-4 disabled:opacity-60">
            <Label htmlFor="preferred-exercise-search" className="text-xs text-slate-400">
              Add preferred exercise
            </Label>
            <div className="mt-1.5">
              <ExercisePicker
                id="preferred-exercise-search"
                exercises={availableExercises}
                onPick={handleAddPreferred}
              />
            </div>
          </fieldset>
        )}
        {preferencesError && (
          <p role="alert" className="px-4 text-sm text-rose-400">
            {preferencesError}
          </p>
        )}
        {preferredExercises.length === 0 ? (
          <p className="px-4 text-sm text-slate-500">
            No preferred exercises yet. Add one above.
          </p>
        ) : (
          <ol aria-label="Preferred exercises" className="space-y-2 px-4">
            {preferredExercises.map((exercise, index) => (
              <li
                key={exercise.id}
                className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#16243f] px-2 py-1.5"
              >
                <span className="w-6 shrink-0 text-center text-xs text-slate-500">
                  {index + 1}.
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-100">
                  {exercise.name}
                </span>
                <button
                  type="button"
                  aria-label={`Move ${exercise.name} up`}
                  disabled={preferencesSaving || index === 0}
                  onClick={() => handleMovePreferred(index, -1)}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-30"
                >
                  <ArrowUp className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${exercise.name} down`}
                  disabled={preferencesSaving || index === preferredExercises.length - 1}
                  onClick={() => handleMovePreferred(index, 1)}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-30"
                >
                  <ArrowDown className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${exercise.name} from preferred exercises`}
                  disabled={preferencesSaving}
                  onClick={() => handleRemovePreferred(exercise.id)}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-30"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ol>
        )}
        {preferencesSaving && (
          <p role="status" className="px-4 text-xs text-slate-500">
            Saving…
          </p>
        )}
          </>
        )}
      </Card>

      {!staticMode && !isGuest && account?.is_admin && (
        <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
          <div className="flex items-center justify-between px-4">
            <h2 className="font-medium text-slate-100">Invites</h2>
            <Button
              type="button"
              size="sm"
              onClick={handleCreateInvite}
              className="h-8 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
            >
              Create invite
            </Button>
          </div>
          {newInviteLink && (
            <div className="flex gap-2 px-4">
              <Input
                readOnly
                aria-label="New invite link"
                value={newInviteLink}
                className="h-9 border-slate-700 bg-[#16243f] font-mono text-xs text-slate-300"
              />
              <Button type="button" variant="outline" size="sm" onClick={copyInviteLink} className="h-9 border-slate-700 bg-[#16243f] text-slate-200">
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          )}
          <ul className="px-4 text-sm">
            {invites.map((inv) => {
              const status = inviteStatus(inv, now)
              return (
                <li
                  key={inv.id}
                  className="flex items-center justify-between gap-2 border-b border-slate-800 py-1.5 last:border-0"
                >
                  <span className="truncate font-mono text-xs text-slate-400">{inv.token}</span>
                  <Badge variant="secondary" className={cn('bg-[#16243f]', STATUS_CLASS[status])}>
                    {status}
                  </Badge>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4">
          <h2 className="font-medium text-slate-100">Settings</h2>
        </div>
        {form === null ? (
          <p
            className={`px-4 pb-2 text-sm ${settingsError ? 'text-rose-400' : 'text-slate-500'}`}
            role={settingsError ? 'alert' : undefined}
          >
            {settingsError ?? 'Loading…'}
          </p>
        ) : (
          <div className="space-y-3 px-4">
            <div>
              <span className="text-xs text-slate-400">Units</span>
              <div className="mt-1.5 flex gap-2" role="group" aria-label="Units">
                {(['kg', 'lbs'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={form.units === u}
                    onClick={() => patchForm({ units: u })}
                    className={pillButtonClass(form.units === u)}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="default-rest" className="text-xs text-slate-400">
                  Default rest (s)
                </Label>
                <NumberInput
                  id="default-rest"
                  label="Default rest (s)"
                  value={form.defaultRestS}
                  emptyValue={0}
                  onCommit={(n) => patchForm({ defaultRestS: n ?? 0 })}
                  className="px-2.5 text-left"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="weekly-goal" className="text-xs text-slate-400">
                  Weekly session goal
                </Label>
                <NumberInput
                  id="weekly-goal"
                  label="Weekly session goal"
                  value={form.weeklyGoal}
                  emptyValue={0}
                  onCommit={(n) => patchForm({ weeklyGoal: n ?? 0 })}
                  className="px-2.5 text-left"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button
                type="button"
                onClick={handleSaveSettings}
                className="h-9 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
              >
                Save settings
              </Button>
              {settingsSaved && <span className="text-sm text-emerald-400">✓ Saved</span>}
            </div>
            {settingsError && (
              <p role="alert" className="text-sm text-rose-400">
                {settingsError}
              </p>
            )}
            <p className="text-xs text-slate-500">
              Default rest is used by the Log screen; unit conversion across screens is not
              applied yet.
            </p>
          </div>
        )}
      </Card>

      {(isGuest || staticMode) && (
        <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
          <div className="px-4">
            <h2 className="font-medium text-slate-100">Backup &amp; restore</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Move local data between devices manually. JSON is the full-fidelity backup.
            </p>
          </div>
          <div className="space-y-3 px-4">
            <input
              ref={jsonFileRef}
              type="file"
              accept="application/json,.json"
              aria-label="JSON backup file"
              className="hidden"
              onChange={(event) => void handleJsonFile(event)}
            />
            <input
              ref={csvFileRef}
              type="file"
              accept="text/csv,.csv"
              aria-label="CSV import file"
              className="hidden"
              onChange={(event) => void handleCsvFile(event)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={transferBusy}
                onClick={() => void handleExportJson()}
                className="bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
              >
                ⬇ Download JSON backup
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={transferBusy}
                onClick={() => csvFileRef.current?.click()}
                className="border-slate-700 bg-[#16243f] text-slate-200 hover:bg-slate-800"
              >
                Import CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={transferBusy}
                onClick={() => chooseJsonRestore('merge')}
                className="border-slate-700 bg-[#16243f] text-slate-200 hover:bg-slate-800"
              >
                Merge JSON
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={transferBusy}
                onClick={() => chooseJsonRestore('replace')}
                className="border-rose-400/50 bg-rose-500/5 text-rose-300 hover:bg-rose-500/10"
              >
                Replace from JSON
              </Button>
            </div>
            <p className="text-xs text-slate-500">
              Merge keeps existing records and skips duplicates. CSV imports workouts and
              check-ins only; use JSON for settings and preferred exercises.
            </p>
            {transferBusy && !pendingRestore && (
              <p role="status" className="text-sm text-slate-500">
                Processing…
              </p>
            )}
            {transferMessage && !pendingRestore && (
              <p
                role={transferMessage.ok ? 'status' : 'alert'}
                className={cn(
                  'text-sm',
                  transferMessage.ok ? 'text-emerald-400' : 'text-rose-400',
                )}
              >
                {transferMessage.text}
              </p>
            )}
          </div>
        </Card>
      )}

      <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4">
          <h2 className="font-medium text-slate-100">Export data</h2>
        </div>
        <div className="space-y-3 px-4">
          <div className="flex gap-2" role="group" aria-label="Export scope">
            <button
              type="button"
              aria-pressed={scope === 'range'}
              onClick={() => setScope('range')}
              className={pillButtonClass(scope === 'range')}
            >
              Custom range
            </button>
            <button
              type="button"
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
              className={pillButtonClass(scope === 'all')}
            >
              Everything
            </button>
          </div>
          {scope === 'range' && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                From
                <Input
                  type="date"
                  aria-label="Export from"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="h-9 border-slate-700 bg-[#16243f] text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                To
                <Input
                  type="date"
                  aria-label="Export to"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="h-9 border-slate-700 bg-[#16243f] text-slate-100"
                />
              </label>
            </div>
          )}
          <div>
            <Button
              type="button"
              onClick={handleExport}
              className="h-9 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
            >
              ⬇ Export CSV
            </Button>
          </div>
          {exportError && (
            <p role="alert" className="text-sm text-rose-400">
              {exportError}
            </p>
          )}
        </div>
      </Card>

      <Dialog
        open={pendingRestore !== null}
        onOpenChange={(open) => {
          if (!open && !transferBusy) setPendingRestore(null)
        }}
      >
        <DialogContent
          showCloseButton={!transferBusy}
          className="border-slate-800 bg-[#0f1b33] text-slate-100 ring-slate-800"
        >
          <DialogHeader>
            <DialogTitle>
              {pendingRestore?.mode === 'replace' ? 'Replace all local data?' : 'Merge this backup?'}
            </DialogTitle>
            <DialogDescription className="text-slate-400">
              {pendingRestore?.mode === 'replace'
                ? 'This atomically replaces local workouts, check-ins, settings, and preferences. Records absent from the file will be removed.'
                : 'Existing workout IDs and check-in dates are kept. Missing records, settings, and preferences are imported without overwriting your current data.'}
            </DialogDescription>
          </DialogHeader>
          {pendingRestore && (
            <div className="rounded-lg border border-slate-800 bg-[#16243f] p-3 text-sm text-slate-300">
              <p className="truncate font-medium">{pendingRestore.fileName}</p>
              <p className="mt-1 text-xs text-slate-400">
                {pendingRestore.snapshot.workouts.length} workouts ·{' '}
                {pendingRestore.snapshot.dailyMetrics.length} check-ins ·{' '}
                {pendingRestore.snapshot.preferredExerciseNames.length} preferred exercises
              </p>
            </div>
          )}
          {pendingRestore && transferMessage && !transferMessage.ok && (
            <p role="alert" className="text-sm text-rose-400">
              {transferMessage.text}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={transferBusy}
              onClick={() => setPendingRestore(null)}
              className="border-slate-700 bg-[#16243f] text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={transferBusy}
              onClick={() => void confirmRestore()}
              className={cn(
                pendingRestore?.mode === 'replace'
                  ? 'bg-rose-500 font-semibold text-white hover:bg-rose-400'
                  : 'bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400',
              )}
            >
              {transferBusy
                ? 'Restoring…'
                : pendingRestore?.mode === 'replace'
                  ? 'Replace everything'
                  : 'Merge backup'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
