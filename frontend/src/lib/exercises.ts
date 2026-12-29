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

export const MAX_PREFERRED_EXERCISES = 15

/** Initial per-user shortcuts, in order. Names match canonical catalog rows. */
export const DEFAULT_PREFERRED_EXERCISE_NAMES = [
  'Romanian deadlift',
  'Back squat',
  'Pull-up',
  'Bench press',
  'Bulgarian split squat',
] as const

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

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const ALIASES: Record<string, string[]> = {
  'romanian deadlift': ['rdl', 'romanian deadlift', 'romanian dl'],
  'back squat': ['squat'],
  'pull up': ['pullup', 'pull ups', 'chin up', 'chinup'],
  'bench press': ['bench', 'benchpress'],
  'bulgarian split squat': ['split squat', 'bss'],
  'overhead press': ['ohp', 'shoulder press'],
  'military press': ['ohp', 'overhead press', 'shoulder press'],
  'barbell shoulder press': ['ohp', 'overhead press'],
  'lat pulldown': ['lat pull down', 'pulldown'],
  deadlift: ['dl'],
}

const NORMALIZED_ALIASES = new Map(
  Object.entries(ALIASES).map(([name, aliases]) => [
    normalizeSearch(name),
    aliases.map(normalizeSearch),
  ]),
)

function makePreferenceRanker(preferred: Exercise[]) {
  const byId = new Map(preferred.map((exercise, index) => [exercise.id, index]))
  const byName = new Map(preferred.map((exercise, index) => [exercise.name, index]))
  return (exercise: Exercise): number =>
    byId.get(exercise.id) ?? byName.get(exercise.name) ?? Number.MAX_SAFE_INTEGER
}

/** Put this user's preferred exercises first without duplicating the remaining list. */
export function prioritizeExercises(
  exercises: Exercise[],
  preferredExercises: Exercise[] = [],
): Exercise[] {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]))
  const byName = new Map(exercises.map((exercise) => [exercise.name, exercise]))
  const used = new Set<string>()
  const preferred: Exercise[] = []
  for (const item of preferredExercises) {
    const match = byId.get(item.id) ?? byName.get(item.name)
    if (match && !used.has(match.id)) {
      preferred.push(match)
      used.add(match.id)
    }
  }
  return [...preferred, ...exercises.filter((exercise) => !used.has(exercise.id))]
}

/** Optimal string alignment distance: Levenshtein plus adjacent transposition. */
function editDistance(a: string, b: string, maxDistance: number): number {
  if (Math.abs(a.length - b.length) > maxDistance) return maxDistance + 1
  let twoRowsBack: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j], twoRowsBack[j - 2] + 1)
      }
    }
    twoRowsBack = previous
    previous = current
  }
  return previous[b.length]
}

function distanceLimit(length: number): number {
  if (length <= 3) return 0
  if (length <= 7) return 1
  if (length <= 12) return 2
  return 3
}

function scoreCandidate(candidate: string, query: string, alias: boolean): number | null {
  const penalty = alias ? 10 : 0
  if (candidate === query) return 1000 - penalty
  if (candidate.startsWith(query)) {
    return 800 - penalty - Math.min(50, candidate.length - query.length)
  }
  const substringAt = candidate.indexOf(query)
  if (substringAt >= 0) return 700 - penalty - Math.min(100, substringAt)

  const queryTokens = query.split(' ')
  const candidateTokens = candidate.split(' ')
  if (queryTokens.every((token) => candidateTokens.includes(token))) return 600 - penalty

  const limit = distanceLimit(query.length)
  const distance = editDistance(candidate, query, limit)
  if (distance <= limit) return 500 - penalty - distance * 40

  if (queryTokens.length === 1) {
    let bestTokenDistance = limit + 1
    for (const token of candidateTokens) {
      bestTokenDistance = Math.min(
        bestTokenDistance,
        editDistance(query, token, limit),
      )
    }
    if (bestTokenDistance <= limit) return 400 - penalty - bestTokenDistance * 50
  }
  return null
}

function exerciseMatchScore(exercise: Exercise, query: string): number | null {
  const name = normalizeSearch(exercise.name)
  const candidates = [name, ...(NORMALIZED_ALIASES.get(name) ?? [])]
  let best: number | null = null
  for (const [index, candidate] of candidates.entries()) {
    const score = scoreCandidate(candidate, query, index > 0)
    if (score !== null && (best === null || score > best)) best = score
  }
  return best
}

/**
 * Filter by category/body part and rank local closest-name matches. During an
 * active search, relevance leads and the user's preference order breaks ties.
 */
export function filterExercises(
  exercises: Exercise[],
  opts: {
    search?: string
    category?: Category | 'All'
    bodyPart?: string | 'All'
    preferredExercises?: Exercise[]
  },
): Exercise[] {
  const search = normalizeSearch(opts.search ?? '')
  const preferenceRank = makePreferenceRanker(opts.preferredExercises ?? [])
  const ranked: { exercise: Exercise; index: number; score: number }[] = []

  for (const [index, exercise] of exercises.entries()) {
    if (opts.category && opts.category !== 'All' && categoryOf(exercise.muscle_group) !== opts.category) {
      continue
    }
    if (opts.bodyPart && opts.bodyPart !== 'All' && exercise.muscle_group !== opts.bodyPart) {
      continue
    }
    const score = search ? exerciseMatchScore(exercise, search) : 0
    if (score === null) continue
    ranked.push({ exercise, index, score })
  }

  if (search) {
    ranked.sort(
      (a, b) =>
        b.score - a.score ||
        preferenceRank(a.exercise) - preferenceRank(b.exercise) ||
        a.index - b.index,
    )
  }
  return ranked.map((item) => item.exercise)
}
