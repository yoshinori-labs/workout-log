import { blocks, isFreshData, workoutBlocks, workoutKey } from './data'
import type { Data, Workout } from './data'

const format = 'workout-log-backup'
const version = 1
type JSONRecord = Record<string, unknown>
const obj = (x: unknown): x is JSONRecord => typeof x === 'object' && x !== null && !Array.isArray(x)
const text = (x: unknown) => typeof x === 'string' && x.trim().length > 0
const number = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0
const integer = (x: unknown) => number(x) && Number.isSafeInteger(x)
const timestamp = (x: unknown) => integer(x) && (x as number) <= 8.64e15
const block = (x: unknown) => blocks.some(item => item === x)
const optional = (x: unknown, check: (x: unknown) => boolean) => x === undefined || check(x)
const unique = (ids: unknown[]) => new Set(ids).size === ids.length
const mode = (x: unknown) => x === 'weighted' || x === 'reps' || x === 'timed'
const exercise = (x: unknown): boolean => obj(x) && text(x.id) && text(x.name) && optional(x.mode, mode) && optional(x.block, block)
const summary = (x: unknown): boolean => obj(x) && timestamp(x.end) && integer(x.elapsedMs)
const positive = (x: unknown) => integer(x) && (x as number) > 0
function set(x: unknown) {
  if (!obj(x) || !text(x.id) || !text(x.exerciseId) || !text(x.name) || !timestamp(x.doneAt) ||
      !optional(x.block, block) || !optional(x.segmentId, text) || !optional(x.mode, mode)) return false
  if (x.mode === 'timed') return positive(x.seconds)
  if (x.mode === 'reps') return positive(x.reps)
  return positive(x.reps) && number(x.weight) && (x.unit === 'kg' || x.unit === 'lb')
}
function validWorkout(x: unknown): x is Workout {
  if (!obj(x) || !timestamp(x.start) || !optional(x.id, text) || !optional(x.block, block) ||
      !optional(x.blocks, v => Array.isArray(v) && v.every(block) && unique(v)) ||
      !optional(x.exerciseOrder, v => Array.isArray(v) && v.every(text) && unique(v)) ||
      !optional(x.exercises, v => Array.isArray(v) && v.every(exercise) && unique(v.map(e => e.id))) ||
      !optional(x.summary, summary) || !optional(x.resumed, v => obj(v) && text(v.id) && timestamp(v.start) && summary(v.previous)) ||
      !Array.isArray(x.sets) || !x.sets.every(set) || !unique(x.sets.map(s => s.id))) return false
  const workout = x as unknown as Workout
  const sections = workoutBlocks(workout)
  return [...workout.sets, ...(workout.exercises ?? [])].every(item => sections.some(b => b === (item.block ?? workout.block)))
}
function validData(x: unknown): x is Data {
  if (!obj(x) || !integer(x.revision) || !optional(x.defaultsInitialized, v => typeof v === 'boolean') ||
      !optional(x.lastBackupAt, timestamp) || !optional(x.settings, obj) || !obj(x.library) ||
      Object.keys(x.library).length !== blocks.length ||
      !Array.isArray(x.history) || !x.history.every(v => validWorkout(v) && v.block && (v.id || v.sets.length)) ||
      !unique(x.history.map(workoutKey)) || !(x.workout === null || validWorkout(x.workout))) return false
  const library = x.library
  if (!blocks.every(b => Array.isArray(library[b]) && (library[b] as unknown[]).every(exercise))) return false
  const all = blocks.flatMap(b => library[b] as JSONRecord[])
  if (!unique(all.map(e => e.id))) return false
  if (x.timer === null) return true
  return Boolean(x.workout && obj(x.timer) && exercise(x.timer.exercise) && number(x.timer.elapsedMs) &&
    (x.timer.runningSince === null || timestamp(x.timer.runningSince)))
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (obj(value)) return '{' + Object.keys(value).sort().filter(key => value[key] !== undefined)
    .map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  return JSON.stringify(value)
}

async function sha256(value: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function makeBackup(data: Data) {
  const exportedAt = new Date().toISOString()
  const payload = { format, version, exportedAt, data }
  return new File([JSON.stringify({ ...payload, sha256: await sha256(payload) })],
    'workout-log-backup-' + exportedAt.replaceAll(':', '-') + '.json', { type: 'application/json' })
}

export async function readBackup(file: File) {
  const value: unknown = JSON.parse(await file.text())
  if (!obj(value) || value.format !== format || value.version !== version ||
      typeof value.exportedAt !== 'string' || !Number.isFinite(Date.parse(value.exportedAt)) ||
      typeof value.sha256 !== 'string' || !validData(value.data)) throw new Error('备份格式无效或版本不受支持。')
  const { exportedAt, data } = value
  if (await sha256({ format, version, exportedAt, data }) !== value.sha256) throw new Error('备份校验失败，文件可能已损坏。')
  return { exportedAt, data }
}

export function previewRestore(local: Data, incoming: Data) {
  const pristine = isFreshData(local)
  const next: Data = { ...(pristine ? incoming : local), revision: local.revision, history: [...local.history], library: { ...local.library } }
  const conflicts: string[] = []
  let added = 0
  let duplicates = 0
  const existing = new Map(local.history.map(item => [workoutKey(item), item]))
  for (const item of incoming.history) {
    const id = workoutKey(item)
    const found = existing.get(id)
    if (!found && local.workout?.id === id) {
      conflicts.push('训练记录与本地进行中的训练冲突')
    } else if (!found) {
      next.history.push(item)
      added++
    } else if (canonical(found) === canonical(item)) duplicates++
    else conflicts.push('训练记录 · ' + new Date(item.start).toLocaleString())
  }
  if (pristine) {
    next.history = incoming.history
    next.library = incoming.library
  }
  else {
    next.history.sort((a, b) => b.start - a.start)
    const localExercises = new Map(blocks.flatMap(b => local.library[b].map(item => [item.id, { block: b, item }] as const)))
    for (const b of blocks) {
      const additions = incoming.library[b].filter(item => {
        const found = localExercises.get(item.id)
        if (!found) return true
        if (found.block !== b || canonical(found.item) !== canonical(item)) conflicts.push('动作 · ' + item.name)
        return false
      })
      next.library[b] = [...local.library[b], ...additions]
    }
  }
  if (incoming.workout) {
    if (local.workout && (canonical(incoming.workout) !== canonical(local.workout) || canonical(incoming.timer) !== canonical(local.timer))) {
      conflicts.push('进行中的训练或动作计时')
    } else if (!local.workout) {
      const id = incoming.workout.id
      const finished = id ? existing.get(id) : undefined
      const original = incoming.history.find(item => workoutKey(item) === id)
      if (finished && (!incoming.workout.resumed || !original || canonical(finished) !== canonical(original))) {
        conflicts.push('备份中的进行中训练与本地已结束训练冲突')
      } else {
        next.workout = incoming.workout
        next.timer = incoming.timer
      }
    }
  }
  if (incoming.settings) {
    next.settings = { ...local.settings }
    for (const [key, value] of Object.entries(incoming.settings)) {
      if (local.settings && Object.hasOwn(local.settings, key) && canonical(local.settings[key]) !== canonical(value)) conflicts.push('设置 · ' + key)
      else next.settings = { ...next.settings, [key]: value }
    }
  }
  if (incoming.lastBackupAt !== undefined) next.lastBackupAt = Math.max(local.lastBackupAt ?? 0, incoming.lastBackupAt)
  return { next, conflicts, added, duplicates }
}
