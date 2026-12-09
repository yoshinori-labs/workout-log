import { useState } from 'react'
import { makeBackup, previewRestore, readBackup } from './backup'
import { blocks, workoutSummary } from './data'
import type { Data } from './data'

export function BackupSettings({ data, save }: {
  data: Data
  save: (patch: Partial<Data>, after?: () => void) => Promise<void>
}) {
  const [file, setFile] = useState<File | null>(null)
  const [backup, setBackup] = useState<Awaited<ReturnType<typeof readBackup>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const preview = backup && previewRestore(data, backup.data)

  async function prepare() {
    setBusy(true)
    setStatus('')
    try {
      setFile(await makeBackup(data))
      setStatus('备份已准备好，请保存文件。')
    } catch {
      setStatus('无法生成备份。请在 HTTPS 页面重试。')
    } finally {
      setBusy(false)
    }
  }

  async function saveFile() {
    if (!file) return
    setBusy(true)
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
      } else {
        const url = URL.createObjectURL(file)
        const link = document.createElement('a')
        link.href = url
        link.download = file.name
        document.body.append(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      }
      await save({ lastBackupAt: Date.now() }, () => {
        setFile(null)
        setStatus('备份已交给系统保存，请在「文件」中确认。')
      })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setStatus('未能保存文件，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function previewFile(source: File | undefined) {
    setBackup(null)
    setStatus('')
    if (!source) return
    setBusy(true)
    try {
      setBackup(await readBackup(source))
    } catch (error) {
      setStatus(error instanceof SyntaxError ? '此文件不是有效的 JSON 备份。' : error instanceof Error ? error.message : '无法读取备份。')
    } finally {
      setBusy(false)
    }
  }

  const actions = blocks.flatMap(block => data.library[block])
  const date = (value: number | string) => new Date(value).toLocaleString()
  return <>
    <dl className="card details">
      <div><dt>累计训练</dt><dd>{data.history.length} 场</dd></div>
      <div><dt>自定义动作</dt><dd>{actions.filter(action => !action.id.startsWith('default-')).length} 个</dd></div>
      <div><dt>上次备份</dt><dd>{data.lastBackupAt ? date(data.lastBackupAt) : '暂无'}</dd></div>
    </dl>
    <section className="card stack" aria-label="数据备份">
      <button className="primary" disabled={busy} onClick={() => void prepare()}>导出全部数据</button>
      {file && <button className="primary" disabled={busy} onClick={() => void saveFile()}>保存备份文件</button>}
      <label>导入备份数据<input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
        void previewFile(event.currentTarget.files?.[0])
        event.currentTarget.value = ''
      }} /></label>
      {status && <p role="status">{status}</p>}
    </section>
    {backup && preview && <section className="card stack" aria-label="恢复预览">
      <h2>恢复预览</h2>
      <p>备份时间 {date(backup.exportedAt)}</p>
      <p>{backup.data.history.length} 场历史训练 · {blocks.flatMap(b => backup.data.library[b]).length} 个动作</p>
      <p>训练总时长 {Math.floor(backup.data.history.reduce((sum, workout) => sum + workoutSummary(workout).elapsedMs, 0) / 1000)} 秒</p>
      <p>{backup.data.workout ? '包含进行中的训练' : '没有进行中的训练'} · 新增 {preview.added} 场 · 重复 {preview.duplicates} 场</p>
      {preview.conflicts.length > 0 && <>
        <p role="alert">发现 {preview.conflicts.length} 处冲突，本次导入已停止，现有数据保持原样。</p>
        <ul>{[...new Set(preview.conflicts)].map(conflict => <li key={conflict}>{conflict}</li>)}</ul>
      </>}
      <button className="primary" disabled={busy || preview.conflicts.length > 0} onClick={() => void save(preview.next, () => {
        setBackup(null)
        setStatus('备份恢复完成。')
      })}>确认恢复</button>
      <button className="quiet" onClick={() => setBackup(null)}>取消导入</button>
    </section>}
  </>
}
