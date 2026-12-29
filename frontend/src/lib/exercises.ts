import type { Exercise } from './types'

/** The real 17 body-part values from data/exercises.csv.gz (muscle_group column). */
export const BODY_PARTS = [
  'Abdominals',
  'Abductors',
  'Adductors',
  'Biceps',
  'Calves',
  'Chest',
  'Forearms',
  'Glutes',
  'Hamstrings',
  'Lats',
  'Lower Back',
  'Middle Back',
  'Neck',
  'Quadriceps',
  'Shoulders',
  'Traps',
  'Triceps',
] as const

export type Category = 'Push' | 'Pull' | 'Legs' | 'Core'

export const CATEGORIES: Category[] = ['Push', 'Pull', 'Legs', 'Core']

/** Category derived from body part (DESIGN.md §4.1). "Quads" in the design = "Quadriceps" in the data. */
export const CATEGORY_BY_BODY_PART: Record<string, Category> = {
  Chest: 'Push',
  Shoulders: 'Push',
  Triceps: 'Push',
  Neck: 'Push',
  Lats: 'Pull',
  'Middle Back': 'Pull',
  'Lower Back': 'Pull',
  Traps: 'Pull',
  Biceps: 'Pull',
  Forearms: 'Pull',
  Quadriceps: 'Legs',
  Hamstrings: 'Legs',
  Glutes: 'Legs',
  Calves: 'Legs',
  Abductors: 'Legs',
  Adductors: 'Legs',
  Abdominals: 'Core',
}

export function categoryOf(bodyPart: string | null | undefined): Category | null {
  if (!bodyPart) return null
  return CATEGORY_BY_BODY_PART[bodyPart] ?? null
}

/** Chip dot colors (DESIGN.md §4.1): Push rose, Pull emerald, Legs sky, Core orange. */
export const CATEGORY_DOT_CLASS: Record<Category, string> = {
  Push: 'bg-rose-400',
  Pull: 'bg-emerald-400',
  Legs: 'bg-sky-400',
  Core: 'bg-orange-400',
}

/** Filter exercises by search text, category, and body part. */
export function filterExercises(
  exercises: Exercise[],
  opts: { search?: string; category?: Category | 'All'; bodyPart?: string | 'All' },
): Exercise[] {
  const search = (opts.search ?? '').trim().toLowerCase()
  return exercises.filter((e) => {
    if (search && !e.name.toLowerCase().includes(search)) return false
    if (opts.category && opts.category !== 'All' && categoryOf(e.muscle_group) !== opts.category)
      return false
    if (opts.bodyPart && opts.bodyPart !== 'All' && e.muscle_group !== opts.bodyPart) return false
    return true
  })
}
