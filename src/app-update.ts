import { useEffect, useRef, useState } from 'react'

declare const __APP_VERSION__: string
export const appVersion = __APP_VERSION__

function workerVersion(worker: ServiceWorker): Promise<string> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = window.setTimeout(() => {
      channel.port1.close()
      reject(new Error('Service Worker did not respond'))
    }, 2500)
    channel.port1.onmessage = event => {
      window.clearTimeout(timeout)
      channel.port1.close()
      if (typeof event.data === 'string') resolve(event.data)
      else reject(new Error('Invalid app version'))
    }
    worker.postMessage('WORKOUT_LOG_VERSION', [channel.port2])
  })
}

function activate(worker: ServiceWorker): Promise<void> {
  if (worker.state === 'activated') return Promise.resolve()
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      window.clearTimeout(timeout)
      worker.removeEventListener('statechange', onChange)
      if (error) reject(error)
      else resolve()
    }
    const onChange = () => {
      if (worker.state === 'activated') finish()
      if (worker.state === 'redundant') finish(new Error('Update superseded'))
    }
    const timeout = window.setTimeout(() => finish(new Error('Update timed out')), 12000)
    worker.addEventListener('statechange', onChange)
    worker.postMessage('WORKOUT_LOG_ACTIVATE')
    onChange()
  })
}

export function useAppUpdate(canApply: () => Promise<boolean>) {
  const supported = import.meta.env.PROD && 'serviceWorker' in navigator
  const registration = useRef<Promise<ServiceWorkerRegistration> | null>(null)
  const checking = useRef(false)
  const reportCheck = useRef(false)
  const applying = useRef(false)
  const [available, setAvailable] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function inspect(reg: ServiceWorkerRegistration) {
    const worker = reg.waiting ?? (reg.active?.state === 'activated' ? reg.active : null)
    if (!worker) return null
    const version = await workerVersion(worker)
    if (worker !== (reg.waiting ?? reg.active)) return null
    const candidate = worker === reg.waiting || version !== appVersion ? worker : null
    setAvailable(candidate ? version : null)
    return candidate
  }

  async function check(manual = false) {
    if (!supported || applying.current) return
    if (manual) {
      reportCheck.current = true
      setMessage('正在检查更新…')
    }
    if (checking.current) return
    checking.current = true
    try {
      const reg = await registration.current
      if (!reg) throw new Error('Service Worker unavailable')
      await reg.update()
      const found = await inspect(reg)
      if (reportCheck.current) setMessage(found ? '' : reg.installing ? '正在下载更新…' : '当前已是最新版本。')
    } catch {
      if (reportCheck.current) setMessage('检查更新失败。请联网后重试。')
    } finally {
      checking.current = false
      reportCheck.current = false
    }
  }

  useEffect(() => {
    if (!supported) return
    const serviceWorker = navigator.serviceWorker
    const base = new URL(import.meta.env.BASE_URL, document.baseURI)
    const regRequest = serviceWorker.register(new URL('sw.js', base), { updateViaCache: 'none' })
    registration.current = regRequest
    let stopped = false
    let removeListeners = () => {}

    void regRequest.then(reg => {
      if (stopped) return
      let observed: ServiceWorker | null = null
      const refresh = () => { void inspect(reg).catch(() => {}) }
      const stateChanged = () => {
        if (observed?.state === 'installed' || observed?.state === 'activated') {
          setMessage('')
          refresh()
        }
        if (observed?.state === 'redundant') {
          setMessage(current => current === '正在下载更新…' ? '下载更新失败。请联网后重试。' : current)
        }
      }
      const observeInstall = () => {
        observed?.removeEventListener('statechange', stateChanged)
        observed = reg.installing
        observed?.addEventListener('statechange', stateChanged)
        stateChanged()
      }
      const foreground = () => {
        if (document.visibilityState === 'visible') void check()
      }
      reg.addEventListener('updatefound', observeInstall)
      serviceWorker.addEventListener('controllerchange', refresh)
      window.addEventListener('focus', foreground)
      window.addEventListener('pageshow', foreground)
      window.addEventListener('online', foreground)
      document.addEventListener('visibilitychange', foreground)
      observeInstall()
      refresh()
      foreground()
      removeListeners = () => {
        reg.removeEventListener('updatefound', observeInstall)
        observed?.removeEventListener('statechange', stateChanged)
        serviceWorker.removeEventListener('controllerchange', refresh)
        window.removeEventListener('focus', foreground)
        window.removeEventListener('pageshow', foreground)
        window.removeEventListener('online', foreground)
        document.removeEventListener('visibilitychange', foreground)
      }
    }).catch(() => setMessage('无法启用离线和更新功能。请联网后重开 App。'))
    return () => {
      stopped = true
      removeListeners()
    }
  }, [supported])

  async function apply() {
    if (applying.current) return
    applying.current = true
    setBusy(true)
    setMessage('')
    let reloading = false
    try {
      if (!await canApply()) {
        setMessage('请先结束本次训练，再更新。')
        return
      }
      const reg = await registration.current
      if (!reg) throw new Error('Service Worker unavailable')
      const worker = await inspect(reg)
      if (!worker) return
      await activate(worker)
      if (!await canApply()) {
        setMessage('请先结束本次训练，再更新。')
        return
      }
      window.location.reload()
      reloading = true
    } catch {
      setMessage('更新未完成。请重试。')
    } finally {
      if (!reloading) {
        applying.current = false
        setBusy(false)
      }
    }
  }

  return { supported, available, message, busy, check, apply }
}
