import { useId, useState } from 'react'
import { Check, ChevronDown, Info, Plus, X } from 'lucide-react'
import { NumberInput } from '@/components/NumberInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { LastSet, WorkoutExercise, WorkoutSet } from '@/lib/types'
import { exerciseVolume, formatKg } from '@/lib/workout-utils'

function formatSetLine(s: WorkoutSet): string {
  return s.weight_kg > 0
    ? `${s.reps} × ${formatKg(s.weight_kg)} kg`
    : `${s.reps} reps`
}

interface ExerciseBlockProps {
  workoutExercise: WorkoutExercise
  /** Previous-session last set, shown as the Add set hint and used for prefill. */
  lastSet?: LastSet | null
  /** History reuses this card read-only, always in completed summary state (DESIGN.md §4.2). */
  readOnly?: boolean
  /** ⠿ drag handle rendered by the sortable parent (dnd-kit listeners/attributes). */
  dragHandle?: React.ReactNode
  onToggleDone?: () => void
  onOpenEdit?: () => void
  onAddSet?: () => void
  onUpdateSet?: (setId: string, patch: Partial<Omit<WorkoutSet, 'id'>>) => void
  onDeleteSet?: (setId: string) => void
  onRemove?: () => void
}

export function ExerciseBlock({
  workoutExercise: we,
  lastSet = null,
  readOnly = false,
  dragHandle,
  onToggleDone,
  onOpenEdit,
  onAddSet,
  onUpdateSet,
  onDeleteSet,
  onRemove,
}: ExerciseBlockProps) {
  const { exercise, sets, done, collapsed } = we
  const volume = exerciseVolume(we)
  const showSummary = readOnly || collapsed
  const [optionalOpen, setOptionalOpen] = useState(false)
  const optionalId = useId()

  return (
    <Card
      className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800"
      data-testid={`exercise-block-${exercise.id}`}
    >
      <div className="flex items-center gap-2 px-4">
        {dragHandle}
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate font-medium text-slate-100">{exercise.name}</span>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`About ${exercise.name}`}
                className="shrink-0 text-slate-500 hover:text-slate-300"
              >
                <Info className="size-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 border-slate-800 bg-[#0f1b33] text-sm">
              <p className="font-medium text-slate-100">{exercise.name}</p>
              {exercise.description && (
                <p className="mt-1 text-slate-400">{exercise.description}</p>
              )}
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-slate-500">Body part</dt>
                <dd className="text-slate-300">{exercise.muscle_group ?? '—'}</dd>
                <dt className="text-slate-500">Equipment</dt>
                <dd className="text-slate-300">{exercise.equipment ?? '—'}</dd>
                <dt className="text-slate-500">Level</dt>
                <dd className="text-slate-300">{exercise.level ?? '—'}</dd>
              </dl>
            </PopoverContent>
          </Popover>
        </div>
        <Badge variant="secondary" className="bg-[#16243f] text-slate-300">
          {formatKg(volume)} kg
        </Badge>
        {readOnly ? (
          done && (
            <span className="inline-flex size-8 items-center justify-center text-emerald-400">
              <Check className="size-5" aria-label={`${exercise.name} done`} />
            </span>
          )
        ) : (
          <button
            type="button"
            aria-label={done ? `Mark ${exercise.name} not done` : `Mark ${exercise.name} done`}
            aria-pressed={done}
            onClick={onToggleDone}
            className={cn(
              'inline-flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors',
              done
                ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                : 'border-slate-600 text-transparent hover:border-emerald-400 hover:text-emerald-400/50',
            )}
          >
            <Check className="size-4" />
          </button>
        )}
        {!readOnly && onRemove && (
          <button
            type="button"
            aria-label={`Remove ${exercise.name}`}
            onClick={onRemove}
            className="inline-flex size-8 shrink-0 items-center justify-center text-rose-400 hover:text-rose-300"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {showSummary ? (
        <div className="px-4">
          <ul className="space-y-0.5 text-sm text-slate-400">
            {sets.length === 0 && <li className="text-slate-500">No sets recorded.</li>}
            {sets.map((s) => (
              <li key={s.id}>{formatSetLine(s)}</li>
            ))}
          </ul>
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onOpenEdit}
              className="mt-1 text-teal-400 hover:text-teal-300"
            >
              open to edit
            </Button>
          )}
        </div>
      ) : (
        <div className="px-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={optionalOpen}
            aria-controls={optionalId}
            onClick={() => setOptionalOpen((open) => !open)}
            className="mb-2 h-8 px-0 text-xs text-slate-500 hover:text-slate-300"
          >
            Optional details
            <ChevronDown
              className={cn('size-3.5 transition-transform', optionalOpen && 'rotate-180')}
              aria-hidden
            />
          </Button>
          <div className="grid grid-cols-[1fr_1.2fr_auto] items-center gap-2 text-xs text-slate-500">
            <span>Reps</span>
            <span>Weight (kg)</span>
            <span className="size-8" aria-hidden />
          </div>
          {sets.map((s, i) => (
            <div
              key={s.id}
              className="mt-1.5 grid grid-cols-[1fr_1.2fr_auto] items-center gap-2"
            >
              <NumberInput
                label={`Set ${i + 1} reps`}
                value={s.reps}
                emptyValue={0}
                onCommit={(n) => onUpdateSet?.(s.id, { reps: n ?? 0 })}
              />
              <NumberInput
                label={`Set ${i + 1} weight kg`}
                value={s.weight_kg}
                emptyValue={0}
                inputMode="decimal"
                onCommit={(n) => onUpdateSet?.(s.id, { weight_kg: n ?? 0 })}
              />
              <button
                type="button"
                aria-label={`Delete set ${i + 1}`}
                onClick={() => onDeleteSet?.(s.id)}
                className="inline-flex size-8 items-center justify-center text-rose-400 hover:text-rose-300"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
          {optionalOpen && (
            <div
              id={optionalId}
              className="mt-3 space-y-3 rounded-lg border border-slate-800 bg-[#0c1730] p-3"
            >
              {sets.map((s, i) => (
                <div key={s.id} className="grid grid-cols-2 gap-2">
                  <span className="col-span-2 text-xs font-medium text-slate-500">
                    Set {i + 1}
                  </span>
                  <NumberInput
                    label={`Set ${i + 1} RIR`}
                    value={s.rir}
                    emptyValue={null}
                    onCommit={(n) => onUpdateSet?.(s.id, { rir: n })}
                  />
                  <NumberInput
                    label={`Set ${i + 1} rest seconds`}
                    value={s.rest_s}
                    emptyValue={0}
                    onCommit={(n) => onUpdateSet?.(s.id, { rest_s: n ?? 0 })}
                  />
                </div>
              ))}
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAddSet}
            className="mt-3 h-9 w-full border-slate-700 bg-[#16243f] text-slate-200 hover:bg-slate-800 hover:text-slate-100"
          >
            <Plus className="size-4" />
            Add set
            {lastSet && (
              <span className="font-normal text-slate-500">
                (last: {lastSet.reps} reps / {formatKg(lastSet.weight_kg)} kg)
              </span>
            )}
          </Button>
        </div>
      )}
    </Card>
  )
}
