import { useEffect, useReducer, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus } from 'lucide-react'
import { ExerciseBlock } from '@/components/ExerciseBlock'
import { ExercisePicker } from '@/components/ExercisePicker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import * as api from '@/lib/api'
import { useSettings } from '@/lib/settings-context'
import type { Exercise, LastSet, WorkoutExercise, WorkoutSet } from '@/lib/types'
import { createWorkout, workoutReducer } from '@/lib/workout'
import { formatElapsed, formatKg, workoutStats } from '@/lib/workout-utils'

interface SortableExerciseBlockProps {
  workoutExercise: WorkoutExercise
  lastSet: LastSet | null
  onToggleDone: () => void
  onOpenEdit: () => void
  onAddSet: () => void
  onUpdateSet: (setId: string, patch: Partial<Omit<WorkoutSet, 'id'>>) => void
  onDeleteSet: (setId: string) => void
  onRemove: () => void
}

function SortableExerciseBlock({
  workoutExercise,
  ...props
}: SortableExerciseBlockProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: workoutExercise.id,
  })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? 'z-10 opacity-60' : undefined}
    >
      <ExerciseBlock
        workoutExercise={workoutExercise}
        {...props}
        dragHandle={
          <button
            type="button"
            aria-label={`Drag to reorder ${workoutExercise.exercise.name}`}
            {...attributes}
            {...listeners}
            className="inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center text-slate-500 hover:text-slate-300 active:cursor-grabbing"
          >
            <GripVertical className="size-5" />
          </button>
        }
      />
    </div>
  )
}

export function LogScreen() {
  const [workout, dispatch] = useReducer(workoutReducer, undefined, () => createWorkout())
  const { settings, preferredExercises } = useSettings()
  const defaultRestS = settings.defaultRestS
  const [catalog, setCatalog] = useState<Exercise[]>([])
  const [lastSets, setLastSets] = useState<Record<string, LastSet | null>>({})
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [saveOpen, setSaveOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const pickerRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    let live = true
    api.listExercises().then((exercises) => {
      if (live) setCatalog(exercises)
    })
    return () => {
      live = false
    }
  }, [])

  // Mono timer badge: elapsed since mount, ticking every second.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const stats = workoutStats(workout.exercises)
  const elapsedS = Math.floor((nowMs - workout.startedAt.getTime()) / 1000)

  const handlePick = async (exercise: Exercise) => {
    // Prefill reps+kg from the last set of the previous session (DESIGN.md §4.1).
    const lastSet = await api.getLastSet(exercise.id)
    dispatch({ type: 'addExercise', exercise, prefill: lastSet, defaultRestS })
    setLastSets((prev) => ({ ...prev, [exercise.id]: lastSet }))
  }

  const handleAddSet = (we: WorkoutExercise) => {
    dispatch({
      type: 'addSet',
      exerciseId: we.id,
      prefill: lastSets[we.exercise.id] ?? null,
      defaultRestS,
    })
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = workout.exercises.findIndex((e) => e.id === active.id)
    const to = workout.exercises.findIndex((e) => e.id === over.id)
    dispatch({ type: 'reorder', from, to })
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await api.saveWorkout(workout)
      navigate('/progress')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the workout.')
    } finally {
      setSaving(false)
    }
  }

  const focusPicker = () => {
    pickerRef.current?.focus()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <Input
          aria-label="Workout name"
          value={workout.name}
          onChange={(e) => dispatch({ type: 'setName', name: e.target.value })}
          className="h-10 border-slate-700 bg-[#16243f] text-base font-medium"
        />
        <ExercisePicker
          exercises={catalog}
          onPick={handlePick}
          preferredExercises={preferredExercises}
          searchInputRef={pickerRef}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="h-7 bg-[#16243f] text-slate-300">
            {stats.done}/{stats.total} done · {stats.sets} sets · {formatKg(stats.volume)} kg
          </Badge>
          <Badge
            variant="secondary"
            className="h-7 bg-[#16243f] font-mono text-teal-300"
            title={`Started ${workout.startedAt.toLocaleString()}`}
          >
            ⏱ {formatElapsed(elapsedS)}
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => navigate('/history')}
            className="h-8 text-slate-400 hover:text-slate-200"
          >
            ↩ See previous workout
          </Button>
        </div>
      </div>

      {workout.exercises.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-800 px-4 py-8 text-center text-sm text-slate-500">
          No exercises yet — pick one above or use “+ Add exercise”.
        </p>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext
          items={workout.exercises.map((e) => e.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-3">
            {workout.exercises.map((we) => (
              <SortableExerciseBlock
                key={we.id}
                workoutExercise={we}
                lastSet={lastSets[we.exercise.id] ?? null}
                onToggleDone={() => dispatch({ type: 'toggleDone', exerciseId: we.id })}
                onOpenEdit={() => dispatch({ type: 'setCollapsed', exerciseId: we.id, collapsed: false })}
                onAddSet={() => handleAddSet(we)}
                onUpdateSet={(setId, patch) =>
                  dispatch({ type: 'updateSet', exerciseId: we.id, setId, patch })
                }
                onDeleteSet={(setId) => dispatch({ type: 'deleteSet', exerciseId: we.id, setId })}
                onRemove={() => dispatch({ type: 'removeExercise', id: we.id })}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <div className="flex gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={focusPicker}
          className="h-11 flex-1 border-dashed border-slate-600 bg-transparent text-slate-300 hover:bg-[#16243f] hover:text-slate-100"
        >
          <Plus className="size-4" />
          Add exercise
        </Button>
        <Button
          type="button"
          onClick={() => setSaveOpen(true)}
          className="h-11 flex-1 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
        >
          Save workout
        </Button>
      </div>

      <Textarea
        aria-label="Session notes"
        placeholder="Session notes…"
        value={workout.notes}
        onChange={(e) => dispatch({ type: 'setNotes', notes: e.target.value })}
        className="min-h-20 border-slate-700 bg-[#16243f] text-slate-100 placeholder:text-slate-500"
      />

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="border-slate-800 bg-[#0f1b33] text-slate-100">
          <DialogHeader>
            <DialogTitle>Save workout?</DialogTitle>
            <DialogDescription className="text-slate-400">
              Saving ends the timer for this session.
            </DialogDescription>
          </DialogHeader>
          {saveError && (
            <p role="alert" className="text-sm text-rose-400">
              {saveError}
            </p>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-slate-500">Workout</dt>
            <dd className="text-slate-100">{workout.name}</dd>
            <dt className="text-slate-500">Exercises</dt>
            <dd className="text-slate-100">
              {stats.done}/{stats.total} done
            </dd>
            <dt className="text-slate-500">Sets</dt>
            <dd className="text-slate-100">{stats.sets}</dd>
            <dt className="text-slate-500">Volume</dt>
            <dd className="text-slate-100">{formatKg(stats.volume)} kg</dd>
            <dt className="text-slate-500">Elapsed</dt>
            <dd className="font-mono text-slate-100">{formatElapsed(elapsedS)}</dd>
          </dl>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                className="border-slate-700 bg-[#16243f] text-slate-200 hover:bg-slate-800"
              >
                Keep training
              </Button>
            </DialogClose>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400"
            >
              {saving ? 'Saving…' : 'Save & quit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
