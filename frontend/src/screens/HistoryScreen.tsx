import { useEffect, useState } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import { ExerciseBlock } from '@/components/ExerciseBlock'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import * as api from '@/lib/api'
import { downloadCsv, workoutsToCsv } from '@/lib/csv'
import type { HistoryWorkout } from '@/lib/types'
import { cn } from '@/lib/utils'
import {
  formatKg,
  historyWorkoutStats,
  toISODate,
  toReadOnlyWorkoutExercise,
} from '@/lib/workout-utils'

type Preset = '1w' | '1m' | '3m' | 'all'

const PRESET_DAYS: Record<Exclude<Preset, 'all'>, number> = { '1w': 7, '1m': 30, '3m': 90 }

export function HistoryScreen() {
  const [workouts, setWorkouts] = useState<HistoryWorkout[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [preset, setPreset] = useState<Preset | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<HistoryWorkout | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.listWorkouts().then((ws) => {
      if (!live) return
      const sorted = [...ws].sort((a, b) => b.date.localeCompare(a.date))
      setWorkouts(sorted)
      // Most recent workout expanded by default (DESIGN.md §4.2).
      setExpandedId(sorted[0]?.id ?? null)
    })
    return () => {
      live = false
    }
  }, [])

  // §7.8: from/to move to the API query; client-side filtering until then.
  const filtered = workouts.filter((w) => (!from || w.date >= from) && (!to || w.date <= to))

  const applyPreset = (p: Preset) => {
    setPreset(p)
    if (p === 'all') {
      setFrom('')
      setTo('')
      return
    }
    const fromDate = new Date()
    fromDate.setDate(fromDate.getDate() - PRESET_DAYS[p])
    setFrom(toISODate(fromDate))
    setTo(toISODate(new Date()))
  }

  const exportCsv = () => {
    downloadCsv('fitboii-history.csv', workoutsToCsv(filtered))
  }

  const closeDelete = () => {
    if (deleting) return
    setDeleteTarget(null)
    setDeleteError(null)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.deleteWorkout(deleteTarget.id)
      setWorkouts((current) => current.filter((workout) => workout.id !== deleteTarget.id))
      setExpandedId((current) => (current === deleteTarget.id ? null : current))
      setDeleteTarget(null)
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete workout.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          From
          <Input
            type="date"
            aria-label="From date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              setPreset(null)
            }}
            className="h-9 border-slate-700 bg-[#16243f] text-slate-100"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          To
          <Input
            type="date"
            aria-label="To date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value)
              setPreset(null)
            }}
            className="h-9 border-slate-700 bg-[#16243f] text-slate-100"
          />
        </label>
        <div className="flex gap-1">
          {(['1w', '1m', '3m', 'all'] as Preset[]).map((p) => (
            <Button
              key={p}
              type="button"
              size="sm"
              variant={preset === p ? 'default' : 'outline'}
              onClick={() => applyPreset(p)}
              className={cn(
                'h-9',
                preset !== p &&
                  'border-slate-700 bg-[#16243f] text-slate-300 hover:bg-slate-800 hover:text-slate-100',
              )}
            >
              {p === 'all' ? 'All' : p}
            </Button>
          ))}
        </div>
        <Button
          type="button"
          size="sm"
          onClick={exportCsv}
          className="ml-auto h-9 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
        >
          ⬇ Export
        </Button>
      </div>

      {filtered.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-800 px-4 py-8 text-center text-sm text-slate-500">
          No workouts in this range.
        </p>
      )}

      <ul className="space-y-3">
        {filtered.map((w) => {
          const stats = historyWorkoutStats(w)
          const expanded = expandedId === w.id
          const names = w.exercises.map((e) => e.exercise.name)
          const summary =
            names.length <= 3
              ? names.join(', ')
              : `${names.slice(0, 3).join(', ')} +${names.length - 3} more`
          return (
            <li key={w.id}>
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0f1b33]">
                <div className="flex items-stretch">
                  <button
                    type="button"
                    data-testid={`workout-row-${w.id}`}
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : w.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-[#16243f]/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium text-slate-100">{w.name}</span>
                        <Badge variant="secondary" className="bg-[#16243f] text-slate-400">
                          {stats.sets} sets
                        </Badge>
                        {w.dailyMetricId && (
                          <Badge
                            variant="secondary"
                            className="bg-emerald-500/10 text-emerald-300"
                            title="Linked to a daily check-in"
                          >
                            ✓ Daily check-in
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">
                        {w.date} · {formatKg(stats.volume)} kg · {summary}
                      </div>
                    </div>
                    <ChevronDown
                      className={cn(
                        'size-4 shrink-0 text-slate-500 transition-transform',
                        expanded && 'rotate-180',
                      )}
                    />
                  </button>
                  <button
                    type="button"
                    data-testid={`delete-workout-${w.id}`}
                    aria-label={`Delete workout ${w.name} on ${w.date}`}
                    onClick={() => {
                      setDeleteTarget(w)
                      setDeleteError(null)
                    }}
                    className="flex w-12 shrink-0 items-center justify-center border-l border-slate-800 text-rose-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                {expanded && (
                  <div className="space-y-3 border-t border-slate-800 p-3">
                    {w.exercises.map((h) => (
                      <ExerciseBlock
                        key={h.id}
                        workoutExercise={toReadOnlyWorkoutExercise(h)}
                        readOnly
                      />
                    ))}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeDelete()
        }}
      >
        <DialogContent className="border-slate-800 bg-[#0f1b33] text-slate-100">
          <DialogHeader>
            <DialogTitle>Delete workout?</DialogTitle>
            <DialogDescription className="text-slate-400">
              This permanently deletes {deleteTarget?.name ?? 'this workout'} from{' '}
              {deleteTarget?.date ?? 'this date'}. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-rose-400">
              {deleteError}
            </p>
          )}
          <DialogFooter className="border-slate-800">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={closeDelete}
              className="border-slate-700 bg-[#16243f] text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="bg-rose-600 text-white hover:bg-rose-500"
            >
              {deleting ? 'Deleting…' : 'Delete workout'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
