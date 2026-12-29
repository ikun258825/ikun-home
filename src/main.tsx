import { Component, ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BriefcaseBusiness, CalendarDays, SlidersHorizontal, X } from 'lucide-react'
import { defaultFilter, Filter, id, Prefs, Store, today } from './domain'
import { events, SortBy } from './engine'
import { Ctx, Tab, Spinner } from './ui'
import { Home } from './jobs'
import { Schedule } from './schedule'
import { Settings } from './settings'
import { ImportPage, Batch } from './ingest'
import { android, call, errText, SharedFile } from './platform'
import { loadState, persist } from './storage'
import { parseZipAsync } from './import/chat'
import { FILE_LIMIT } from './import/archive'
import { exampleData } from './demo'
import './style.css'

const standalone = document.documentElement.dataset.offline === 'true'
interface Layer {
  key: string
  content: ReactNode
}
const layer = (content: ReactNode): Layer => ({ key: id(), content })
const tabs = [
  { key: 'home', name: '找兼职', icon: BriefcaseBusiness },
  { key: 'schedule', name: '日程', icon: CalendarDays },
  { key: 'prefs', name: '偏好', icon: SlidersHorizontal },
] as const
async function readInbox(item: File | SharedFile) {
  if ('id' in item) {
    if (item.bytes > FILE_LIMIT) throw new Error('分享文件大于 64 MB，请分批选择聊天消息')
    const response = await fetch('./inbox/' + encodeURIComponent(item.id))
    if (!response.ok) throw new Error('无法读取分享文件，可将 ZIP 保存到手机后重新选择')
    const data = new Uint8Array(await response.arrayBuffer())
    if (!data.length) throw new Error('分享文件为空，请从手机重新选择')
    return data
  }
  if (item.size > FILE_LIMIT) throw new Error('文件过大，请分批选择记录')
  return new Uint8Array(await item.arrayBuffer())
}
function App({ initial }: { initial: Store }) {
  const [s, update] = useState(initial),
    real = useRef(initial)
  const [demo, toggleDemo] = useState(false)
  const [day, jump] = useState(today)
  const [tab, changeTab] = useState<Tab>('home')
  const [filter, setFilter] = useState<Filter>(() => defaultFilter(initial.prefs))
  const [sort, setSort] = useState<SortBy>('总薪资')
  const [overlays, stack] = useState<Layer[]>([])
  const [message, setMessage] = useState(''),
    timer = useRef<number>(0)
  const [busy, working] = useState(false),
    [saveError, report] = useState(false)
  const zip = useRef<HTMLInputElement>(null)
  const ev = useMemo(() => events(s), [s])
  const toast = (message: string) => {
    window.clearTimeout(timer.current)
    setMessage(message)
    timer.current = window.setTimeout(() => setMessage(''), 3100)
  }
  const pop = (n = 1) => stack((t) => t.slice(0, -n))
  const push = (v: ReactNode) => stack((t) => [...t, layer(v)])
  const replace = (v: ReactNode) => stack((t) => [...t.slice(0, -1), layer(v)])
  const close = () => stack([])
  const set = (updater: (v: Store) => Store) => update(updater)
  const pref = (p: Partial<Prefs>) => set((v) => ({ ...v, prefs: { ...v.prefs, ...p } }))
  const go = (t: Tab) => {
    changeTab(t)
  }
  const select = (d: string) => jump(d)
  const chooseZIP = () => zip.current?.click()
  const showDemo = (yes: boolean) => {
    const model = yes ? exampleData(today()) : real.current
    toggleDemo(yes)
    update(model)
    select(today())
    setFilter(defaultFilter(model.prefs))
    setSort('总薪资')
    close()
    go('home')
  }
  useEffect(() => {
    if (!demo && s !== real.current) {
      real.current = s
      persist(s)
        .then(() => report(false))
        .catch(() => report(true))
    }
  }, [s, demo])
  const process = useRef<(items: Array<File | SharedFile>) => void>(() => {})
  const busyNow = useRef(false)
  const inbox = useRef<Array<File | SharedFile>>([])
  process.current = async (items) => {
    inbox.current.push(...items)
    if (!items.length || busyNow.current) return
    busyNow.current = true
    if (demo) showDemo(false)
    working(true)
    const data: Batch = { jobs: [], names: [], skipped: 0, count: 0, errors: [] }
    while (inbox.current.length) {
      const file = inbox.current.shift()!
      data.names.push(file.name)
      try {
        const bytes = await readInbox(file)
        const result = await parseZipAsync(bytes)
        if (data.jobs.length + result.jobs.length > 2000) throw new Error('本批岗位太多，请分批导入')
        data.jobs.push(...result.jobs)
        data.skipped += result.skipped
        data.count += result.count
      } catch (e) {
        data.errors.push(file.name + ' · ' + errText(e))
      }
    }
    working(false)
    busyNow.current = false
    push(<ImportPage batch={data} />)
  }
  useEffect(() => {
    window.receiveAndroidFiles = (files) => process.current(files)
    if (android) call('ready').catch(() => toast('请从首页选择文件导入'))
    return () => {
      delete window.receiveAndroidFiles
    }
  }, [])
  useEffect(() => {
    const back = () => {
      if (busy) return true
      if (overlays.length) {
        pop()
        return true
      }
      if (tab !== 'home') {
        go('home')
        return true
      }
      if (demo) {
        showDemo(false)
        return true
      }
      return false
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back()
    }
    document.addEventListener('keydown', key)
    window.onPhoneBack = back
    return () => {
      document.removeEventListener('keydown', key)
      delete window.onPhoneBack
    }
  }, [overlays.length, tab, demo, busy])
  useEffect(() => {
    const visibility = () => {
      if (document.visibilityState === 'visible' && day === opened.current && day !== today() && !demo) {
        jump(today())
        opened.current = today()
      }
    }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [day, demo])
  const opened = useRef(today())
  return (
    <Ctx.Provider
      value={{
        s,
        set,
        pref,
        day,
        select,
        ev,
        tab,
        go,
        filter,
        setFilter,
        sort,
        setSort,
        push,
        pop,
        replace,
        close,
        toast,
        chooseZIP,
        demo,
        showDemo,
      }}
    >
      <main className="app">
        <div className="base" inert={overlays.length > 0}>
          {standalone && !demo && (
            <div className="demo-banner">
              <span>离线体验 · 数据仅在当前浏览器保存</span>
              <button onClick={() => showDemo(true)}>体验示例</button>
            </div>
          )}
          {demo && (
            <div className="demo-banner">
              <span>示例体验 · 数据仅供演示</span>
              <button onClick={() => showDemo(false)}>
                退出示例 <X size={15} />
              </button>
            </div>
          )}
          {saveError && (
            <button
              className="error-bar"
              onClick={() =>
                persist(s)
                  .then(() => report(false))
                  .catch(() => toast('保存失败，请释放手机存储空间'))
              }
            >
              本机存储空间不足，点此重试保存
            </button>
          )}
          {tab === 'home' ? <Home /> : tab === 'schedule' ? <Schedule /> : <Settings />}
          <nav>
            {tabs.map((t) => (
              <button key={t.key} aria-current={t.key === tab ? 'page' : undefined} onClick={() => go(t.key)}>
                <t.icon
                  strokeWidth={t.key === tab ? 2.2 : 1.7}
                  size={24}
                  fill={t.key === tab && t.key === 'home' ? 'var(--green)' : 'none'}
                  className={t.key === 'home' && t.key === tab ? 'bag' : ''}
                />
                {t.name}
              </button>
            ))}
          </nav>
        </div>
        <input
          hidden
          ref={zip}
          multiple
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream"
          aria-label="选择聊天记录 ZIP"
          onChange={(e) => {
            const files = Array.from(e.target.files || [])
            e.target.value = ''
            process.current(files)
          }}
        />
        {overlays.map((v, i) => (
          <div key={v.key} inert={i !== overlays.length - 1} className="layer">
            {v.content}
          </div>
        ))}
        {busy && (
          <div className="veil progress">
            <b>
              <Spinner />
              在本机整理招聘消息…
            </b>
          </div>
        )}
        {message && (
          <div className="toast" role="status">
            {message}
          </div>
        )}
      </main>
    </Ctx.Provider>
  )
}
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <Failure /> : this.props.children
  }
}
function Failure() {
  return (
    <div className="loading">
      <h2>暂时无法打开本机记录</h2>
      <p>记录没有被清空。请检查存储空间，或更新手机的 Android 系统 WebView 后重试。</p>
      <button className="btn primary" onClick={() => location.reload()}>
        重新打开
      </button>
    </div>
  )
}
const root = createRoot(document.getElementById('root')!)
root.render(
  <div className="loading">
    <img src="./icon.svg" width={62} height={62} alt="" />
    <h2>兼职助手</h2>
  </div>
)
loadState()
  .then((initial) =>
    root.render(
      <Guard>
        <App initial={initial} />
      </Guard>
    )
  )
  .catch(() => root.render(<Failure />))
