import { createContext, useContext, useRef, useState, ReactNode, InputHTMLAttributes } from 'react'
import { AlertCircle, Check, ChevronLeft, ChevronRight, LoaderCircle, X, CalendarDays } from 'lucide-react'
import {
  Filter,
  Store,
  Prefs,
  plus,
  monthDay,
  weekText,
  today,
  weekday,
  shortDuration,
  validDay,
} from './domain'
import { EventRow, maxGap, SortBy } from './engine'
import { errText } from './platform'
export type Tab = 'home' | 'schedule' | 'prefs'
// Only the view is paged. Filtering, ranking and batch actions always use all records.
export const PAGE_SIZE = 40
export function PagedRows<T>({
  items,
  children,
}: {
  items: T[]
  children: (item: T, index: number) => ReactNode
}) {
  const [page, show] = useState(0)
  const top = useRef<HTMLDivElement>(null)
  const pages = Math.ceil(items.length / PAGE_SIZE)
  if (pages <= 1) return <>{items.map(children)}</>
  const current = Math.min(page, pages - 1)
  const start = current * PAGE_SIZE
  const change = (n: number) => {
    show(n)
    top.current?.scrollIntoView({ block: 'start' })
  }
  const controls = (first: boolean) => (
    <div className="page-controls" ref={first ? top : undefined} role="group" aria-label="翻页">
      <button disabled={current === 0} onClick={() => change(current - 1)}>
        <ChevronLeft size={15} />
        上一页
      </button>
      <label>
        第 {current + 1} / {pages} 页
        <select aria-label="跳到第几页" value={current} onChange={(e) => change(Number(e.target.value))}>
          {Array.from({ length: pages }, (_, i) => (
            <option key={i} value={i}>
              第 {i + 1} 页 · {i * PAGE_SIZE + 1}–{Math.min((i + 1) * PAGE_SIZE, items.length)} 条
            </option>
          ))}
        </select>
      </label>
      <button disabled={current === pages - 1} onClick={() => change(current + 1)}>
        下一页
        <ChevronRight size={15} />
      </button>
    </div>
  )
  return (
    <>
      {controls(true)}
      {items.slice(start, start + PAGE_SIZE).map((item, i) => children(item, start + i))}
      {controls(false)}
    </>
  )
}
type Context = {
  s: Store
  set: (f: (s: Store) => Store) => void
  pref: (p: Partial<Prefs>) => void
  tab: Tab
  go: (tab: Tab) => void
  day: string
  select: (d: string) => void
  ev: EventRow[]
  filter: Filter
  setFilter: (f: Filter) => void
  sort: SortBy
  setSort: (s: SortBy) => void
  push: (v: ReactNode) => void
  pop: (n?: number) => void
  close: () => void
  replace: (v: ReactNode) => void
  toast: (message: string) => void
  chooseZIP: () => void
  demo: boolean
  showDemo: (yes: boolean) => void
}
export const Ctx = createContext<Context>(null!)
export const useApp = () => useContext(Ctx)
export const mix = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((k) => k !== v) : [...arr, v])
export function useTask() {
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const run = async (fn: () => Promise<unknown>) => {
    if (active.current) return
    active.current = true
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      toast(errText(e))
    } finally {
      setBusy(false)
      active.current = false
    }
  }
  return { busy, run }
}
export function Spinner() {
  return <LoaderCircle className="spin" size={19} />
}
export function Header({ title, right, back = true }: { title: string; right?: ReactNode; back?: boolean }) {
  const { pop } = useApp()
  return (
    <header className="page-title">
      {back ? (
        <button className="icon back" aria-label="返回" onClick={() => pop()}>
          <ChevronLeft size={27} />
        </button>
      ) : (
        <i />
      )}
      <h2>{title}</h2>
      <div>{right}</div>
    </header>
  )
}
export function Page({
  title,
  right,
  children,
  footer,
}: {
  title: string
  right?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <section className="page">
      <Header title={title} right={right} />
      <div className="scroll page-content">{children}</div>
      {footer && <footer className="actions">{footer}</footer>}
    </section>
  )
}
export function Sheet({
  title,
  children,
  footer,
  closeable = true,
}: {
  title: string
  children: ReactNode
  footer?: ReactNode
  closeable?: boolean
}) {
  const { pop } = useApp()
  const pos = useRef(0)
  return (
    <div
      className="veil"
      onClick={(e) => {
        if (closeable && e.target === e.currentTarget) pop()
      }}
    >
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div
          className="sheettop"
          onTouchStart={(e) => (pos.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            if (closeable && e.changedTouches[0].clientY - pos.current > 60) pop()
          }}
        >
          <i className="handle" />
          <h2>{title}</h2>
          {closeable && (
            <button className="icon close" aria-label="关闭" onClick={() => pop()}>
              <X />
            </button>
          )}
        </div>
        <div className="scroll sheet-content">{children}</div>
        {footer && <footer className="actions">{footer}</footer>}
      </section>
    </div>
  )
}
export function Confirm({
  title,
  body,
  ok,
  onYes,
  danger = false,
  cancel = '取消',
}: {
  title: string
  body: ReactNode
  ok: string
  onYes: () => void
  danger?: boolean
  cancel?: string
}) {
  const { pop } = useApp()
  return (
    <Sheet
      title={title}
      footer={
        <>
          <button className="btn outline" onClick={() => pop()}>
            {cancel}
          </button>
          <button
            className={'btn ' + (danger ? 'danger' : 'primary')}
            onClick={() => {
              pop()
              onYes()
            }}
          >
            {ok}
          </button>
        </>
      }
    >
      <div className="confirm">{body}</div>
    </Sheet>
  )
}
export function Note({
  children,
  action,
  kind = 'warn',
}: {
  children: ReactNode
  action?: () => void
  kind?: 'warn' | 'info' | 'plain'
}) {
  const content = (
    <>
      <AlertCircle size={17} />
      <span>{children}</span>
      {action && <ChevronRight size={17} />}
    </>
  )
  return action ? (
    <button className={'note ' + kind} onClick={action}>
      {content}
    </button>
  ) : (
    <div className={'note ' + kind}>{content}</div>
  )
}
export function Row({
  icon,
  label,
  value,
  click,
  muted = false,
}: {
  icon?: ReactNode
  label: ReactNode
  value?: ReactNode
  click?: () => void
  muted?: boolean
}) {
  const content = (
    <>
      {icon && <i className="leading">{icon}</i>}
      <span className="row-label">{label}</span>
      <span className={'row-value ' + (muted ? 'dim' : '')}>{value}</span>
      {click && <ChevronRight size={17} color="#7a8c86" />}
    </>
  )
  return click ? (
    <button className="row" onClick={click}>
      {content}
    </button>
  ) : (
    <div className="row">{content}</div>
  )
}
export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button className="row toggle" onClick={() => onChange(!checked)} role="switch" aria-checked={checked}>
      <span className="row-label">{label}</span>
      <span className={'knob ' + (checked ? 'on' : '')}>
        <i />
      </span>
    </button>
  )
}
export function Options<T extends string>({
  items,
  value,
  onChange,
  cols = 3,
}: {
  items: readonly T[]
  value: string | readonly string[]
  onChange: (v: T) => void
  cols?: number
}) {
  return (
    <div className="options" style={{ gridTemplateColumns: 'repeat(' + cols + ',minmax(0,1fr))' }}>
      {items.map((t) => {
        const active = typeof value === 'string' ? value === t : value.includes(t)
        return (
          <button
            className={active ? 'selected' : ''}
            key={t}
            aria-pressed={active}
            onClick={() => onChange(t)}
          >
            {t}
          </button>
        )
      })}
    </div>
  )
}
export function Input({
  label,
  value,
  onChange,
  ...props
}: { label: string; value?: string | number; onChange: (s: string) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange'
>) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
export function Times({
  start,
  end,
  onChange,
  labels = ['开始', '结束'],
}: {
  start: string
  end: string
  onChange: (s: string, e: string) => void
  labels?: string[]
}) {
  return (
    <div className="two">
      <Input label={labels[0]} type="time" value={start} onChange={(s) => onChange(s, end)} />
      <Input label={labels[1]} type="time" value={end} onChange={(e) => onChange(start, e)} />
    </div>
  )
}
export function Multi({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="group">
      <div className="between caption">
        <b>{title}</b>
        <span className="muted">{sub}</span>
      </div>
      {children}
    </div>
  )
}
export function GoDate() {
  const { day, select, pop } = useApp()
  const [value, setValue] = useState(day)
  return (
    <Sheet
      title="选择日期"
      footer={
        <>
          <button
            className="btn outline"
            onClick={() => {
              select(today())
              pop()
            }}
          >
            回到今天
          </button>
          <button
            className="btn primary"
            disabled={!validDay(value)}
            onClick={() => {
              select(value)
              pop()
            }}
          >
            查看当天
          </button>
        </>
      }
    >
      <Input label="跳转到" type="date" value={value} onChange={setValue} />
    </Sheet>
  )
}
export function Week({ home = false }: { home?: boolean }) {
  const { s, day, select, ev, push } = useApp()
  const offset = weekday(day) % 7
  const days = Array.from({ length: 7 }, (_, i) => plus(day, i - ((offset + 1) % 7)))
  const n = Math.floor((Date.parse(day) - Date.parse(s.prefs.firstMonday)) / 604800000) + 1
  const otherYear = day.slice(0, 4) !== today().slice(0, 4)
  const touch = useRef([0, 0])
  const prev = () => select(plus(day, -7)),
    next = () => select(plus(day, 7))
  return (
    <div
      className="week"
      onTouchStart={(e) => (touch.current = [e.touches[0].clientX, e.touches[0].clientY])}
      onTouchEnd={(e) => {
        const x = e.changedTouches[0].clientX - touch.current[0],
          y = e.changedTouches[0].clientY - touch.current[1]
        if (Math.abs(x) > 60 && Math.abs(y) < 45) x > 0 ? prev() : next()
      }}
    >
      <div className="week-header">
        <button className={'month' + (otherYear ? ' other-year' : '')} onClick={() => push(<GoDate />)}>
          {otherYear ? day.slice(0, 4) + '年' : <CalendarDays size={19} />}
          {Number(day.slice(5, 7))}月
        </button>
        {day !== today() && (
          <button className="today-btn" onClick={() => select(today())}>
            今天
          </button>
        )}
        <span className="week-info">
          {home ? '每日最长空档' : n > 0 && n <= 30 ? '第 ' + n + ' 周' : '学期外'}
        </span>
        <button className="icon" aria-label="上一周" onClick={prev}>
          <ChevronLeft size={20} />
        </button>
        <button className="icon" aria-label="下一周" onClick={next}>
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="days">
        {days.map((d) => {
          const g = maxGap(ev, d, s.prefs),
            hasJobs = s.jobs.some((j) => j.day === d)
          return (
            <button
              key={d}
              aria-label={monthDay(d) + ' ' + weekText(d)}
              aria-pressed={d === day}
              className={'day ' + (day === d ? 'active' : '') + (hasJobs ? ' has-jobs' : '')}
              onClick={() => select(d)}
            >
              <span>{weekText(d).slice(-1)}</span>
              <strong>{Number(d.slice(-2))}</strong>
              {home ? (
                <small>{g ? shortDuration(g.size) : '满'}</small>
              ) : (
                <i
                  className={
                    ev.some((e) => e.from < Date.parse(d) / 60000 + 1440 && e.to > Date.parse(d) / 60000)
                      ? 'dot'
                      : ''
                  }
                />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
export function Empty({
  icon,
  title,
  children,
  actions,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="card empty">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{children}</p>
      {actions}
    </div>
  )
}
export function SelectRow({
  label,
  sub,
  active,
  onClick,
}: {
  label: string
  sub?: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button className="choice-row" onClick={onClick} aria-pressed={active}>
      <div className="grow">
        <b>{label}</b>
        {sub && <small>{sub}</small>}
      </div>
      <span className={'check ' + (active ? 'chosen' : '')}>{active && <Check size={15} />}</span>
    </button>
  )
}
