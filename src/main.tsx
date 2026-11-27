import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

const blocks = ['LEGS', 'PUSH', 'PULL', 'CORE', 'OTHER'] as const
type Block = typeof blocks[number]
const labels: Record<Block, string> = { LEGS: '腿', PUSH: '推', PULL: '拉', CORE: '核心', OTHER: '其他' }
type Exercise = { id: string; name: string }
type SetRecord = { id: string; exerciseId: string; name: string; reps: number; weight: number; unit: 'kg' | 'lb'; doneAt: number }
type Workout = { start: number; block?: Block; sets: SetRecord[] }
type Screen = 'home' | 'blocks' | 'list' | 'record' | 'calendar' | 'detail'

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

function endOf(workout: Workout) {
  return workout.sets.reduce((end, set) => Math.max(end, set.doneAt), workout.start)
}

function SetLine({ set, index }: { set: SetRecord; index: number }) {
  return <><span className="muted">第{index + 1}组</span><strong>{set.reps} × {set.weight} {set.unit}</strong></>
}

function WorkoutDetails({ workout }: { workout: Workout }) {
  const end = endOf(workout)
  return <div className="stack">
    <dl className="card details">
      <div><dt>开始时间</dt><dd>{time.format(workout.start)}</dd></div>
      <div><dt>实际结束时间</dt><dd>{end >= new Date(workout.start).setHours(24, 0, 0, 0) ? fullDate.format(end) + ' ' : ''}{time.format(end)}</dd></div>
      <div><dt>训练时长</dt><dd>{duration(end - workout.start)}</dd></div>
    </dl>
    {[...new Set(workout.sets.map(set => set.exerciseId))].map(id => {
      const sets = workout.sets.filter(set => set.exerciseId === id)
      return <section className="card" key={id}><h3>{sets[0].name}</h3>{sets.map((set, index) => <div className="set-row" key={set.id}><SetLine set={set} index={index} /></div>)}</section>
    })}
  </div>
}

const calendarBlocks: Block[] = ['PUSH', 'PULL', 'LEGS', 'CORE', 'OTHER']
const weekdays = ['一', '二', '三', '四', '五', '六', '日']

function Calendar({ history }: { history: Workout[] }) {
  const [selected, setSelected] = useState(() => new Date())
  const year = selected.getFullYear()
  const month = selected.getMonth()
  const firstDay = new Date(year, month, 1)
  const offset = (firstDay.getDay() + 6) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const byDay = new Map<number, Workout[]>()
  const totals: Record<Block, number> = { PUSH: 0, PULL: 0, LEGS: 0, CORE: 0, OTHER: 0 }

  for (const workout of history) {
    const start = new Date(workout.start)
    if (!workout.block || !workout.sets.length || start.getFullYear() !== year || start.getMonth() !== month) continue
    const day = start.getDate()
    const workouts = byDay.get(day) ?? []
    workouts.push(workout)
    byDay.set(day, workouts)
    totals[workout.block]++
  }

  const selectedWorkouts = byDay.get(selected.getDate()) ?? []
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
          return <button className="calendar-day" aria-label={fullDate.format(dayDate) + (workouts.length ? '，' + workouts.map(item => item.block).join('、') : '')} aria-pressed={selected.getDate() === day} key={day} onClick={() => setSelected(dayDate)}>
            <span>{day}</span>
            {workouts.map(item => <span className={'block-tag ' + item.block} key={item.sets[0].id}>{item.block}</span>)}
          </button>
        })}
      </div>
    </section>
    <section className="stack" aria-label="月度统计">
      <h2>本月训练次数</h2>
      <dl className="card month-totals">{calendarBlocks.map(block => <div key={block}><dt className={'block-tag ' + block}>{block}</dt><dd>{totals[block]} 次</dd></div>)}</dl>
    </section>
    <section className="stack" aria-labelledby="selected-date">
      <h2 id="selected-date" aria-live="polite">{fullDate.format(selected)}</h2>
      {selectedWorkouts.length === 0 && <p className="empty">当天没有训练记录。</p>}
      {selectedWorkouts.map(item => <article className="stack" key={item.sets[0].id}>
        <h3><span className={'block-tag ' + item.block}>{item.block}</span></h3>
        <WorkoutDetails workout={item} />
      </article>)}
    </section>
  </>
}

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [library, setLibrary] = useState<Record<Block, Exercise[]>>({ LEGS: [], PUSH: [], PULL: [], CORE: [], OTHER: [] })
  const [workout, setWorkout] = useState<Workout | null>(null)
  const [history, setHistory] = useState<Workout[]>([])
  const [detail, setDetail] = useState<Workout | null>(null)
  const [now, setNow] = useState(Date.now)
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [editingSet, setEditingSet] = useState<string | null>(null)
  const [reps, setReps] = useState('')
  const [weight, setWeight] = useState('')
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg')
  const [nameEditor, setNameEditor] = useState<{ id?: string; name: string } | null>(null)
  const [manage, setManage] = useState(false)
  const [confirm, setConfirm] = useState<{ label: string; action: () => void } | null>(null)

  const block = workout?.block
  const exercises = block ? library[block] : []
  const previous = exercise && history.find(item => item.sets.some(set => set.exerciseId === exercise.id))

  useEffect(() => {
    if (!workout) return
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [workout?.start])

  function go(next: Screen) {
    setScreen(next)
    setNameEditor(null)
    setManage(false)
    window.scrollTo(0, 0)
  }

  function start() {
    const start = Date.now()
    setNow(start)
    setWorkout({ start, sets: [] })
    go('blocks')
  }

  function finish() {
    if (!workout) return
    if (!workout.sets.length) {
      cancel()
      return
    }
    setHistory([workout, ...history])
    setDetail(workout)
    setWorkout(null)
    go('detail')
  }

  function cancel() {
    setConfirm({ label: '取消本次训练？已记录的训练组将被丢弃。', action: () => {
      setWorkout(null)
      go('home')
    } })
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = nameEditor?.name.trim()
    if (!block || !name || !nameEditor) return
    const id = nameEditor.id
    if (id) {
      setLibrary({ ...library, [block]: exercises.map(item => item.id === id ? { ...item, name } : item) })
      if (workout) setWorkout({ ...workout, sets: workout.sets.map(set => set.exerciseId === id ? { ...set, name } : set) })
    } else {
      setLibrary({ ...library, [block]: [...exercises, { id: makeId(), name }] })
    }
    setNameEditor(null)
  }

  function move(index: number, offset: number) {
    if (!block) return
    const reordered = [...exercises]
    const target = index + offset
    if (target < 0 || target >= reordered.length) return
    const [item] = reordered.splice(index, 1)
    reordered.splice(target, 0, item)
    setLibrary({ ...library, [block]: reordered })
  }

  function record(item: Exercise, set?: SetRecord) {
    setExercise(item)
    setEditingSet(set?.id ?? null)
    setReps(set ? String(set.reps) : '')
    setWeight(set ? String(set.weight) : '')
    setUnit(set?.unit ?? 'kg')
    go('record')
  }

  function saveSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!exercise || !workout || !reps.trim() || !weight.trim()) return
    const count = Number(reps)
    const load = Number(weight.replace(',', '.'))
    if (!Number.isSafeInteger(count) || count < 1 || !Number.isFinite(load) || load < 0) return
    const existing = workout.sets.find(set => set.id === editingSet)
    const set = {
      id: existing?.id ?? makeId(), exerciseId: exercise.id, name: exercise.name,
      reps: count, weight: load, unit, doneAt: existing?.doneAt ?? Date.now(),
    }
    setWorkout({ ...workout, sets: existing ? workout.sets.map(item => item.id === set.id ? set : item) : [...workout.sets, set] })
    go('list')
  }

  function removeSet(id: string) {
    if (!workout) return
    setConfirm({ label: '删除这组记录？', action: () => {
      setWorkout({ ...workout, sets: workout.sets.filter(set => set.id !== id) })
    } })
  }

  const workoutItems = [...new Map(workout?.sets.map(set => [set.exerciseId, { id: set.exerciseId, name: set.name }])).values()]
  const listed = [...exercises, ...workoutItems.filter(item => !exercises.some(saved => saved.id === item.id))]
  const count = Number(reps)
  const load = Number(weight.replace(',', '.'))
  const canSaveSet = reps.trim() && weight.trim() && Number.isSafeInteger(count) && count > 0 && Number.isFinite(load) && load >= 0

  return <main className={screen === 'home' ? 'shell home' : 'shell'}>
    {screen === 'home' && <>
      <header className="top"><h1>Workout Log</h1></header>
      <div className="home-center">
        {workout && <p className="timer" aria-label="训练计时">{duration(now - workout.start)}</p>}
        <button className="primary" onClick={workout ? () => go(block ? 'list' : 'blocks') : start}>{workout ? '继续训练' : '开始训练'}</button>
        {workout && <button className="quiet danger" onClick={cancel}>取消训练</button>}
      </div>
      <footer className="dock"><button className="quiet" onClick={() => go('calendar')}>训练日历</button></footer>
    </>}

    {(screen === 'blocks' || screen === 'list' || screen === 'record') && workout && <header className="training-bar">
      <button className="quiet back" onClick={() => go(screen === 'record' ? 'list' : 'home')}>{screen === 'record' ? '动作列表' : '首页'}</button>
      <span className="timer" aria-label="训练计时">{duration(now - workout.start)}</span>
      {screen === 'list' ? <button className="quiet" onClick={finish}>结束训练</button> : <span />}
    </header>}

    {screen === 'blocks' && workout && <>
      <h1>选择训练板块</h1>
      <div className="stack">{blocks.map(item => <button className="card block" key={item} onClick={() => {
        setWorkout({ ...workout, block: item })
        go('list')
      }}><strong>{item}</strong><span>{labels[item]} <span aria-hidden="true">›</span></span></button>)}</div>
    </>}

    {screen === 'list' && workout && block && <>
      <div className="heading-row"><h1>{block} <span className="muted">{labels[block]}</span></h1>
        {exercises.length > 0 && <button className="quiet" onClick={() => setManage(!manage)}>{manage ? '完成' : '管理动作'}</button>}
      </div>
      {listed.length === 0 && <p className="empty">还没有动作。添加一个动作开始记录。</p>}
      <div className="stack">{listed.map(item => {
        const index = exercises.findIndex(saved => saved.id === item.id)
        return <section className="card" key={item.id}>
          <button className="exercise" onClick={() => record(item)}><strong>{item.name}</strong><span>记录一组 <span aria-hidden="true">›</span></span></button>
          {manage && index >= 0 && <div className="controls">
            <button className="quiet" onClick={() => setNameEditor(item)}>改名</button>
            <button className="quiet" disabled={index === 0} onClick={() => move(index, -1)}>上移</button>
            <button className="quiet" disabled={index === exercises.length - 1} onClick={() => move(index, 1)}>下移</button>
            <button className="quiet danger" onClick={() => setConfirm({ label: '从动作库删除“' + item.name + '”？', action: () => {
              setLibrary({ ...library, [block]: exercises.filter(saved => saved.id !== item.id) })
            } })}>删除</button>
          </div>}
          {workout.sets.filter(set => set.exerciseId === item.id).map((set, setIndex) => <div className="set-row" key={set.id}>
            <SetLine set={set} index={setIndex} />
            <button className="quiet" aria-label={item.name + ' 第' + (setIndex + 1) + '组 编辑'} onClick={() => record(item, set)}>编辑</button>
            <button className="quiet danger" aria-label={item.name + ' 第' + (setIndex + 1) + '组 删除'} onClick={() => removeSet(set.id)}>删除</button>
          </div>)}
        </section>
      })}</div>
      <footer className="dock"><button className="primary" onClick={() => setNameEditor({ name: '' })}>＋ 添加动作</button></footer>
    </>}

    {screen === 'record' && exercise && <>
      <h1>{exercise.name}</h1>
      <section className="card">
        <h2>{previous ? '上次训练 · ' + date.format(previous.start) : '暂无历史记录'}</h2>
        {previous && previous.sets.filter(set => set.exerciseId === exercise.id).map((set, index) => <div className="set-row" key={set.id}><SetLine set={set} index={index} /></div>)}
      </section>
      <form className="form-layout" onSubmit={saveSet}>
        <div className="card inputs">
          <label>次数<input required inputMode="numeric" pattern="[0-9]+" placeholder="0" value={reps} onChange={event => setReps(event.target.value)} /></label>
          <label>重量<input required inputMode="decimal" placeholder="0" value={weight} onChange={event => setWeight(event.target.value)} /></label>
          <fieldset><legend>重量单位</legend><div className="segment">{(['kg', 'lb'] as const).map(option => <button type="button" aria-pressed={unit === option} key={option} onClick={() => setUnit(option)}>{option}</button>)}</div></fieldset>
        </div>
        <footer className="dock"><button className="primary" disabled={!canSaveSet}>{editingSet ? '保存修改' : '确认记录'}</button></footer>
      </form>
    </>}

    {(screen === 'calendar' || screen === 'detail') && <header className="top"><button className="quiet back" onClick={() => go(screen === 'detail' ? 'calendar' : 'home')}>{screen === 'detail' ? '训练日历' : '首页'}</button></header>}
    {screen === 'calendar' && <Calendar history={history} />}
    {screen === 'detail' && detail && <>
      <h1>{detail.block}</h1>
      <p className="muted">{fullDate.format(detail.start)}</p>
      <WorkoutDetails workout={detail} />
    </>}

    {(nameEditor || confirm) && <Dialog title={confirm?.label ?? (nameEditor?.id ? '编辑动作名称' : '添加动作')} close={() => { setConfirm(null); setNameEditor(null) }}>
      {confirm ? <button className="primary destructive" onClick={() => { confirm.action(); setConfirm(null) }}>确认</button> :
        nameEditor && <form className="stack" onSubmit={saveName}>
          <label className="name-field">动作名称<input autoFocus required placeholder="例如：杠铃卧推" value={nameEditor.name} onChange={event => setNameEditor({ ...nameEditor, name: event.target.value })} /></label>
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

createRoot(document.getElementById('root')!).render(<App />)
