import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import * as api from '@/lib/api'
import { useAuth } from '@/lib/auth'

export function RegisterScreen() {
  const { token = '' } = useParams()
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const newToken = await api.register(token, email, displayName, password)
      login(newToken)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <Card className="gap-4 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4 text-center">
          <span className="text-2xl font-bold tracking-tight">
            <span className="text-slate-100">Fit</span>
            <span className="text-teal-400">boii</span>
          </span>
          <h1 className="mt-2 text-lg font-semibold text-slate-100">Create account</h1>
        </div>
        <form onSubmit={submit} className="space-y-3 px-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="register-email" className="text-xs text-slate-400">
              Email
            </Label>
            <Input
              id="register-email"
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
            <Label htmlFor="register-name" className="text-xs text-slate-400">
              Display name
            </Label>
            <Input
              id="register-name"
              aria-label="Display name"
              autoComplete="name"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="h-10 border-slate-700 bg-[#16243f] text-slate-100"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="register-password" className="text-xs text-slate-400">
              Password
            </Label>
            <Input
              id="register-password"
              type="password"
              aria-label="Password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 border-slate-700 bg-[#16243f] text-slate-100"
            />
            <p className="text-xs text-slate-500">At least 10 characters.</p>
          </div>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button
            type="submit"
            disabled={busy}
            className="h-10 w-full bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
          >
            {busy ? 'Creating…' : 'Create account'}
          </Button>
        </form>
        <p className="px-4 pb-1 text-center text-xs text-slate-500">
          Already have an account?{' '}
          <Link to="/login" className="text-teal-400 hover:text-teal-300">
            Log in
          </Link>
        </p>
      </Card>
    </div>
  )
}
