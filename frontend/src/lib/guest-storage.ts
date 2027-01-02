/**
 * IndexedDB persistence for guest data.
 *
 * The API facade is the only consumer of this module. The first guest operation
 * imports the previous localStorage representation once; the legacy keys are
 * deliberately left in place as a backup. Existing IndexedDB records win any
 * conflicts during that import.
 */
import type {
  DailyMetric,
  GuestDataPatch,
  GuestDataSnapshot,
  GuestRestoreResult,
  HistoryWorkout,
  Settings,
} from './types'

export const GUEST_DATABASE_NAME = 'fitboii-static'
export const GUEST_DATABASE_VERSION = 1

export const GUEST_WORKOUTS_KEY = 'fitboii_guest_workouts'
export const GUEST_DAILY_KEY = 'fitboii_guest_daily'
export const GUEST_SETTINGS_KEY = 'fitboii_guest_settings'
export const GUEST_PREFERRED_EXERCISES_KEY = 'fitboii_guest_preferred_exercises'

const WORKOUTS_STORE = 'workouts'
const DAILY_STORE = 'daily'
const META_STORE = 'meta'
const STORES = [WORKOUTS_STORE, DAILY_STORE, META_STORE] as const

const MIGRATION_META_KEY = 'legacyLocalStorageMigration'
const SETTINGS_META_KEY = 'settings'
const PREFERRED_EXERCISES_META_KEY = 'preferredExercises'

interface MetaRecord {
  key: string
  value: unknown
}

/** The wrapper keeps IndexedDB metadata out of the public HistoryWorkout shape. */
interface WorkoutRecord {
  id: string
  date: string
  order?: number
  value: HistoryWorkout
}

interface LegacyData {
  workouts: HistoryWorkout[]
  daily: DailyMetric[]
  settings: Settings | undefined
  /** undefined means no legacy preference key; [] is an intentional empty list. */
  preferredNames: string[] | undefined
}

let databasePromise: Promise<IDBDatabase> | null = null
let migrationPromise: Promise<void> | null = null

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWorkout(value: unknown): value is HistoryWorkout {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.date === 'string' &&
    Array.isArray(value.exercises)
  )
}

function isDailyMetric(value: unknown): value is DailyMetric {
  return isObject(value) && typeof value.date === 'string'
}

function isSettings(value: unknown): value is Settings {
  return (
    isObject(value) &&
    (value.units === 'kg' || value.units === 'lbs') &&
    typeof value.defaultRestS === 'number' &&
    typeof value.weeklyGoal === 'number'
  )
}

function readLegacyJson(key: string): { present: boolean; value: unknown } {
  // Let getItem errors propagate: migration must not write its marker after a
  // transient read failure, so a later guest operation can retry the import.
  const raw = localStorage.getItem(key)
  if (raw === null) return { present: false, value: undefined }
  try {
    return { present: true, value: JSON.parse(raw) as unknown }
  } catch {
    // Keep the raw key as a backup, but do not let malformed JSON prevent the
    // rest of the guest data from migrating.
    return { present: true, value: undefined }
  }
}

function readLegacyData(): LegacyData {
  const workouts = readLegacyJson(GUEST_WORKOUTS_KEY)
  const daily = readLegacyJson(GUEST_DAILY_KEY)
  const settings = readLegacyJson(GUEST_SETTINGS_KEY)
  const preferred = readLegacyJson(GUEST_PREFERRED_EXERCISES_KEY)

  const dailyMetrics: DailyMetric[] = []
  if (isObject(daily.value)) {
    for (const [date, value] of Object.entries(daily.value)) {
      if (isDailyMetric(value)) {
        dailyMetrics.push({ ...value, date: value.date || date })
      }
    }
  }

  return {
    workouts: Array.isArray(workouts.value) ? workouts.value.filter(isWorkout) : [],
    daily: dailyMetrics,
    settings: isSettings(settings.value) ? settings.value : undefined,
    // The old facade treated a present but malformed preference value as an
    // empty stored list, rather than as uninitialized preferences.
    preferredNames: preferred.present
      ? Array.isArray(preferred.value)
        ? preferred.value.filter((name): name is string => typeof name === 'string')
        : []
      : undefined,
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function indexedDBFactory(): IDBFactory {
  const factory = globalThis.indexedDB
  if (!factory) {
    throw new Error('IndexedDB is not available in this browser; guest data cannot be saved.')
  }
  return factory
}

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise

  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDBFactory().open(GUEST_DATABASE_NAME, GUEST_DATABASE_VERSION)
    } catch (error) {
      reject(error)
      return
    }

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(WORKOUTS_STORE)) {
        const store = db.createObjectStore(WORKOUTS_STORE, { keyPath: 'id' })
        store.createIndex('date', 'date', { unique: false })
      }
      if (!db.objectStoreNames.contains(DAILY_STORE)) {
        db.createObjectStore(DAILY_STORE, { keyPath: 'date' })
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        databasePromise = null
        migrationPromise = null
      }
      resolve(db)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('Could not open guest storage'))
    }
  })

  // Assign before attaching the rejection handler: even a synchronous open
  // exception must clear the cache after the assignment has completed.
  databasePromise = opening
  void opening.catch(() => {
    if (databasePromise === opening) databasePromise = null
  })
  return opening
}

/** Ignore only duplicate-key races; all other request errors abort the import. */
function ignoreDuplicate(request: IDBRequest<IDBValidKey>): void {
  request.onerror = (event) => {
    if (request.error?.name === 'ConstraintError') {
      event.preventDefault()
      event.stopPropagation()
    }
  }
}

function addWithoutOverwrite(
  store: IDBObjectStore,
  value: WorkoutRecord | DailyMetric | MetaRecord,
): void {
  ignoreDuplicate(store.add(value))
}

/**
 * Import in one readwrite transaction. Reads are queued together, then missing
 * records are added from the final read callback while the transaction is active.
 */
function migrateLegacyData(db: IDBDatabase): Promise<void> {
  return new Promise((resolve, reject) => {
    // Promise executors convert a legacy read exception into a rejection;
    // readyDatabase clears its migration cache so the next operation retries.
    const legacy = readLegacyData()
    const transaction = db.transaction([...STORES], 'readwrite')
    const workoutStore = transaction.objectStore(WORKOUTS_STORE)
    const dailyStore = transaction.objectStore(DAILY_STORE)
    const metaStore = transaction.objectStore(META_STORE)

    transaction.oncomplete = () => resolve()
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Guest storage migration aborted'))

    const markerRequest = metaStore.get(MIGRATION_META_KEY)
    const workoutsRequest = workoutStore.getAll() as IDBRequest<WorkoutRecord[]>
    const dailyRequest = dailyStore.getAll() as IDBRequest<DailyMetric[]>
    const metaRequest = metaStore.getAll() as IDBRequest<MetaRecord[]>

    let pendingReads = 4
    let marker: MetaRecord | undefined
    let existingWorkouts: WorkoutRecord[] = []
    let existingDaily: DailyMetric[] = []
    let existingMeta: MetaRecord[] = []

    const finishReads = () => {
      pendingReads -= 1
      if (pendingReads !== 0 || marker) return

      const workoutIds = new Set(existingWorkouts.map((record) => record.id))
      const dailyDates = new Set(existingDaily.map((metric) => metric.date))
      const metaKeys = new Set(existingMeta.map((record) => record.key))
      let nextOrder = existingWorkouts.reduce(
        (maximum, record) => Math.max(maximum, (record.order ?? -1) + 1),
        0,
      )

      for (const workout of legacy.workouts) {
        if (workoutIds.has(workout.id)) continue
        workoutIds.add(workout.id)
        addWithoutOverwrite(workoutStore, {
          id: workout.id,
          date: workout.date,
          order: nextOrder,
          value: workout,
        })
        nextOrder += 1
      }

      for (const metric of legacy.daily) {
        if (dailyDates.has(metric.date)) continue
        dailyDates.add(metric.date)
        addWithoutOverwrite(dailyStore, metric)
      }

      if (legacy.settings !== undefined && !metaKeys.has(SETTINGS_META_KEY)) {
        metaKeys.add(SETTINGS_META_KEY)
        addWithoutOverwrite(metaStore, {
          key: SETTINGS_META_KEY,
          value: legacy.settings,
        })
      }
      if (legacy.preferredNames !== undefined && !metaKeys.has(PREFERRED_EXERCISES_META_KEY)) {
        metaKeys.add(PREFERRED_EXERCISES_META_KEY)
        addWithoutOverwrite(metaStore, {
          key: PREFERRED_EXERCISES_META_KEY,
          value: legacy.preferredNames,
        })
      }

      // This marker is written even when there was nothing to import, so a
      // later legacy-key change cannot unexpectedly overwrite new IndexedDB data.
      addWithoutOverwrite(metaStore, { key: MIGRATION_META_KEY, value: 1 })
    }

    markerRequest.onsuccess = () => {
      marker = markerRequest.result as MetaRecord | undefined
      finishReads()
    }
    workoutsRequest.onsuccess = () => {
      existingWorkouts = workoutsRequest.result
      finishReads()
    }
    dailyRequest.onsuccess = () => {
      existingDaily = dailyRequest.result
      finishReads()
    }
    metaRequest.onsuccess = () => {
      existingMeta = metaRequest.result
      finishReads()
    }
  })
}

async function readyDatabase(): Promise<IDBDatabase> {
  const db = await openDatabase()
  if (!migrationPromise) {
    migrationPromise = migrateLegacyData(db).catch((error: unknown) => {
      migrationPromise = null
      throw error
    })
  }
  await migrationPromise
  return db
}

async function execute<T>(
  storeName: (typeof STORES)[number],
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await readyDatabase()
  const transaction = db.transaction(storeName, mode)
  const completion = transactionDone(transaction)
  let request: IDBRequest<T>
  try {
    request = action(transaction.objectStore(storeName))
  } catch (error) {
    transaction.abort()
    await completion.catch(() => {})
    throw error
  }
  const [result] = await Promise.all([requestResult(request), completion])
  return result
}

async function readMeta<T>(key: string): Promise<T | undefined> {
  const record = await execute<MetaRecord | undefined>(META_STORE, 'readonly', (store) =>
    store.get(key),
  )
  return record?.value as T | undefined
}

async function writeMeta(key: string, value: unknown): Promise<void> {
  await execute(META_STORE, 'readwrite', (store) => store.put({ key, value }))
}

/** Return guest workouts in their original insertion order. */
export async function listGuestWorkouts(): Promise<HistoryWorkout[]> {
  const records = await execute<WorkoutRecord[]>(WORKOUTS_STORE, 'readonly', (store) =>
    store.getAll(),
  )
  return records
    .map((record, index) => ({ record, index }))
    .sort(
      (a, b) =>
        (a.record.order ?? a.index) - (b.record.order ?? b.index) || a.index - b.index,
    )
    .map(({ record }) => ({ ...record.value, id: record.id, date: record.date }))
}

export async function putGuestWorkout(workout: HistoryWorkout): Promise<void> {
  const db = await readyDatabase()
  const transaction = db.transaction(WORKOUTS_STORE, 'readwrite')
  const completion = transactionDone(transaction)
  const store = transaction.objectStore(WORKOUTS_STORE)
  const request = store.getAll() as IDBRequest<WorkoutRecord[]>
  request.onsuccess = () => {
    // Readwrite transactions are serialized, so this also gives simultaneous
    // saves distinct, stable positions without a separate counter record.
    const order = request.result.reduce(
      (maximum, record) => Math.max(maximum, (record.order ?? -1) + 1),
      0,
    )
    store.put({ id: workout.id, date: workout.date, order, value: workout })
  }
  request.onerror = () => {
    // transactionDone rejects with the transaction error.
  }
  await completion
}

export async function deleteGuestWorkout(workoutId: string): Promise<void> {
  await execute(WORKOUTS_STORE, 'readwrite', (store) => store.delete(workoutId))
}

export async function getGuestDailyMetric(date: string): Promise<DailyMetric | null> {
  const metric = await execute<DailyMetric | undefined>(DAILY_STORE, 'readonly', (store) =>
    store.get(date),
  )
  return metric ?? null
}

export async function putGuestDailyMetric(metric: DailyMetric): Promise<void> {
  await execute(DAILY_STORE, 'readwrite', (store) => store.put(metric))
}

export async function listGuestDailyMetrics(): Promise<DailyMetric[]> {
  return execute<DailyMetric[]>(DAILY_STORE, 'readonly', (store) => store.getAll())
}

export async function getGuestSettings(): Promise<Settings | undefined> {
  return readMeta<Settings>(SETTINGS_META_KEY)
}

export async function putGuestSettings(settings: Settings): Promise<void> {
  await writeMeta(SETTINGS_META_KEY, settings)
}

export async function getGuestPreferredExerciseNames(): Promise<string[] | undefined> {
  return readMeta<string[]>(PREFERRED_EXERCISES_META_KEY)
}

export async function putGuestPreferredExerciseNames(names: string[]): Promise<void> {
  await writeMeta(PREFERRED_EXERCISES_META_KEY, names)
}

function emptyRestoreResult(): GuestRestoreResult {
  return {
    workoutsAdded: 0,
    workoutsSkipped: 0,
    dailyAdded: 0,
    dailySkipped: 0,
    settingsChanged: false,
    preferencesChanged: false,
  }
}

function workoutNaturalKey(workout: HistoryWorkout): string {
  return JSON.stringify([workout.date, workout.name])
}

/** Merge without overwriting existing user data and report duplicate counts. */
export async function mergeGuestData(
  data: GuestDataPatch,
  options: { workoutConflict?: 'id' | 'natural-key' } = {},
): Promise<GuestRestoreResult> {
  const db = await readyDatabase()
  const workoutConflict = options.workoutConflict ?? 'id'

  return new Promise((resolve, reject) => {
    const transaction = db.transaction([...STORES], 'readwrite')
    const workoutStore = transaction.objectStore(WORKOUTS_STORE)
    const dailyStore = transaction.objectStore(DAILY_STORE)
    const metaStore = transaction.objectStore(META_STORE)
    const result = emptyRestoreResult()

    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Guest data merge aborted'))

    const workoutsRequest = workoutStore.getAll() as IDBRequest<WorkoutRecord[]>
    const dailyRequest = dailyStore.getAll() as IDBRequest<DailyMetric[]>
    const metaRequest = metaStore.getAll() as IDBRequest<MetaRecord[]>
    let pendingReads = 3
    let existingWorkouts: WorkoutRecord[] = []
    let existingDaily: DailyMetric[] = []
    let existingMeta: MetaRecord[] = []

    const finishReads = () => {
      pendingReads -= 1
      if (pendingReads !== 0) return

      const workoutIds = new Set(existingWorkouts.map((record) => record.id))
      const workoutKeys = new Set(
        existingWorkouts.map((record) => workoutNaturalKey(record.value)),
      )
      const dailyDates = new Set(existingDaily.map((metric) => metric.date))
      const metaKeys = new Set(existingMeta.map((record) => record.key))
      let nextOrder = existingWorkouts.reduce(
        (maximum, record) => Math.max(maximum, (record.order ?? -1) + 1),
        0,
      )

      for (const workout of data.workouts ?? []) {
        const naturalKey = workoutNaturalKey(workout)
        const duplicate =
          workoutIds.has(workout.id) ||
          (workoutConflict === 'natural-key' && workoutKeys.has(naturalKey))
        if (duplicate) {
          result.workoutsSkipped += 1
          continue
        }
        addWithoutOverwrite(workoutStore, {
          id: workout.id,
          date: workout.date,
          order: nextOrder,
          value: workout,
        })
        nextOrder += 1
        workoutIds.add(workout.id)
        workoutKeys.add(naturalKey)
        result.workoutsAdded += 1
      }

      for (const metric of data.dailyMetrics ?? []) {
        if (dailyDates.has(metric.date)) {
          result.dailySkipped += 1
          continue
        }
        addWithoutOverwrite(dailyStore, metric)
        dailyDates.add(metric.date)
        result.dailyAdded += 1
      }

      if (data.settings !== undefined && !metaKeys.has(SETTINGS_META_KEY)) {
        addWithoutOverwrite(metaStore, { key: SETTINGS_META_KEY, value: data.settings })
        metaKeys.add(SETTINGS_META_KEY)
        result.settingsChanged = true
      }
      if (
        data.preferredExerciseNames !== undefined &&
        !metaKeys.has(PREFERRED_EXERCISES_META_KEY)
      ) {
        addWithoutOverwrite(metaStore, {
          key: PREFERRED_EXERCISES_META_KEY,
          value: data.preferredExerciseNames,
        })
        metaKeys.add(PREFERRED_EXERCISES_META_KEY)
        result.preferencesChanged = true
      }
    }

    workoutsRequest.onsuccess = () => {
      existingWorkouts = workoutsRequest.result
      finishReads()
    }
    dailyRequest.onsuccess = () => {
      existingDaily = dailyRequest.result
      finishReads()
    }
    metaRequest.onsuccess = () => {
      existingMeta = metaRequest.result
      finishReads()
    }
  })
}

/** Atomically replace local data while retaining the legacy-migration marker. */
export async function replaceGuestData(data: GuestDataSnapshot): Promise<GuestRestoreResult> {
  const db = await readyDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([...STORES], 'readwrite')
    const workoutStore = transaction.objectStore(WORKOUTS_STORE)
    const dailyStore = transaction.objectStore(DAILY_STORE)
    const metaStore = transaction.objectStore(META_STORE)

    transaction.oncomplete = () =>
      resolve({
        workoutsAdded: data.workouts.length,
        workoutsSkipped: 0,
        dailyAdded: data.dailyMetrics.length,
        dailySkipped: 0,
        settingsChanged: true,
        preferencesChanged: true,
      })
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Guest data replacement aborted'))

    workoutStore.clear()
    dailyStore.clear()
    data.workouts.forEach((workout, order) => {
      workoutStore.put({ id: workout.id, date: workout.date, order, value: workout })
    })
    data.dailyMetrics.forEach((metric) => dailyStore.put(metric))
    metaStore.put({ key: SETTINGS_META_KEY, value: data.settings })
    metaStore.put({
      key: PREFERRED_EXERCISES_META_KEY,
      value: data.preferredExerciseNames,
    })
  })
}

/** Close and remove the test database between Vitest cases. Not used by screens. */
export async function resetGuestStorageForTests(): Promise<void> {
  const pendingDatabase = databasePromise
  databasePromise = null
  migrationPromise = null
  if (pendingDatabase) {
    try {
      const db = await pendingDatabase
      db.close()
    } catch {
      // A failed open has no connection to close.
    }
  }

  const factory = globalThis.indexedDB
  if (!factory) return
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(GUEST_DATABASE_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error('Could not reset guest storage'))
    request.onblocked = () => reject(new Error('Guest storage reset was blocked'))
  })
}
