import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import * as api from '@/lib/api'
import { useAuth } from '@/lib/auth'

export function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { login, continueAsGuest } = useAuth()
  const navigate = useNavigate()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const token = await api.login(email, password)
      login(token)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  const guest = () => {
    continueAsGuest()
    navigate('/')
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <Card className="gap-4 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4 text-center">
          <span className="text-2xl font-bold tracking-tight">
            <span className="text-slate-100">Fit</span>
            <span className="text-teal-400">boii</span>
          </span>
          <h1 className="mt-2 text-lg font-semibold text-slate-100">Log in</h1>
        </div>
        <form onSubmit={submit} className="space-y-3 px-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="login-email" className="text-xs text-slate-400">
              Email
            </Label>
            <Input
              id="login-email"
              type="email"
              aria-label="Email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 border-slate-700 bg-[#16243f] text-slate-100"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="login-password" className="text-xs text-slate-400">
              Password
            </Label>
            <Input
              id="login-password"
              type="password"
              aria-label="Password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 border-slate-700 bg-[#16243f] text-slate-100"
            />
          </div>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button
            type="submit"
            disabled={busy}
            className="h-10 w-full bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
          >
            {busy ? 'Logging in…' : 'Log in'}
          </Button>
        </form>
        <div className="px-4 pb-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-800" />
            or
            <span className="h-px flex-1 bg-slate-800" />
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={guest}
            className="mt-3 h-10 w-full border-slate-700 bg-[#16243f] text-slate-200 hover:bg-slate-800 hover:text-slate-100"
          >
            Continue as guest
          </Button>
          <p className="mt-2 text-center text-xs text-slate-500">
            Guest data stays in this browser only. Sign-up is invite-only — ask an admin for a
            link.
          </p>
        </div>
      </Card>
    </div>
  )
}
