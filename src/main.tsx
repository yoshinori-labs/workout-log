import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { blocks, DataConflict, elapsedTimer, hasSavedWorkout, loadData, modes, openDatabase, recordedExercises, runningWorkoutTime, saveData, trainedBlocks, trainingExerciseOrder, workoutBlocks, workoutKey, workoutSummary } from './data'
import { appVersion, useAppUpdate } from './app-update'
import { BackupSettings } from './backup-settings'
import type { Block, Data, Exercise, Mode, SetRecord, SetValue, Unit, Workout } from './data'
import './style.css'

const labels: Record<Block, string> = { LEGS: '腿', PUSH: '推', PULL: '拉', CORE: '核心', OTHER: '功能性训练' }

function blockName(block: Block | undefined) {
  return block === 'OTHER' ? 'FUNCTIONAL' : block ?? ''
}
type Screen = 'home' | 'blocks' | 'list' | 'record' | 'calendar' | 'detail' | 'settings'

const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' })
const fullDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
const monthDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' })
const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function makeId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  return parts.map(part => String(part).padStart(2, '0')).join(':')
}

function isToday(start: number) {
  return new Date(start).toDateString() === new Date().toDateString()
}

function SetLine({ set, index }: { set: SetRecord; index: number }) {
  let value: string
  if (set.mode === 'timed') value = formatSeconds(set.seconds)
  else if (set.mode === 'reps') value = set.reps + '次'
  else value = set.reps + ' × ' + set.weight + ' ' + set.unit
  return <><span className="muted">第{index + 1}组</span><strong>{value}</strong></>
}

function PreviousWorkout({ workout, exerciseId }: { workout: Workout | null | undefined; exerciseId: string }) {
  const [expanded, setExpanded] = useState(false)
  if (!workout) return <section className="card"><h2>暂无历史记录</h2></section>

  const sets = workout.sets.filter(set => set.exerciseId === exerciseId)
  const foldable = sets.length > 2
  const rows = sets.map((set, index) => ({ set, index }))
  const visible = foldable && !expanded ? [rows[0], rows[rows.length - 1]] : rows

  return <section className="card">
    <h2>上次训练 · {date.format(workout.start)} · 共 {sets.length} 组</h2>
    <div id="previous-workout-sets">
      {visible.map(({ set, index }) => <div className="set-row" key={set.id}><SetLine set={set} index={index} /></div>)}
    </div>
    {foldable && <button className="quiet" aria-expanded={expanded} aria-controls="previous-workout-sets" onClick={() => setExpanded(!expanded)}>
      {expanded ? '收起记录' : '展开全部记录'}
    </button>}
  </section>
}

function formatSeconds(seconds: number) {
  return Math.floor(seconds / 60) + '分' + String(seconds % 60).padStart(2, '0') + '秒'
}

function TimedTotal({ sets }: { sets: SetRecord[] }) {
  const seconds = sets.reduce((sum, set) => set.mode === 'timed' ? sum + set.seconds : sum, 0)
  return seconds > 0 ? <p className="timed-total">累计时长 <strong>{formatSeconds(seconds)}</strong></p> : null
}

function WorkoutDetails({ workout }: { workout: Workout }) {
  const { end, elapsedMs } = workoutSummary(workout)
  const sections = trainedBlocks(workout)
  const recorded = recordedExercises(workout)
  return <div className="stack">
    <dl className="card details">
      <div><dt>开始时间</dt><dd>{time.format(workout.start)}</dd></div>
      <div><dt>实际结束时间</dt><dd>{end >= new Date(workout.start).setHours(24, 0, 0, 0) ? fullDate.format(end) + ' ' : ''}{time.format(end)}</dd></div>
      <div><dt>训练时长</dt><dd>{duration(elapsedMs)}</dd></div>
    </dl>
    {sections.map(block => {
      const exercises = recorded.filter(item => (item.block ?? workout.block) === block)
      return exercises.length > 0 && <div className="stack" key={block}>
        {sections.length > 1 && <h3>{blockName(block)}</h3>}
        {exercises.map(exercise => {
          const sets = workout.sets.filter(set => set.exerciseId === exercise.id)
          return <section className="card" key={exercise.id}><h3>{exercise.name}</h3>{sets.map((set, index) => <div className="set-row" key={set.id}><SetLine set={set} index={index} /></div>)}<TimedTotal sets={sets} /></section>
        })}
      </div>
    })}
  </div>
}

const calendarBlocks: Block[] = ['PUSH', 'PULL', 'LEGS', 'CORE', 'OTHER']
const weekdays = ['一', '二', '三', '四', '五', '六', '日']

function Calendar({ history, active, selected, setSelected, reopen, edit, remove }: {
  history: Workout[]
  active: Workout | null
  selected: Date
  setSelected: (date: Date) => void
  reopen: (item: Workout) => void
  edit: (item: Workout) => void
  remove: (item: Workout) => void
}) {
  const year = selected.getFullYear()
  const month = selected.getMonth()
  const firstDay = new Date(year, month, 1)
  const offset = (firstDay.getDay() + 6) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const byDay = new Map<number, Workout[]>()
  const totals: Record<Block, number> = { PUSH: 0, PULL: 0, LEGS: 0, CORE: 0, OTHER: 0 }

  for (const workout of history) {
    const start = new Date(workout.start)
    if (!workout.block || start.getFullYear() !== year || start.getMonth() !== month) continue
    const day = start.getDate()
    const workouts = byDay.get(day) ?? []
    workouts.push(workout)
    byDay.set(day, workouts)
    for (const block of trainedBlocks(workout)) totals[block]++
  }

  const selectedWorkouts = [...(byDay.get(selected.getDate()) ?? [])].sort((a, b) => b.start - a.start)
  return <>
    <h1>训练日历</h1>
    <section className="calendar" aria-label="月历">
      <div className="month-nav">
        <button className="quiet" aria-label="上个月" onClick={() => setSelected(new Date(year, month - 1, 1))}>‹</button>
        <h2 aria-live="polite">{monthDate.format(firstDay)}</h2>
        <button className="quiet" aria-label="下个月" onClick={() => setSelected(new Date(year, month + 1, 1))}>›</button>
      </div>
      <div className="calendar-grid">
        {weekdays.map(day => <span className="weekday" key={day}>周{day}</span>)}
        {Array.from({ length: offset }, (_, index) => <span key={'blank-' + index} />)}
        {Array.from({ length: days }, (_, index) => {
          const day = index + 1
          const dayDate = new Date(year, month, day)
          const workouts = byDay.get(day) ?? []
          const tags = new Map<Block, number>()
          for (const workout of workouts) {
            for (const block of trainedBlocks(workout)) tags.set(block, (tags.get(block) ?? 0) + 1)
          }
          const tagLabel = (block: Block, count: number) => blockName(block) + (count > 1 ? ' × ' + count : '')
          return <button className="calendar-day" aria-label={fullDate.format(dayDate) + (tags.size ? '，' + [...tags].map(([block, count]) => tagLabel(block, count)).join('、') : '')} aria-pressed={selected.getDate() === day} key={day} onClick={() => setSelected(dayDate)}>
            <span>{day}</span>
            {[...tags].map(([block, count]) => <span className={'block-tag ' + block} key={block}>{tagLabel(block, count)}</span>)}
          </button>
        })}
      </div>
    </section>
    <section className="stack" aria-label="月度统计">
      <h2>本月训练次数</h2>
      <dl className="card month-totals">{calendarBlocks.map(block => <div key={block}><dt className={'block-tag ' + block}>{blockName(block)}</dt><dd>{totals[block]} 次</dd></div>)}</dl>
    </section>
    <section className="stack" aria-labelledby="selected-date">
      <h2 id="selected-date" aria-live="polite">{fullDate.format(selected)}</h2>
      <p className="muted day-totals">当天训练 <strong>{selectedWorkouts.length} 场</strong> · 累计时长 <strong>{duration(selectedWorkouts.reduce((total, item) => total + workoutSummary(item).elapsedMs, 0))}</strong></p>
      {selectedWorkouts.length === 0 && <p className="empty">当天没有训练记录。</p>}
      {selectedWorkouts.map(item => <article className="stack" key={workoutKey(item)}>
        <div className="heading-row">
          <h3>{trainedBlocks(item).map(block => <span className={'block-tag ' + block} key={block}>{blockName(block)}</span>)}</h3>
          <div className="history-actions">
            {isToday(item.start) && <button className="quiet" disabled={Boolean(active)} onClick={() => reopen(item)}>重新开启训练</button>}
            <button className="quiet" disabled={active?.id === workoutKey(item)} onClick={() => edit(item)}>编辑记录</button>
            <button className="quiet danger" disabled={active?.id === workoutKey(item)} onClick={() => remove(item)}>删除训练</button>
          </div>
        </div>
        <WorkoutDetails workout={item} />
      </article>)}
      {active && selectedWorkouts.some(item => isToday(item.start) || active.id === workoutKey(item)) && <p className="muted">请先结束当前训练，再重新开启其他训练，或编辑、删除这场训练。</p>}
    </section>
  </>
}

function App({ database, initial }: { database: IDBDatabase; initial: Data }) {
  const [screen, setScreen] = useState<Screen>('home')
  const [data, setData] = useState(initial)
  const { library, workout: active, history, timer } = data
  const [calendarDate, setCalendarDate] = useState(() => new Date())
  const [historyKey, setHistoryKey] = useState<string | null>(null)
  const historical = historyKey ? history.find(item => workoutKey(item) === historyKey) : undefined
  const workout = historical ?? active
  const saving = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const update = useAppUpdate(async () => !saving.current && !await hasSavedWorkout(database))
  const [detail, setDetail] = useState<Workout | null>(null)
  const [now, setNow] = useState(Date.now)
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [editingSet, setEditingSet] = useState<string | null>(null)
  const [reps, setReps] = useState('')
  const [weight, setWeight] = useState('')
  const [unit, setUnit] = useState<Unit>('kg')
  const [secondsInput, setSecondsInput] = useState('')
  const [nameEditor, setNameEditor] = useState<{ id?: string; name: string; mode: Mode; block: Block } | null>(null)
  const [manage, setManage] = useState<Block | null>(null)
  const [addingBlock, setAddingBlock] = useState(false)
  const [previewBlock, setPreviewBlock] = useState<Block | null>(null)
  const [confirm, setConfirm] = useState<{ label: string; action: () => void } | null>(null)

  const block = workout?.block
  const trained = workout ? trainedBlocks(workout) : []
  const selectedBlocks = workout ? workoutBlocks(workout).filter(item => item === block || trained.includes(item)) : []
  const visibleBlocks = previewBlock && !selectedBlocks.includes(previewBlock) ? [...selectedBlocks, previewBlock] : selectedBlocks
  const remainingBlocks = blocks.filter(item => !visibleBlocks.includes(item))
  const workoutItems = workout ? recordedExercises(workout) : []
  const exerciseOrder = workout ? trainingExerciseOrder(workout.sets, workout.exerciseOrder) : []
  const itemsInBlock = (section: Block) => workoutItems.filter(item => (item.block ?? block) === section)
  const exercisesInBlock = (section: Block) => historical ? itemsInBlock(section) : library[section]
  const previous = exercise && history.find(item => workout?.id !== workoutKey(item) && item.sets.some(set => set.exerciseId === exercise.id))
  const existingSet = editingSet ? workout?.sets.find(set => set.id === editingSet) : undefined
  const mode = (existingSet ? existingSet.mode : exercise?.mode) ?? 'weighted'

  async function commit(patch: Partial<Data>, after?: () => void) {
    if (saving.current) return
    saving.current = true
    setPending(true)
    setError('')
    try {
      setData(await saveData(database, { ...data, ...patch }))
      after?.()
    } catch (failure) {
      setError(failure instanceof DataConflict ? '另一个窗口已保存数据。请关闭其他窗口后重新打开本页。' : '保存失败。请重试。')
    } finally {
      saving.current = false
      setPending(false)
    }
  }

  useEffect(() => {
    if (!active) return
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [active?.start])

  function go(next: Screen) {
    if (next !== 'record') setPreviewBlock(null)
    setScreen(next)
    setNameEditor(null)
    setManage(null)
    window.scrollTo(0, 0)
  }

  function start() {
    const start = Date.now()
    setNow(start)
    void navigator.storage?.persist?.().catch(() => {})
    void commit({ workout: { id: makeId(), start, sets: [] } }, () => go('blocks'))
  }

  function reopen(item: Workout) {
    if (active || !item.block || !isToday(item.start)) return
    const start = Date.now()
    const resumed = { id: makeId(), start, previous: workoutSummary(item) }
    setNow(start)
    void commit({ workout: { ...item, id: workoutKey(item), resumed }, timer: null }, () => go('list'))
  }

  function editHistory(item: Workout) {
    if (active?.id === workoutKey(item)) return
    setHistoryKey(workoutKey(item))
    setCalendarDate(new Date(item.start))
    go('list')
  }

  function removeHistory(item: Workout) {
    const id = workoutKey(item)
    if (active?.id === id) return
    setConfirm({
      label: '删除 ' + fullDate.format(item.start) + ' ' + time.format(item.start) + ' 的 ' + blockName(item.block) + ' 训练及其全部训练组？此操作无法撤销。',
      action: () => void commit({ history: history.filter(saved => workoutKey(saved) !== id) }),
    })
  }

  function saveWorkout(next: Workout, after?: () => void) {
    const ordered = { ...next, exerciseOrder: trainingExerciseOrder(next.sets, exerciseOrder) }
    if (historical) {
      const id = workoutKey(historical)
      const edited = { ...ordered, id, exercises: next.exercises ?? workoutItems, summary: workoutSummary(historical) }
      void commit({ history: history.map(item => workoutKey(item) === id ? edited : item) }, after)
    } else {
      void commit({ workout: ordered, timer: null }, after)
    }
  }

  function addBlock(section: Block) {
    if (!workout || !remainingBlocks.includes(section)) return
    setPreviewBlock(section)
    setAddingBlock(false)
  }

  function removeBlock(section: Block) {
    if (!workout) return
    const sets = workout.sets.filter(set => (set.block ?? workout.block) !== section)
    const remove = () => {
      if (!selectedBlocks.includes(section)) {
        setPreviewBlock(null)
        return
      }
      saveWorkout({
        ...workout,
        blocks: selectedBlocks.filter(block => block !== section),
        sets,
        exercises: (historical ? workoutItems : workout.exercises)?.filter(item => (item.block ?? workout.block) !== section),
      }, () => {
        if (previewBlock === section) setPreviewBlock(null)
        if (manage === section) setManage(null)
      })
    }
    if (sets.length === workout.sets.length) remove()
    else setConfirm({ label: '移除“' + blockName(section) + '”及本次训练中该板块的全部训练组？', action: remove })
  }

  function finish() {
    if (!workout) return
    if (!workout.resumed && !workout.sets.length) {
      cancel()
      return
    }
    const { resumed, ...record } = workout
    const finished = { ...record, id: workout.id ?? makeId(), summary: workoutSummary(workout) }
    const nextHistory = resumed
      ? history.map(item => workoutKey(item) === finished.id ? finished : item)
      : [finished, ...history]
    void commit({ history: nextHistory, workout: null, timer: null }, () => {
      setDetail(finished)
      setCalendarDate(new Date(finished.start))
      go('detail')
    })
  }

  function cancel() {
    setConfirm({ label: workout?.resumed ? '取消重新开启？上次保存的训练记录会保留。' : '取消本次训练？已记录的训练组将被丢弃。', action: () => {
      void commit({ workout: null, timer: null }, () => go('home'))
    } })
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = nameEditor?.name.trim()
    if (!name || !nameEditor) return
    const { id, mode, block } = nameEditor
    const exercises = exercisesInBlock(block)
    if (historical) {
      const item = { id: id ?? makeId(), name, mode, block }
      const updated = id ? workoutItems.map(exercise => exercise.id === id ? item : exercise) : [...workoutItems, item]
      const sets = historical.sets.map(set => set.exerciseId === id ? { ...set, name } : set)
      saveWorkout({ ...historical, exercises: updated, sets }, () => setNameEditor(null))
      return
    }
    if (id) {
      void commit({
        library: { ...library, [block]: exercises.map(item => item.id === id ? { ...item, name, mode } : item) },
        workout: workout && { ...workout, exercises: workout.exercises?.map(item => item.id === id ? { ...item, name, mode } : item), sets: workout.sets.map(set => set.exerciseId === id ? { ...set, name } : set) },
      }, () => setNameEditor(null))
    } else {
      void commit({ library: { ...library, [block]: [...exercises, { id: makeId(), name, mode }] } }, () => setNameEditor(null))
    }
  }

  function move(block: Block, index: number, offset: number) {
    const reordered = [...exercisesInBlock(block)]
    const target = index + offset
    if (target < 0 || target >= reordered.length) return
    const [item] = reordered.splice(index, 1)
    reordered.splice(target, 0, item)
    if (historical) saveWorkout({ ...historical, exercises: [...workoutItems.filter(item => (item.block ?? workout?.block) !== block), ...reordered] })
    else void commit({ library: { ...library, [block]: reordered } })
  }

  function removeExercise(block: Block, item: Exercise) {
    const remaining = exercisesInBlock(block).filter(saved => saved.id !== item.id)
    setConfirm({
      label: historical ? '删除本次训练中的“' + item.name + '”及其训练组？' : '从动作库删除“' + item.name + '”？',
      action: () => {
        if (historical) saveWorkout({ ...historical, exercises: workoutItems.filter(saved => saved.id !== item.id), sets: historical.sets.filter(set => set.exerciseId !== item.id) })
        else void commit({ library: { ...library, [block]: remaining } })
      },
    })
  }

  function record(item: Exercise, set?: SetRecord) {
    if (!historical && !set && item.mode === 'timed') {
      const startedAt = Date.now()
      void commit({ timer: { exercise: item, elapsedMs: 0, runningSince: startedAt } }, () => {
        setNow(startedAt)
        openRecord(item)
      })
      return
    }
    openRecord(item, set)
  }

  function openRecord(item: Exercise, set?: SetRecord) {
    setExercise(item)
    setEditingSet(set?.id ?? null)
    setReps(set && 'reps' in set ? String(set.reps) : '')
    setWeight(set && 'weight' in set ? String(set.weight) : '')
    setUnit(set && 'unit' in set ? set.unit : 'kg')
    setSecondsInput(set?.mode === 'timed' ? String(set.seconds) : '')
    go('record')
  }

  function saveSet(value: SetValue, doneAt = Date.now()) {
    if (!exercise || !workout) return
    const set: SetRecord = {
      ...value, id: existingSet?.id ?? makeId(), exerciseId: exercise.id,
      name: existingSet?.name ?? exercise.name, doneAt: existingSet?.doneAt ?? (historical ? workoutSummary(historical).end : doneAt),
      segmentId: existingSet ? existingSet.segmentId : workout.resumed?.id,
      block: existingSet?.block ?? exercise.block ?? workout.block,
    }
    const sets = existingSet ? workout.sets.map(item => item.id === set.id ? set : item) : [...workout.sets, set]
    const sections = workoutBlocks(workout)
    const nextBlocks = set.block && !sections.includes(set.block) ? [...sections, set.block] : workout.blocks
    saveWorkout({ ...workout, sets, blocks: nextBlocks }, () => go('list'))
  }

  function submitSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSaveSet) return
    if (mode === 'timed') saveSet({ mode, seconds: Number(secondsInput) })
    else if (mode === 'reps') saveSet({ mode, reps: count })
    else saveSet({ mode, reps: count, weight: load, unit })
  }

  function toggleTimer() {
    if (!timer) return
    const changedAt = Date.now()
    setNow(changedAt)
    void commit({ timer: timer.runningSince === null
      ? { ...timer, runningSince: changedAt }
      : { ...timer, runningSince: null, elapsedMs: elapsedTimer(timer, changedAt) } })
  }

  function finishTimer() {
    if (!timer) return
    const doneAt = Date.now()
    const seconds = Math.floor(elapsedTimer(timer, doneAt) / 1000)
    if (seconds > 0) saveSet({ mode: 'timed', seconds }, doneAt)
  }

  function removeSet(id: string) {
    if (!workout) return
    setConfirm({ label: '删除这组记录？', action: () => {
      saveWorkout({ ...workout, sets: workout.sets.filter(set => set.id !== id) })
    } })
  }

  function listedInBlock(block: Block, exercises: Exercise[]) {
    if (historical) return exercises
    const availableExercises = [
      ...exercises.map(item => workout?.exercises?.find(saved => saved.id === item.id) ?? item),
      ...itemsInBlock(block).filter(item => !exercises.some(saved => saved.id === item.id)),
    ]
    const remainingExercises = new Map(availableExercises.map(item => [item.id, item]))
    const trainedExercises = exerciseOrder.flatMap(id => {
      const item = remainingExercises.get(id)
      remainingExercises.delete(id)
      return item ? [item] : []
    })
    return [...trainedExercises, ...remainingExercises.values()]
  }
  const count = Number(reps)
  const load = Number(weight.replace(',', '.'))
  const positiveInteger = (value: string) => /^[0-9]+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0
  const canSaveSet = mode === 'timed' ? positiveInteger(secondsInput) : positiveInteger(reps) &&
    (mode !== 'weighted' || Boolean(weight.trim()) && Number.isFinite(load) && load >= 0)
  const activeTimer = screen === 'record' && !historical && !editingSet ? timer : null

  return <main className={screen === 'home' ? 'shell home' : 'shell'} aria-busy={pending || update.busy} inert={pending || update.busy}>
    {error && !nameEditor && <p className="storage-error" role="alert">{error}</p>}
    {screen === 'home' && <>
      <header className="top"><h1>Workout Log</h1></header>
      <div className="home-center">
        {workout && <p className="timer" aria-label="训练计时">{duration(runningWorkoutTime(workout, now))}</p>}
        <button className="primary" onClick={workout ? () => timer ? openRecord(timer.exercise) : go(block ? 'list' : 'blocks') : start}>{workout ? '继续训练' : '开始训练'}</button>
        {workout && <button className="quiet danger" onClick={cancel}>取消训练</button>}
      </div>
      <footer className="dock">
        <button className="quiet" onClick={() => go('calendar')}>训练日历</button>
        <button className="quiet" onClick={() => go('settings')}>设置与备份</button>
        <div className="update-controls">
          <span className="muted">版本 {appVersion}</span>
          {update.supported && <button className="quiet" onClick={() => void update.check(true)}>检查更新</button>}
        </div>
        {update.available && <p role="status">新版本 {update.available} 可用。{workout ? '结束训练后可更新。' : ''}</p>}
        {update.available && <button className="quiet" disabled={Boolean(workout)} onClick={() => void update.apply()}>立即更新</button>}
        {update.message && <p role="status">{update.message}</p>}
      </footer>
    </>}

    {screen === 'settings' && <>
      <header className="top"><button className="quiet back" onClick={() => go('home')}>首页</button></header>
      <h1>设置与备份</h1>
      <div className="update-controls">
        <span className="muted">版本 {appVersion}</span>
        {update.supported && <button className="quiet" onClick={() => void update.check(true)}>检查更新</button>}
        {update.available && <button className="quiet" disabled={Boolean(active)} onClick={() => void update.apply()}>立即更新</button>}
      </div>
      {update.message && <p role="status">{update.message}</p>}
      <BackupSettings data={data} save={commit} />
    </>}

    {historical && (screen === 'list' || screen === 'record') && <header className="training-bar">
      <button className="quiet back" onClick={() => {
        if (screen === 'record') go('list')
        else { setHistoryKey(null); go('calendar') }
      }}>{screen === 'record' ? '动作列表' : '训练日历'}</button>
      <strong>编辑记录</strong>
      {screen === 'list' ? <button className="quiet" onClick={() => { setHistoryKey(null); go('calendar') }}>完成编辑</button> : <span />}
    </header>}
    {!historical && (screen === 'blocks' || screen === 'list' || screen === 'record') && workout && <header className="training-bar">
      {activeTimer ? <span /> : <button className="quiet back" onClick={() => go(screen === 'record' ? 'list' : 'home')}>{screen === 'record' ? '动作列表' : '首页'}</button>}
      <span className="timer" aria-label="训练计时">{duration(runningWorkoutTime(workout, now))}</span>
      {screen === 'list' ? <button className="quiet" onClick={finish}>结束训练</button> : <span />}
    </header>}

    {screen === 'blocks' && workout && <>
      <h1>选择训练板块</h1>
      <div className="stack">{blocks.map(item => <button className="card block" key={item} onClick={() => {
        void commit({ workout: { ...workout, block: item } }, () => go('list'))
      }}><strong>{blockName(item)}</strong><span>{labels[item]} <span aria-hidden="true">›</span></span></button>)}</div>
    </>}

    {screen === 'list' && workout && block && <>
      {historical && <p className="muted">{fullDate.format(historical.start)} · {time.format(historical.start)}</p>}
      {visibleBlocks.map(block => {
        const exercises = exercisesInBlock(block)
        const listed = listedInBlock(block, exercises)
        return <section className="stack" aria-label={blockName(block)} key={block}>
          <div className="heading-row"><h1>{blockName(block)} <span className="muted">{labels[block]}</span></h1>
            <div className="history-actions">
              {exercises.length > 0 && <button className="quiet" onClick={() => setManage(manage === block ? null : block)}>{manage === block ? '完成' : '管理动作'}</button>}
              <button className="quiet danger" onClick={() => removeBlock(block)}>移除板块</button>
            </div>
          </div>
          {previewBlock === block && <button className="quiet" onClick={() => { setPreviewBlock(null); setManage(null) }}>退出此板块</button>}
          {listed.length === 0 && <p className="empty">还没有动作。添加一个动作开始记录。</p>}
          <div className="stack">{listed.map(item => {
            const index = exercises.findIndex(saved => saved.id === item.id)
            const sets = workout.sets.filter(set => set.exerciseId === item.id)
            return <section className="card" key={item.id}>
              <button className="exercise" onClick={() => record({ ...item, block })}><strong>{item.name}</strong><span>{historical ? '补录一组' : item.mode === 'timed' ? '开始计时' : '记录一组'} <span aria-hidden="true">›</span></span></button>
              {manage === block && index >= 0 && <div className="controls">
                <button className="quiet" onClick={() => { setError(''); setNameEditor({ ...item, block, mode: item.mode ?? 'weighted' }) }}>编辑</button>
                <button className="quiet" disabled={index === 0} onClick={() => move(block, index, -1)}>上移</button>
                <button className="quiet" disabled={index === exercises.length - 1} onClick={() => move(block, index, 1)}>下移</button>
                <button className="quiet danger" onClick={() => removeExercise(block, item)}>删除</button>
              </div>}
              {sets.map((set, setIndex) => <div className="set-row" key={set.id}>
                <SetLine set={set} index={setIndex} />
                <button className="quiet" aria-label={item.name + ' 第' + (setIndex + 1) + '组 编辑'} onClick={() => record({ ...item, block }, set)}>编辑</button>
                <button className="quiet danger" aria-label={item.name + ' 第' + (setIndex + 1) + '组 删除'} onClick={() => removeSet(set.id)}>删除</button>
              </div>)}
              <TimedTotal sets={sets} />
            </section>
      })}</div>
      <button className="primary" onClick={() => { setError(''); setNameEditor({ name: '', mode: 'weighted', block }) }}>＋ 添加动作</button>
      </section>
      })}
      {remainingBlocks.length > 0 && <footer className="dock"><button className="quiet" onClick={() => { setError(''); setAddingBlock(true) }}>＋ 添加训练板块</button></footer>}
    </>}

    {screen === 'record' && exercise && <>
      <h1>{exercise.name}</h1>
      {!historical && <PreviousWorkout key={exercise.id} workout={previous} exerciseId={exercise.id} />}
      {activeTimer ? <>
        <div className="card timer-panel">
          <p className="muted">动作计时</p>
          <p className="timer" aria-label="动作计时">{duration(elapsedTimer(activeTimer, now))}</p>
          <button className="quiet" onClick={toggleTimer}>{activeTimer.runningSince === null ? '继续' : '暂停'}</button>
        </div>
        <footer className="dock">
          <button className="primary" disabled={elapsedTimer(activeTimer, now) < 1000} onClick={finishTimer}>完成并记录</button>
          <button className="quiet danger" onClick={() => void commit({ timer: null }, () => go('list'))}>取消计时</button>
        </footer>
      </> : <form className="form-layout" onSubmit={submitSet}>
        <div className="card inputs">
          {mode === 'timed' ? <label>时长（秒）<input required inputMode="numeric" pattern="[0-9]+" value={secondsInput} onChange={event => setSecondsInput(event.target.value)} /></label> :
            <label>次数<input required inputMode="numeric" pattern="[0-9]+" placeholder="0" value={reps} onChange={event => setReps(event.target.value)} /></label>}
          {mode === 'weighted' && <>
            <label>重量<input required inputMode="decimal" placeholder="0" value={weight} onChange={event => setWeight(event.target.value)} /></label>
            <fieldset><legend>重量单位</legend><div className="segment">{(['kg', 'lb'] as const).map(option => <button type="button" aria-pressed={unit === option} key={option} onClick={() => setUnit(option)}>{option}</button>)}</div></fieldset>
          </>}
        </div>
        <footer className="dock"><button className="primary" disabled={!canSaveSet}>{editingSet ? '保存修改' : '确认记录'}</button></footer>
      </form>}
    </>}

    {(screen === 'calendar' || screen === 'detail') && <header className="top"><button className="quiet back" onClick={() => go(screen === 'detail' ? 'calendar' : 'home')}>{screen === 'detail' ? '训练日历' : '首页'}</button></header>}
    {screen === 'calendar' && <Calendar history={history} active={active} selected={calendarDate} setSelected={setCalendarDate} reopen={reopen} edit={editHistory} remove={removeHistory} />}
    {screen === 'detail' && detail && <>
      <div className="heading-row">
        <h1>{trainedBlocks(detail).map(blockName).join(' / ') || '训练记录'}</h1>
        <div className="history-actions">
          {isToday(detail.start) && <button className="quiet" onClick={() => reopen(detail)}>重新开启训练</button>}
          <button className="quiet" onClick={() => editHistory(detail)}>编辑记录</button>
        </div>
      </div>
      <p className="muted">{fullDate.format(detail.start)}</p>
      <WorkoutDetails workout={detail} />
    </>}

    {addingBlock && <Dialog title="添加训练板块" close={() => setAddingBlock(false)}>
      {remainingBlocks.map(block => <button className="card block" key={block} onClick={() => addBlock(block)}>
        <strong>{blockName(block)}</strong><span>{labels[block]}</span>
      </button>)}
      {error && <p className="storage-error" role="alert">{error}</p>}
    </Dialog>}
    {(nameEditor || confirm) && <Dialog title={confirm?.label ?? (nameEditor?.id ? '编辑动作' : '添加动作')} close={() => { setConfirm(null); setNameEditor(null) }}>
      {confirm ? <button className="primary destructive" onClick={() => { confirm.action(); setConfirm(null) }}>确认</button> :
        nameEditor && <form className="stack" onSubmit={saveName}>
          <label className="name-field">动作名称<input autoFocus required placeholder="例如：杠铃卧推" value={nameEditor.name} onChange={event => setNameEditor({ ...nameEditor, name: event.target.value })} /></label>
          <label>记录方式<select value={nameEditor.mode} onChange={event => setNameEditor({ ...nameEditor, mode: event.target.value as Mode })}>
            {Object.entries(modes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {error && <p className="storage-error" role="alert">{error}</p>}
          <button className="primary" disabled={!nameEditor.name.trim()}>保存动作</button>
        </form>}
    </Dialog>}
  </main>
}

function Dialog({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return <dialog className="sheet" ref={element => { if (element && !element.open) element.showModal() }} onCancel={event => { event.preventDefault(); close() }} aria-labelledby="dialog-title">
    <h2 id="dialog-title">{title}</h2>
    {children}
    <button className="quiet" onClick={close}>返回</button>
  </dialog>
}

const root = createRoot(document.getElementById('root')!)
root.render(<main className="shell"><p role="status">正在读取训练记录…</p></main>)
void openDatabase().then(async database => {
  try {
    root.render(<App database={database} initial={await loadData(database)} />)
  } catch (error) {
    database.close()
    throw error
  }
}).catch(() => {
  root.render(<main className="shell"><p role="alert">无法读取训练数据。请关闭其他 Workout Log 窗口后重试。</p><button className="primary" onClick={() => location.reload()}>重试</button></main>)
})
