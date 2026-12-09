export const blocks = ['LEGS', 'PUSH', 'PULL', 'CORE', 'OTHER'] as const
export type Block = typeof blocks[number]
export const modes = { weighted: '次数 × 重量', reps: '仅次数', timed: '计时' } as const
export type Mode = keyof typeof modes
export type Unit = 'kg' | 'lb'
export type Exercise = { id: string; name: string; mode?: Mode; block?: Block }
type SetBase = { id: string; exerciseId: string; name: string; doneAt: number; segmentId?: string; block?: Block }
export type SetValue =
  | { mode?: 'weighted'; reps: number; weight: number; unit: Unit }
  | { mode: 'reps'; reps: number }
  | { mode: 'timed'; seconds: number }
export type SetRecord = SetBase & SetValue
type WorkoutSummary = { end: number; elapsedMs: number }
export type Workout = {
  id?: string
  start: number
  block?: Block
  blocks?: Block[]
  sets: SetRecord[]
  exerciseOrder?: string[]
  exercises?: Exercise[]
  summary?: WorkoutSummary
  resumed?: { id: string; start: number; previous: WorkoutSummary }
}

export function workoutBlocks(workout: Workout) {
  return workout.blocks ?? (workout.block ? [workout.block] : [])
}

export function trainedBlocks(workout: Workout) {
  const recorded = new Set(workout.sets.map(set => set.block ?? workout.block))
  return workoutBlocks(workout).filter(block => recorded.has(block))
}

export function workoutKey(workout: Workout) {
  // Older completed workouts always have at least one recorded set.
  return workout.id ?? 'legacy:' + workout.sets[0]?.id
}

export function recordedExercises(workout: Workout) {
  const fromSets = new Map<string, Exercise>()
  for (const set of workout.sets) {
    fromSets.set(set.exerciseId, { id: set.exerciseId, name: set.name, mode: set.mode, block: set.block })
  }
  const exercises = workout.exercises ?? []
  for (const exercise of exercises) fromSets.delete(exercise.id)
  return [...exercises, ...fromSets.values()]
}

export function trainingExerciseOrder(sets: SetRecord[], previous: string[] = []) {
  const remaining = new Set(sets.map(set => set.exerciseId))
  return [...previous.filter(id => remaining.delete(id)), ...remaining]
}

export function workoutSummary(workout: Workout): WorkoutSummary {
  const resumed = workout.resumed
  if (resumed) {
    const last = workout.sets.reduce<number | null>((end, set) =>
      set.segmentId === resumed.id ? Math.max(end ?? resumed.start, set.doneAt) : end, null)
    return last === null ? resumed.previous : {
      end: Math.max(resumed.previous.end, last),
      elapsedMs: resumed.previous.elapsedMs + (last - resumed.start),
    }
  }
  if (workout.summary) return workout.summary
  const end = workout.sets.reduce((latest, set) => Math.max(latest, set.doneAt), workout.start)
  return { end, elapsedMs: end - workout.start }
}

export function runningWorkoutTime(workout: Workout, now: number) {
  const resumed = workout.resumed
  return (resumed?.previous.elapsedMs ?? 0) + Math.max(0, now - (resumed?.start ?? workout.start))
}
export type ActiveTimer = { exercise: Exercise; elapsedMs: number; runningSince: number | null }
type Library = Record<Block, Exercise[]>
export type Data = {
  revision: number
  lastBackupAt?: number
  settings?: Record<string, unknown>
  defaultsInitialized?: boolean
  library: Library
  history: Workout[]
  workout: Workout | null
  timer: ActiveTimer | null
}

const defaults: Record<Block, string[]> = {
  PUSH: ['平板卧推', '实力推', '侧平举', '绳索下压'],
  PULL: ['高位下拉', '坐姿划船', '引体向上', '哑铃弯举'],
  LEGS: ['杠铃深蹲', '传统硬拉', '直腿硬拉', '保加利亚分腿蹲'],
  CORE: ['负重卷腹'],
  OTHER: [],
}
const empty: Data = {
  revision: 0, library: { LEGS: [], PUSH: [], PULL: [], CORE: [], OTHER: [] },
  history: [], workout: null, timer: null,
}

export function isFreshData(data: Data) {
  return data.revision === 1 && !data.history.length && !data.workout && !data.settings && !data.lastBackupAt &&
    blocks.every(block => data.library[block].length === defaults[block].length &&
      data.library[block].every((item, index) => item.id === 'default-' + block + '-' + index &&
        item.name === defaults[block][index] && item.mode === (item.name === '引体向上' ? 'reps' : 'weighted')))
}
const databaseName = 'workout-log'
const databaseVersion = 1
const storeName = 'training'
const snapshotKey = 'snapshot'

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion)
    // Future schema migrations belong in this upgrade transaction. Abort on any failure.
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) request.result.createObjectStore(storeName)
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('关闭其他 Workout Log 窗口后再试。'))
  })
}

function update(db: IDBDatabase, change: (current: Data) => Data): Promise<Data> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite')
    const store = transaction.objectStore(storeName)
    const request = store.get(snapshotKey)
    let next: Data
    let failure: unknown
    request.onsuccess = () => {
      try {
        const current: Data = request.result ?? empty
        next = change(current)
        if (next !== current) store.put(next, snapshotKey)
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(next)
    transaction.onabort = () => reject(failure ?? transaction.error)
  })
}

export function loadData(db: IDBDatabase) {
  return update(db, current => {
    if (current.defaultsInitialized) return current
    const library = { ...current.library }
    for (const block of blocks) {
      const existing = library[block] ?? []
      const additions = defaults[block].flatMap((name, index) => {
        const id = 'default-' + block + '-' + index
        if (existing.some(item => item.id === id || item.name.trim() === name)) return []
        const mode: Mode = name === '引体向上' ? 'reps' : 'weighted'
        return [{ id, name, mode }]
      })
      library[block] = [...existing, ...additions]
    }
    return { ...current, library, defaultsInitialized: true, revision: (current.revision ?? 0) + 1 }
  })
}

export class DataConflict extends Error {}

export function hasSavedWorkout(db: IDBDatabase): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).get(snapshotKey)
    request.onsuccess = () => resolve(Boolean(request.result?.workout))
    request.onerror = () => reject(request.error)
  })
}

export function saveData(db: IDBDatabase, data: Data) {
  return update(db, current => {
    if (data.revision !== current.revision) throw new DataConflict()
    return { ...data, revision: data.revision + 1 }
  })
}

export function elapsedTimer(timer: ActiveTimer, now: number) {
  return timer.elapsedMs + (timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince))
}
