import { beforeEach, describe, expect, it } from 'vitest'
import { LEGACY_CSV_EXPORT_HEADER, buildExportCsv } from './csv'
import {
  getGuestPreferredExerciseNames,
  getGuestSettings,
  listGuestDailyMetrics,
  listGuestWorkouts,
  putGuestSettings,
  replaceGuestData,
  resetGuestStorageForTests,
} from './guest-storage'
import {
  createGuestBackup,
  importGuestCsv,
  parseGuestBackup,
  parseGuestCsv,
  restoreGuestBackup,
} from './transfer'
import type {
  DailyMetric,
  Exercise,
  GuestDataSnapshot,
  HistoryWorkout,
  Settings,
} from './types'

const BENCH: Exercise = {
  id: 'bench-id',
  name: 'Bench press',
  description: '',
  muscle_group: 'Chest',
  equipment: 'Barbell',
  type: 'Strength',
  level: 'Intermediate',
}
const SQUAT: Exercise = { ...BENCH, id: 'squat-id', name: 'Back squat' }
const CATALOG = [BENCH, SQUAT]
const SETTINGS: Settings = { units: 'kg', defaultRestS: 90, weeklyGoal: 3 }

function makeWorkout(
  id = 'w1',
  name = 'Push day',
  date = '2026-02-14',
): HistoryWorkout {
  return {
    id,
    name,
    date,
    dailyMetricId: null,
    exercises: [
      {
        id: `${id}-exercise`,
        exercise: BENCH,
        sets: [
          { id: `${id}-set-1`, reps: 8, weight_kg: 80, rir: 2, rest_s: 90 },
          { id: `${id}-set-2`, reps: 6, weight_kg: 82.5, rir: null, rest_s: 120 },
        ],
      },
    ],
  }
}

function makeMetric(date = '2026-02-14', bodyweight = 82.5): DailyMetric {
  return {
    date,
    bodyweight_kg: bodyweight,
    sleep_h: 7.5,
    calories: 2200,
    protein_g: 180,
    recovery: 2,
    notes: 'felt good, strong',
  }
}

function makeSnapshot(): GuestDataSnapshot {
  return {
    workouts: [makeWorkout()],
    dailyMetrics: [makeMetric()],
    settings: { ...SETTINGS },
    preferredExerciseNames: ['Bench press'],
  }
}

function emptySnapshot(): GuestDataSnapshot {
  return {
    workouts: [],
    dailyMetrics: [],
    settings: { ...SETTINGS },
    preferredExerciseNames: [],
  }
}

function backupText(snapshot: GuestDataSnapshot): string {
  return JSON.stringify({
    app: 'fitboii',
    format: 'fitboii-backup',
    version: 1,
    exportedAt: '2026-02-20T12:00:00.000Z',
    ...snapshot,
  })
}

beforeEach(async () => {
  localStorage.clear()
  await resetGuestStorageForTests()
})

describe('JSON backup and restore', () => {
  it('round-trips every data type to a fresh device', async () => {
    const snapshot = makeSnapshot()
    await replaceGuestData(snapshot)

    const backup = await createGuestBackup()
    expect(backup).toMatchObject({
      app: 'fitboii',
      format: 'fitboii-backup',
      version: 1,
      settings: SETTINGS,
      preferredExerciseNames: ['Bench press'],
    })
    expect(backup.workouts[0].dailyMetricId).toBe('2026-02-14')

    const text = JSON.stringify(backup)
    expect(parseGuestBackup(text)).toEqual({
      workouts: backup.workouts,
      dailyMetrics: backup.dailyMetrics,
      settings: backup.settings,
      preferredExerciseNames: backup.preferredExerciseNames,
    })

    await resetGuestStorageForTests()
    const result = await restoreGuestBackup(text, 'replace')
    expect(result).toMatchObject({ workoutsAdded: 1, dailyAdded: 1 })
    expect(await listGuestWorkouts()).toEqual(backup.workouts)
    expect(await listGuestDailyMetrics()).toEqual(backup.dailyMetrics)
    expect(await getGuestSettings()).toEqual(SETTINGS)
    expect(await getGuestPreferredExerciseNames()).toEqual(['Bench press'])
  })

  it('accepts decimal values and empty workout names produced by the existing guest UI', () => {
    const snapshot = makeSnapshot()
    snapshot.workouts = [makeWorkout('decimal-values', '')]
    snapshot.workouts[0].exercises[0].sets = [
      { id: 'decimal-set', reps: 7.5, weight_kg: 80.25, rir: 1.5, rest_s: 90.5 },
    ]
    snapshot.dailyMetrics = [
      { ...makeMetric(), calories: 2200.5, protein_g: 180.25 },
    ]
    snapshot.settings = { units: 'kg', defaultRestS: 90.5, weeklyGoal: 3.5 }

    expect(parseGuestBackup(backupText(snapshot))).toMatchObject(snapshot)
    const patch = parseGuestCsv(buildExportCsv(snapshot.workouts, snapshot.dailyMetrics), CATALOG)
    expect(patch.workouts?.[0].name).toBe('')
    expect(patch.workouts?.[0].exercises[0].sets[0]).toMatchObject({
      reps: 7.5,
      weight_kg: 80.25,
      rir: 1.5,
      rest_s: 90.5,
    })
    expect(patch.dailyMetrics?.[0]).toMatchObject({ calories: 2200.5, protein_g: 180.25 })
  })

  it('preserves session metadata and supplies defaults for legacy records', () => {
    const snapshot = makeSnapshot()
    snapshot.workouts[0].notes = 'Session notes'
    snapshot.workouts[0].startedAt = '2026-02-14T10:00:00.000Z'
    snapshot.workouts[0].durationS = 3600
    expect(parseGuestBackup(backupText(snapshot)).workouts[0]).toMatchObject({
      notes: 'Session notes',
      startedAt: '2026-02-14T10:00:00.000Z',
      durationS: 3600,
    })

    expect(parseGuestBackup(backupText(makeSnapshot())).workouts[0]).toMatchObject({
      notes: '',
      startedAt: null,
      durationS: null,
    })
  })

  it('refuses to download a backup when stored data fails the shared schema', async () => {
    await putGuestSettings({ units: 'kg', defaultRestS: -1, weeklyGoal: 3 })
    await expect(createGuestBackup()).rejects.toThrow(/at least 0/)
  })

  it('merges missing rows while existing data and intentional empty preferences win', async () => {
    await replaceGuestData({
      workouts: [makeWorkout('w1', 'Existing workout')],
      dailyMetrics: [makeMetric('2026-02-14', 80)],
      settings: { units: 'lbs', defaultRestS: 150, weeklyGoal: 5 },
      preferredExerciseNames: [],
    })
    const incoming = makeSnapshot()
    incoming.workouts = [
      makeWorkout('w1', 'Imported replacement'),
      makeWorkout('w2', 'Imported new', '2026-02-15'),
    ]
    incoming.dailyMetrics = [
      makeMetric('2026-02-14', 99),
      makeMetric('2026-02-15', 81),
    ]

    const result = await restoreGuestBackup(backupText(incoming), 'merge')
    expect(result).toEqual({
      workoutsAdded: 1,
      workoutsSkipped: 1,
      dailyAdded: 1,
      dailySkipped: 1,
      settingsChanged: false,
      preferencesChanged: false,
    })

    const workouts = await listGuestWorkouts()
    expect(workouts).toHaveLength(2)
    expect(workouts.find((workout) => workout.id === 'w1')?.name).toBe('Existing workout')
    expect(workouts.find((workout) => workout.id === 'w2')?.name).toBe('Imported new')
    const metrics = await listGuestDailyMetrics()
    expect(metrics.find((metric) => metric.date === '2026-02-14')?.bodyweight_kg).toBe(80)
    expect(metrics.find((metric) => metric.date === '2026-02-15')?.bodyweight_kg).toBe(81)
    expect(await getGuestSettings()).toEqual({
      units: 'lbs',
      defaultRestS: 150,
      weeklyGoal: 5,
    })
    expect(await getGuestPreferredExerciseNames()).toEqual([])
  })

  it('replaces stale rows without reactivating the legacy localStorage import', async () => {
    await replaceGuestData(makeSnapshot())
    localStorage.setItem(
      'fitboii_guest_workouts',
      JSON.stringify([makeWorkout('legacy-row', 'Must not return')]),
    )
    const replacement = emptySnapshot()
    replacement.workouts = [makeWorkout('new-row', 'Only new row', '2026-03-01')]

    await restoreGuestBackup(backupText(replacement), 'replace')
    expect(await listGuestWorkouts()).toMatchObject([{ id: 'new-row', name: 'Only new row' }])
    expect(await listGuestDailyMetrics()).toEqual([])
    expect(localStorage.getItem('fitboii_guest_workouts')).not.toBeNull()
  })

  it('rejects duplicate exercise-instance IDs before restore or export', async () => {
    const snapshot = makeSnapshot()
    snapshot.workouts[0].exercises.push({
      ...snapshot.workouts[0].exercises[0],
      sets: [],
    })
    await replaceGuestData(snapshot)

    await expect(restoreGuestBackup(backupText(snapshot), 'merge')).rejects.toThrow(
      /unique instance IDs/,
    )
    await expect(createGuestBackup()).rejects.toThrow(/unique instance IDs/)
  })

  it('rejects invalid backups before changing existing data', async () => {
    await replaceGuestData(makeSnapshot())
    const valid = JSON.parse(backupText(makeSnapshot())) as Record<string, unknown>
    const invalidFiles = [
      '{not json',
      JSON.stringify({ ...valid, version: 2 }),
      JSON.stringify({ ...valid, preferredExerciseNames: Array(16).fill('Bench press') }),
      JSON.stringify({
        ...valid,
        workouts: [makeWorkout('duplicate'), makeWorkout('duplicate')],
      }),
      JSON.stringify({
        ...valid,
        workouts: [makeWorkout('bad-date', 'Bad date', '2026-02-30')],
      }),
      JSON.stringify({
        ...valid,
        dailyMetrics: [{ ...makeMetric(), recovery: 6 }],
      }),
    ]

    for (const text of invalidFiles) {
      await expect(restoreGuestBackup(text, 'replace')).rejects.toThrow()
    }
    expect(await listGuestWorkouts()).toMatchObject([{ id: 'w1', name: 'Push day' }])
    expect(await getGuestPreferredExerciseNames()).toEqual(['Bench press'])
  })
})

describe('combined CSV import', () => {
  it('round-trips quoted content and is idempotent on reimport', async () => {
    const workout = makeWorkout('random-id', 'Push, "heavy" day')
    const metric = { ...makeMetric(), notes: 'line 1\nline 2, "ok"' }
    const csv = buildExportCsv([workout], [metric])
    const patch = parseGuestCsv(csv, CATALOG)

    expect(patch.workouts).toHaveLength(1)
    expect(patch.workouts?.[0].name).toBe('Push, "heavy" day')
    expect(patch.workouts?.[0].exercises[0].sets).toHaveLength(2)
    expect(patch.dailyMetrics?.[0].notes).toBe('line 1\nline 2, "ok"')

    const first = await importGuestCsv(csv, CATALOG)
    expect(first).toMatchObject({ workoutsAdded: 1, dailyAdded: 1 })
    const second = await importGuestCsv(csv, CATALOG)
    expect(second).toMatchObject({ workoutsAdded: 0, workoutsSkipped: 1, dailySkipped: 1 })
    expect(await listGuestWorkouts()).toHaveLength(1)
    expect(await listGuestDailyMetrics()).toHaveLength(1)
  })

  it('skips true ID duplicates but preserves distinct same-name sessions', async () => {
    await replaceGuestData({
      ...emptySnapshot(),
      workouts: [makeWorkout('existing-random-id', 'Push day')],
      dailyMetrics: [makeMetric()],
      settings: { units: 'lbs', defaultRestS: 120, weeklyGoal: 4 },
      preferredExerciseNames: ['Back squat'],
    })
    const csv = buildExportCsv(
      [
        makeWorkout('existing-random-id', 'Push day'),
        makeWorkout('different-session-id', 'Push day'),
        makeWorkout('new-id', 'Leg day', '2026-02-15'),
      ],
      [makeMetric(), makeMetric('2026-02-15', 81)],
    )

    const result = await importGuestCsv(csv, CATALOG)
    expect(result).toMatchObject({
      workoutsAdded: 2,
      workoutsSkipped: 1,
      dailyAdded: 1,
      dailySkipped: 1,
      settingsChanged: false,
      preferencesChanged: false,
    })
    const workouts = await listGuestWorkouts()
    expect(workouts).toHaveLength(3)
    expect(workouts.some((workout) => workout.id === 'existing-random-id')).toBe(true)
    expect(workouts.some((workout) => workout.id === 'different-session-id')).toBe(true)
    expect(await getGuestSettings()).toEqual({
      units: 'lbs',
      defaultRestS: 120,
      weeklyGoal: 4,
    })
    expect(await getGuestPreferredExerciseNames()).toEqual(['Back squat'])
  })

  it('preserves repeated exercise blocks and session metadata', async () => {
    const first = makeWorkout('session-a', 'Push day')
    first.notes = 'First session notes'
    first.startedAt = '2026-02-14T10:00:00.000Z'
    first.durationS = 3600
    first.exercises.push({
      id: 'second-block',
      exercise: BENCH,
      sets: [{ id: 'second-set', reps: 12, weight_kg: 60, rir: null, rest_s: 60 }],
    })
    const second = makeWorkout('session-b', 'Push day')
    const csv = buildExportCsv([first, second], [])

    const patch = parseGuestCsv(csv, CATALOG)
    expect(patch.workouts).toHaveLength(2)
    expect(patch.workouts?.[0].exercises).toHaveLength(2)
    expect(patch.workouts?.[0]).toMatchObject({
      notes: 'First session notes',
      startedAt: '2026-02-14T10:00:00.000Z',
      durationS: 3600,
    })

    expect(await importGuestCsv(csv, CATALOG)).toMatchObject({ workoutsAdded: 2 })
    const stored = await listGuestWorkouts()
    expect(stored).toHaveLength(2)
    expect(stored.find((workout) => workout.id === 'session-a')?.exercises).toHaveLength(2)
    expect(stored.find((workout) => workout.id === 'session-a')?.notes).toBe(
      'First session notes',
    )
  })

  it('escapes spreadsheet formulas reversibly and preserves CR/CRLF in quoted notes', () => {
    const workout = makeWorkout('formula-workout', '=2+2')
    const metric = { ...makeMetric(), notes: '~fitboii:literal\r\nnext\rline' }
    const csv = buildExportCsv([workout], [metric])

    expect(csv).toContain('~fitboii:=2+2')
    expect(csv).toContain('~fitboii:~fitboii:literal')
    const patch = parseGuestCsv(csv, CATALOG)
    expect(patch.workouts?.[0].name).toBe('=2+2')
    expect(patch.dailyMetrics?.[0].notes).toBe('~fitboii:literal\r\nnext\rline')
  })

  it('requires confirmation for legacy workouts but accepts legacy daily-only rows', async () => {
    const workoutLines = buildExportCsv([makeWorkout()], []).split('\n')
    const legacyWorkout = [
      LEGACY_CSV_EXPORT_HEADER,
      workoutLines[1].split(',').slice(0, 15).join(','),
    ].join('\n')
    expect(parseGuestCsv(legacyWorkout, CATALOG).workouts).toHaveLength(1)
    await expect(importGuestCsv(legacyWorkout, CATALOG)).rejects.toThrow(/confirmation/)
    expect(await importGuestCsv(legacyWorkout, CATALOG, { allowLegacy: true })).toMatchObject({
      workoutsAdded: 1,
    })

    const dailyLines = buildExportCsv([], [{ ...makeMetric(), notes: 'plain' }]).split('\n')
    const legacyDaily = [
      LEGACY_CSV_EXPORT_HEADER,
      dailyLines[1].split(',').slice(0, 15).join(','),
    ].join('\n')
    expect(parseGuestCsv(legacyDaily, CATALOG).dailyMetrics?.[0].notes).toBe('plain')
  })

  it('round-trips empty workouts and blocks and rejects contradictory markers', async () => {
    const emptyWorkout = makeWorkout('empty-workout', 'Empty session')
    emptyWorkout.exercises = []
    emptyWorkout.notes = 'preserve empty-session metadata'
    const emptyBlock = makeWorkout('empty-block-workout', 'Block session')
    emptyBlock.exercises[0].sets = []
    const csv = buildExportCsv([emptyWorkout, emptyBlock], [])

    const patch = parseGuestCsv(csv, CATALOG)
    expect(patch.workouts).toHaveLength(2)
    expect(patch.workouts?.[0].exercises).toHaveLength(0)
    expect(patch.workouts?.[0].notes).toBe('preserve empty-session metadata')
    expect(patch.workouts?.[1].exercises[0].sets).toHaveLength(0)
    expect(await importGuestCsv(csv, CATALOG)).toMatchObject({ workoutsAdded: 2 })
    expect(await listGuestWorkouts()).toHaveLength(2)

    const emptyLines = buildExportCsv([emptyBlock], []).split('\n')
    const setLines = buildExportCsv(
      [makeWorkout('empty-block-workout', 'Block session')],
      [],
    ).split('\n')
    const contradictory = [emptyLines[0], emptyLines[1], setLines[1]].join('\n')
    expect(() => parseGuestCsv(contradictory, CATALOG)).toThrow(/mixes empty-block and set rows/)
  })

  it('escapes leading spreadsheet control characters reversibly', () => {
    const workout = makeWorkout('control-workout', '\t=2+2')
    const metric = { ...makeMetric(), notes: '\r=3+3' }
    const csv = buildExportCsv([workout], [metric])

    expect(csv).toContain('~fitboii:\t=2+2')
    expect(csv).toContain('~fitboii:\r=3+3')
    const patch = parseGuestCsv(csv, CATALOG)
    expect(patch.workouts?.[0].name).toBe('\t=2+2')
    expect(patch.dailyMetrics?.[0].notes).toBe('\r=3+3')
  })

  it('deduplicates identical rows and rejects conflicting duplicates', () => {
    const lines = buildExportCsv([makeWorkout()], []).split('\n')
    const duplicate = [lines[0], lines[1], lines[1]].join('\n')
    expect(parseGuestCsv(duplicate, CATALOG).workouts?.[0].exercises[0].sets).toHaveLength(1)

    const conflicting = [lines[0], lines[1], lines[1].replace(',8,80,', ',9,80,')].join('\n')
    expect(() => parseGuestCsv(conflicting, CATALOG)).toThrow(/conflicts with set 1/)

    const dailyLines = buildExportCsv([], [makeMetric()]).split('\n')
    const conflictingDaily = [
      dailyLines[0],
      dailyLines[1],
      dailyLines[1].replace('82.5', '99'),
    ].join('\n')
    expect(() => parseGuestCsv(conflictingDaily, CATALOG)).toThrow(/conflicts with the check-in/)
  })

  it('rejects unknown exercises and malformed CSV', () => {
    const unknown = buildExportCsv([makeWorkout()], []).replace('Bench press', 'Unknown lift')
    expect(() => parseGuestCsv(unknown, CATALOG)).toThrow(/unknown exercise/)
    expect(() => parseGuestCsv('not,the,right,header', CATALOG)).toThrow(/combined CSV/)
    expect(() => parseGuestCsv(`${buildExportCsv([], []).split('\n')[0]}\n"unterminated`, CATALOG)).toThrow(
      /Unterminated/,
    )
  })
})
