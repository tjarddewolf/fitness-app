import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { NumberInput } from '@/components/NumberInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import * as api from '@/lib/api'
import type { DailyMetric, HistoryWorkout } from '@/lib/types'
import { cn } from '@/lib/utils'
import { toISODate } from '@/lib/workout-utils'

/**
 * Recovery scale (DESIGN.md §4.3): emojis left→right happy→unhappy, values 1–5
 * in the same left-to-right order — 1 = 😄 best … 5 = 😖 worst.
 * Flip this array if you'd rather have 5 = best.
 */
const RECOVERY_OPTIONS = [
  { value: 1, emoji: '😄', label: 'Great' },
  { value: 2, emoji: '🙂', label: 'Good' },
  { value: 3, emoji: '😐', label: 'Okay' },
  { value: 4, emoji: '😕', label: 'Bad' },
  { value: 5, emoji: '😖', label: 'Awful' },
] as const

export function DailyScreen() {
  // Fixed at mount (lazy initializer keeps render pure; no midnight rollover mid-session).
  const [today] = useState(() => toISODate(new Date()))
  const [metric, setMetric] = useState<DailyMetric>({
    date: today,
    bodyweight_kg: null,
    sleep_h: null,
    calories: null,
    protein_g: null,
    recovery: null,
    notes: '',
  })
  const [loaded, setLoaded] = useState(false)
  const [workouts, setWorkouts] = useState<HistoryWorkout[] | null>(null)
  const [workoutsError, setWorkoutsError] = useState<string | null>(null)
  const [workoutsRetryKey, setWorkoutsRetryKey] = useState(0)
  const linkedDateRef = useRef<string | null>(null)
  const workoutRequestRef = useRef(0)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.getDailyMetric(today).then((existing) => {
      if (!live) return
      // One entry per day: prefill today's card if a check-in already exists.
      if (existing) setMetric(existing)
      setLoaded(true)
    })
    return () => {
      live = false
    }
  }, [today])

  useEffect(() => {
    let live = true
    const requestId = ++workoutRequestRef.current
    api.listWorkouts({ from: today, to: today })
      .then((items) => {
        if (!live || workoutRequestRef.current !== requestId) return
        setWorkouts(
          items.map((workout) =>
            linkedDateRef.current === today
              ? { ...workout, dailyMetricId: today }
              : workout,
          ),
        )
        setWorkoutsError(null)
      })
      .catch((error: unknown) => {
        if (!live || workoutRequestRef.current !== requestId) return
        setWorkouts(null)
        setWorkoutsError(error instanceof Error ? error.message : 'Could not load workouts.')
      })
    return () => {
      live = false
      workoutRequestRef.current += 1
    }
  }, [today, workoutsRetryKey])

  const patch = (p: Partial<DailyMetric>) => {
    setMetric((m) => ({ ...m, ...p }))
    setSaved(false)
    setSaveError(null)
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await api.saveDailyMetric(metric)
      linkedDateRef.current = metric.date
      const requestId = ++workoutRequestRef.current
      setSaved(true)
      try {
        const items = await api.listWorkouts({ from: today, to: today })
        if (workoutRequestRef.current === requestId) {
          setWorkouts(
            items.map((workout) => ({ ...workout, dailyMetricId: metric.date })),
          )
          setWorkoutsError(null)
        }
      } catch {
        if (workoutRequestRef.current === requestId) {
          setWorkoutsError('Check-in saved, but workouts could not be refreshed.')
        }
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the check-in.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Daily check-in</h1>
        <p className="text-sm text-slate-500">{today}</p>
      </div>

      {!loaded ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <Card className="gap-4 border-slate-800 bg-[#0f1b33] ring-slate-800">
          <div className="grid grid-cols-2 gap-3 px-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bodyweight" className="text-xs text-slate-400">
                Bodyweight (kg)
              </Label>
              <NumberInput
                id="bodyweight"
                label="Bodyweight (kg)"
                inputMode="decimal"
                value={metric.bodyweight_kg}
                emptyValue={null}
                onCommit={(n) => patch({ bodyweight_kg: n })}
                className="px-2.5 text-left"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sleep" className="text-xs text-slate-400">
                Sleep (h)
              </Label>
              <NumberInput
                id="sleep"
                label="Sleep (h)"
                inputMode="decimal"
                value={metric.sleep_h}
                emptyValue={null}
                onCommit={(n) => patch({ sleep_h: n })}
                className="px-2.5 text-left"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="calories" className="text-xs text-slate-400">
                Calories
              </Label>
              <NumberInput
                id="calories"
                label="Calories"
                value={metric.calories}
                emptyValue={null}
                onCommit={(n) => patch({ calories: n })}
                className="px-2.5 text-left"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="protein" className="text-xs text-slate-400">
                Protein (g)
              </Label>
              <NumberInput
                id="protein"
                label="Protein (g)"
                value={metric.protein_g}
                emptyValue={null}
                onCommit={(n) => patch({ protein_g: n })}
                className="px-2.5 text-left"
              />
            </div>
          </div>

          <div className="px-4">
            <span className="text-xs text-slate-400">Recovery</span>
            <div className="mt-1.5 flex gap-2" role="group" aria-label="Recovery">
              {RECOVERY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-label={`Recovery: ${opt.label}`}
                  aria-pressed={metric.recovery === opt.value}
                  title={opt.label}
                  onClick={() => patch({ recovery: opt.value })}
                  className={cn(
                    'inline-flex h-12 w-12 items-center justify-center rounded-xl border text-2xl transition-colors',
                    metric.recovery === opt.value
                      ? 'border-teal-500 bg-teal-500/15'
                      : 'border-slate-700 bg-[#16243f] hover:bg-slate-800',
                  )}
                >
                  <span aria-hidden>{opt.emoji}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="px-4">
            <Label htmlFor="daily-notes" className="text-xs text-slate-400">
              Notes
            </Label>
            <Textarea
              id="daily-notes"
              aria-label="Notes"
              value={metric.notes}
              onChange={(e) => patch({ notes: e.target.value })}
              placeholder="How did today go?"
              className="mt-1.5 min-h-20 border-slate-700 bg-[#16243f] text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center gap-3 px-4 pb-1">
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="h-10 flex-1 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
            >
              {saving ? 'Saving…' : 'Save check-in'}
            </Button>
            {saved && <span className="text-sm text-emerald-400">✓ Saved</span>}
          </div>
          {saveError && (
            <p role="alert" className="px-4 pb-2 text-sm text-rose-400">
              {saveError}
            </p>
          )}
        </Card>
      )}

      <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
        <div className="px-4">
          <h2 className="font-medium text-slate-100">Workouts on this day</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Same-day workouts link to this check-in when it is saved.
          </p>
        </div>
        {workoutsError ? (
          <div role="alert" className="space-y-2 px-4 pb-2 text-sm text-rose-400">
            <p>{workoutsError}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setWorkoutsError(null)
                setWorkouts(null)
                setWorkoutsRetryKey((key) => key + 1)
              }}
              className="border-rose-400/50 text-rose-300 hover:bg-rose-500/10"
            >
              Retry
            </Button>
          </div>
        ) : workouts === null ? (
          <p className="px-4 pb-2 text-sm text-slate-500">Loading workouts…</p>
        ) : workouts.length === 0 ? (
          <p className="px-4 pb-2 text-sm text-slate-500">No workouts logged on this day.</p>
        ) : (
          <ul className="space-y-2 px-4 pb-2">
            {workouts.map((workout) => (
              <li
                key={workout.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-[#16243f] px-3 py-2"
              >
                <Link
                  to="/history"
                  className="min-w-0 flex-1 text-sm font-medium text-teal-300 hover:text-teal-200"
                >
                  <span className="block truncate">{workout.name}</span>
                  <span className="block truncate text-xs font-normal text-slate-500">
                    {workout.exercises.map((entry) => entry.exercise.name).join(', ')}
                  </span>
                </Link>
                {workout.dailyMetricId ? (
                  <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-300">
                    ✓ Check-in linked
                  </Badge>
                ) : (
                  <span className="text-xs text-slate-500">Save check-in to link</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
