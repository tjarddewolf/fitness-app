import { describe, expect, it } from 'vitest'
import {
  BODY_PARTS,
  CATEGORIES,
  CATEGORY_BY_BODY_PART,
  categoryOf,
  DEFAULT_PREFERRED_EXERCISE_NAMES,
  filterExercises,
  prioritizeExercises,
} from './exercises'
import { GUEST_CATALOG } from './guest-catalog'
import type { Exercise } from './types'

function ex(name: string, muscleGroup: string | null): Exercise {
  return {
    id: name,
    name,
    description: '',
    muscle_group: muscleGroup,
    equipment: null,
    type: null,
    level: null,
  }
}

const CATALOG: Exercise[] = [
  ex('Back squat', 'Quadriceps'),
  ex('Bench press', 'Chest'),
  ex('Deadlift', 'Lower Back'),
  ex('Pull-up', 'Lats'),
  ex('Plank', 'Abdominals'),
  ex('Mystery move', null),
]

describe('BODY_PARTS', () => {
  it('has exactly the 17 real values from the CSV', () => {
    expect(BODY_PARTS).toHaveLength(17)
    expect(BODY_PARTS).toContain('Quadriceps')
    expect(BODY_PARTS).not.toContain('Quads')
  })

  it('maps every body part to a category', () => {
    for (const bp of BODY_PARTS) {
      expect(CATEGORY_BY_BODY_PART[bp], bp).toBeDefined()
    }
  })
})

describe('categoryOf', () => {
  it.each([
    ['Chest', 'Push'],
    ['Shoulders', 'Push'],
    ['Triceps', 'Push'],
    ['Neck', 'Push'],
    ['Lats', 'Pull'],
    ['Middle Back', 'Pull'],
    ['Lower Back', 'Pull'],
    ['Traps', 'Pull'],
    ['Biceps', 'Pull'],
    ['Forearms', 'Pull'],
    ['Quadriceps', 'Legs'],
    ['Hamstrings', 'Legs'],
    ['Glutes', 'Legs'],
    ['Calves', 'Legs'],
    ['Abductors', 'Legs'],
    ['Adductors', 'Legs'],
    ['Abdominals', 'Core'],
  ] as const)('maps %s → %s', (bp, category) => {
    expect(categoryOf(bp)).toBe(category)
  })

  it('returns null for unknown or empty body parts', () => {
    expect(categoryOf(null)).toBeNull()
    expect(categoryOf('')).toBeNull()
    expect(categoryOf('Elbow')).toBeNull()
  })

  it('exposes the four categories in design order', () => {
    expect(CATEGORIES).toEqual(['Push', 'Pull', 'Legs', 'Core'])
  })
})

describe('prioritizeExercises', () => {
  it('puts the supplied user preferences first in order, then preserves the rest', () => {
    const catalog = [
      ex('Other first', 'Chest'),
      ex('Bench press', 'Chest'),
      ex('Pull-up', 'Lats'),
      ex('Romanian deadlift', 'Hamstrings'),
      ex('Back squat', 'Quadriceps'),
      ex('Bulgarian split squat', 'Quadriceps'),
      ex('Other last', 'Glutes'),
    ]
    const preferred = DEFAULT_PREFERRED_EXERCISE_NAMES.map(
      (name) => catalog.find((exercise) => exercise.name === name)!,
    )

    const result = prioritizeExercises(catalog, preferred)
    expect(result.slice(0, 5).map((exercise) => exercise.name)).toEqual([
      ...DEFAULT_PREFERRED_EXERCISE_NAMES,
    ])
    expect(result.slice(5).map((exercise) => exercise.name)).toEqual([
      'Other first',
      'Other last',
    ])
    expect(new Set(result.map((exercise) => exercise.id)).size).toBe(catalog.length)
  })

  it('handles missing preferences without adding placeholders', () => {
    const result = prioritizeExercises(
      [ex('Back squat', 'Quadriceps'), ex('Other', 'Chest')],
      [ex('Back squat', 'Quadriceps'), ex('Missing', 'Chest')],
    )
    expect(result.map((exercise) => exercise.name)).toEqual(['Back squat', 'Other'])
  })

  it('does not apply global defaults when the user preference list is empty', () => {
    const catalog = [ex('Other', 'Chest'), ex('Bench press', 'Chest')]
    expect(prioritizeExercises(catalog, [])).toEqual(catalog)
  })
})

describe('filterExercises', () => {
  it('matches search case-insensitively on name', () => {
    const result = filterExercises(CATALOG, { search: 'SQUAT' })
    expect(result.map((e) => e.name)).toEqual(['Back squat'])
  })

  it('filters by category derived from body part', () => {
    const result = filterExercises(CATALOG, { category: 'Push' })
    expect(result.map((e) => e.name)).toEqual(['Bench press'])
  })

  it('filters by exact body part', () => {
    const result = filterExercises(CATALOG, { bodyPart: 'Quadriceps' })
    expect(result.map((e) => e.name)).toEqual(['Back squat'])
  })

  it('combines search + category + body part', () => {
    expect(
      filterExercises(CATALOG, { search: 'press', category: 'Push', bodyPart: 'Chest' }),
    ).toHaveLength(1)
    expect(
      filterExercises(CATALOG, { search: 'press', category: 'Legs' }),
    ).toHaveLength(0)
  })

  it('treats "All" as no filter and excludes null body parts from category filters', () => {
    expect(filterExercises(CATALOG, { category: 'All', bodyPart: 'All' })).toHaveLength(6)
    expect(filterExercises(CATALOG, { category: 'Legs' })).toHaveLength(1)
  })

  it('finds closest names with typo and transposition tolerance', () => {
    expect(filterExercises(CATALOG, { search: 'sqaut' })[0]?.name).toBe('Back squat')
    expect(filterExercises(CATALOG, { search: 'bench pres' })[0]?.name).toBe('Bench press')
    expect(filterExercises(CATALOG, { search: 'zzzz' })).toEqual([])
  })

  it('supports common exercise aliases without hiding other close matches', () => {
    const catalog = [
      ex('Deadlift', 'Lower Back'),
      ex('Romanian deadlift', 'Hamstrings'),
      ex('Overhead press', 'Shoulders'),
    ]
    expect(filterExercises(catalog, { search: 'RDL' })[0]?.name).toBe('Romanian deadlift')
    expect(filterExercises(catalog, { search: 'ohp' })[0]?.name).toBe('Overhead press')
  })

  it('ranks closer substring matches ahead of preference order', () => {
    const catalog = [
      ex('Incline dumbbell press', 'Chest'),
      ex('Bench press', 'Chest'),
      ex('Decline dumbbell press', 'Chest'),
    ]
    const result = filterExercises(catalog, {
      search: 'press',
      preferredExercises: [catalog[2]],
    })
    expect(result[0]?.name).toBe('Bench press')
    expect(result).toHaveLength(3)
  })

  it('uses preference order to break equal-relevance ties', () => {
    const catalog = [ex('Bench press', 'Chest'), ex('Chest press', 'Chest')]
    const result = filterExercises(catalog, {
      search: 'press',
      preferredExercises: [catalog[1]],
    })
    expect(result.map((exercise) => exercise.name)).toEqual(['Chest press', 'Bench press'])
  })
})

describe('full-catalog closest search', () => {
  it('finds real canonical rows for aliases and typos', () => {
    expect(filterExercises(GUEST_CATALOG, { search: 'rdl' })[0]?.name).toBe(
      'Romanian deadlift',
    )
    expect(filterExercises(GUEST_CATALOG, { search: 'bulgarian split sqaut' })[0]?.name).toBe(
      'Bulgarian split squat',
    )
    const ohp = filterExercises(GUEST_CATALOG, { search: 'ohp' }).slice(0, 2)
    expect(ohp.map((exercise) => exercise.name)).toEqual(
      expect.arrayContaining(['Military press', 'Barbell Shoulder Press']),
    )
  })
})
