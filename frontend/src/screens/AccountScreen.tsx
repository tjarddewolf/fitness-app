import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { NumberInput } from '@/components/NumberInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import * as api from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { daysAgoISO } from '@/lib/progress'
import { useSettings } from '@/lib/settings-context'
import type { InviteLink, Settings, UserAccount } from '@/lib/types'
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

export function AccountScreen() {
  // Fixed at mount (lazy initializers keep render pure).
  const [now] = useState(() => new Date())
  const { saveSettings } = useSettings()
  const { isGuest, logout } = useAuth()
  const navigate = useNavigate()

  const [account, setAccount] = useState<UserAccount | null>(null)
  const [invites, setInvites] = useState<InviteLink[]>([])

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
    await saveSettings(form)
    setSettingsSaved(true)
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
    await api.exportCsv(
      scope,
      scope === 'range' ? from : undefined,
      scope === 'range' ? to : undefined,
    )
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

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-100">Me</h1>

      <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4">
          <h2 className="font-medium text-slate-100">Account</h2>
        </div>
        {isGuest ? (
          <div className="space-y-2 px-4">
            <Badge variant="secondary" className="bg-[#16243f] text-slate-300">
              Guest mode
            </Badge>
            <p className="text-sm text-slate-400">
              Your data is stored in this browser only and is not synced to an account.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => navigate('/login')}
              className="h-8 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
            >
              Log in or create account
            </Button>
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
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPwOpen((o) => !o)
                  setPwMessage(null)
                }}
                className="text-slate-400 hover:text-slate-200"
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
                className="mt-1 text-slate-400 hover:text-slate-200"
              >
                Log out
              </Button>
            </div>
          </>
        )}
      </Card>

      {!isGuest && account?.is_admin && (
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
            <p className="text-xs text-slate-500">
              Default rest is used by the Log screen; unit conversion across screens is not
              applied yet.
            </p>
          </div>
        )}
      </Card>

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
        </div>
      </Card>
    </div>
  )
}
