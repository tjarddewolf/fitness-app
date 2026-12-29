import { useEffect, useMemo, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import {
  BODY_PARTS,
  CATEGORIES,
  CATEGORY_DOT_CLASS,
  categoryOf,
  filterExercises,
  prioritizeExercises,
  type Category,
} from '@/lib/exercises'
import type { Exercise } from '@/lib/types'

const RESULT_LIMIT = 50
const NO_PREFERENCES: Exercise[] = []

interface ExercisePickerProps {
  exercises: Exercise[]
  onPick: (exercise: Exercise) => void
  /** Ordered shortcuts for this auth user/guest; empty means no pinned results. */
  preferredExercises?: Exercise[]
  /** Ref to the search input so parent buttons (e.g. "+ Add exercise") can focus it. */
  searchInputRef?: React.RefObject<HTMLInputElement | null>
  id?: string
}

function Chip({
  selected,
  onClick,
  dotClass,
  children,
}: {
  selected: boolean
  onClick: () => void
  dotClass?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
        selected
          ? 'border-teal-500 bg-teal-500/15 text-teal-300'
          : 'border-slate-700 bg-[#16243f] text-slate-400 hover:bg-slate-800 hover:text-slate-200',
      )}
    >
      {dotClass && <span className={cn('size-2 rounded-full', dotClass)} aria-hidden />}
      {children}
    </button>
  )
}

export function ExercisePicker({
  exercises,
  onPick,
  preferredExercises = NO_PREFERENCES,
  searchInputRef,
  id,
}: ExercisePickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<Category | 'All'>('All')
  const [bodyPart, setBodyPart] = useState<string>('All')
  const containerRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => {
    const filtered = filterExercises(exercises, {
      search,
      category,
      bodyPart,
      preferredExercises,
    })
    const ordered = search.trim()
      ? filtered
      : prioritizeExercises(filtered, preferredExercises)
    return ordered.slice(0, RESULT_LIMIT)
  }, [exercises, search, category, bodyPart, preferredExercises])

  // Clicking outside closes the dropdown.
  useEffect(() => {
    if (!open) return
    const onMouseDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [open])

  const pick = (exercise: Exercise) => {
    onPick(exercise)
    setSearch('')
    setCategory('All')
    setBodyPart('All')
    setOpen(false)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      const first = results[0]
      if (first) pick(first)
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <Input
        ref={searchInputRef}
        id={id}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-label="Search exercises"
        placeholder="Search exercises…"
        autoComplete="off"
        value={search}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setSearch(e.target.value)
          setOpen(true)
        }}
        onKeyDown={onKeyDown}
        className="h-10 bg-[#16243f]"
      />
      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-800 bg-[#0f1b33] p-3 shadow-xl shadow-black/40">
          <div className="flex gap-1.5 overflow-x-auto pb-2" aria-label="Category filters">
            <Chip selected={category === 'All'} onClick={() => setCategory('All')}>
              All
            </Chip>
            {CATEGORIES.map((c) => (
              <Chip
                key={c}
                selected={category === c}
                onClick={() => setCategory(c)}
                dotClass={CATEGORY_DOT_CLASS[c]}
              >
                {c}
              </Chip>
            ))}
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-2" aria-label="Body part filters">
            <Chip selected={bodyPart === 'All'} onClick={() => setBodyPart('All')}>
              All body parts
            </Chip>
            {BODY_PARTS.map((bp) => (
              <Chip key={bp} selected={bodyPart === bp} onClick={() => setBodyPart(bp)}>
                {bp}
              </Chip>
            ))}
          </div>
          <ul role="listbox" aria-label="Exercise results" className="max-h-64 overflow-y-auto">
            {results.length === 0 && (
              <li className="px-2 py-3 text-sm text-slate-500">No exercises match.</li>
            )}
            {results.map((exercise) => {
              const category = categoryOf(exercise.muscle_group)
              return (
                <li key={exercise.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => pick(exercise)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-slate-100 hover:bg-slate-800"
                  >
                    {category && (
                      <span
                        className={cn('size-2 shrink-0 rounded-full', CATEGORY_DOT_CLASS[category])}
                        aria-hidden
                      />
                    )}
                    <span className="flex-1 truncate">{exercise.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {[exercise.muscle_group, exercise.equipment].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
