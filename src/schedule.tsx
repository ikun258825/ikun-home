import { useRef, useState } from 'react'
import {
  Bus,
  BookOpen,
  ChevronRight,
  Clock3,
  Plus,
  Landmark,
  FileSpreadsheet,
  Globe2,
  BriefcaseBusiness,
  BookMarked,
  CalendarDays,
} from 'lucide-react'
import {
  Activity,
  Booking,
  Course,
  Occurrence,
  Prefs,
  ZJUT_SSO,
  clock,
  dateLabel,
  duration,
  id,
  minutes,
  plus,
  rangeOf,
  relative,
  standardSlots,
  terms,
  validDay,
  validTime,
  weekday,
  weekNo,
  weekText,
} from './domain'
import { EventRow, overlap, forDay, gaps, maxGap, courseOccurrence, labelPay } from './engine'
import { importCourses, parseWeeks, blankCourse, describeWeeks } from './import/timetable'
import {
  Sheet,
  Page,
  Note,
  Input,
  Times,
  Options,
  Multi,
  Confirm,
  Row,
  SelectRow,
  useApp,
  useTask,
  Week,
  Spinner,
  mix,
} from './ui'
import { Raw } from './jobs'
import { android, call } from './platform'

const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
function ActivityEdit({ activity }: { activity?: Activity }) {
  const { day, set, pop, toast, push, select } = useApp()
  const [a, update] = useState<Activity>(
    activity || { id: id(), title: '', day, start: '15:40', end: '17:20', room: '', hard: false }
  )
  const patch = (p: Partial<Activity>) => update({ ...a, ...p })
  const save = () => {
    if (!a.title.trim()) return toast('请填写活动名称')
    if (!validDay(a.day) || !validTime(a.start) || !validTime(a.end) || a.start === a.end)
      return toast('请核对活动日期和时间')
    set((s) => ({
      ...s,
      activities: [...s.activities.filter((v) => v.id !== a.id), { ...a, title: a.title.trim() }],
    }))
    select(a.day)
    pop()
    toast('已更新当天空档')
  }
  return (
    <Sheet
      title={activity ? '编辑活动' : '添加活动'}
      footer={
        <button className="btn primary" onClick={save}>
          保存活动
        </button>
      }
    >
      <div className="two">
        <Input
          label="活动名称"
          value={a.title}
          onChange={(title) => patch({ title })}
          placeholder="例 学院讲座"
        />
        <Input label="日期" type="date" value={a.day} onChange={(day) => patch({ day })} />
      </div>
      <Times start={a.start} end={a.end} onChange={(start, end) => patch({ start, end })} />
      {a.end < a.start && <small className="fine">结束时间为次日 {a.end}</small>}
      <Input label="地点" value={a.room} onChange={(room) => patch({ room })} placeholder="选填" />
      <Multi title="与兼职冲突时">
        <SelectRow
          label="仅提醒"
          sub="保留兼职，标出冲突时长"
          active={!a.hard}
          onClick={() => patch({ hard: false })}
        />
        <SelectRow
          label="不可占用"
          sub="避开上班或通勤冲突的岗位"
          active={a.hard}
          onClick={() => patch({ hard: true })}
        />
      </Multi>
      {activity && (
        <button
          className="text-btn orange"
          onClick={() =>
            push(
              <Confirm
                title="删除活动？"
                body={a.title}
                ok="删除"
                danger
                onYes={() => {
                  set((s) => ({ ...s, activities: s.activities.filter((v) => v.id !== a.id) }))
                  pop()
                }}
              />
            )
          }
        >
          删除活动
        </button>
      )}
    </Sheet>
  )
}
function BookingDetail({ booking: b }: { booking: Booking }) {
  const { set, pop, push, toast } = useApp(),
    j = b.job
  const release = () => {
    set((s) => ({ ...s, bookings: s.bookings.filter((v) => v.id !== b.id) }))
    pop()
    toast('已释放本机日程')
  }
  return (
    <Sheet
      title="已确认的兼职"
      footer={
        <button
          className="btn outline"
          onClick={() =>
            push(
              <Confirm
                title="取消日程占用"
                ok="确认释放"
                cancel="保留日程"
                danger
                onYes={release}
                body={
                  <>
                    <div className="soft">
                      <h3>{j.title}</h3>
                      <p>
                        {dateLabel(j.day)} · {j.start}–{j.end}
                      </p>
                      <div className="booking-time">
                        将释放 {relative(b.from, j.day)}–{relative(b.to, j.day)}
                      </div>
                    </div>
                    <Note>只取消本机的这一次日程，请另行联系中介取消上班。</Note>
                  </>
                }
              />
            )
          }
        >
          取消占用
        </button>
      }
    >
      <div className="soft mint">
        <h3>{j.title}</h3>
        <p>
          {dateLabel(j.day)} · {j.start}–{j.end}
        </p>
        <b>
          占用 {relative(b.from, j.day)}–{relative(b.to, j.day)}
        </b>
      </div>
      <Row label="出发点" value={b.leaveFrom} />
      <Row label="地点" value={j.place.address} />
      <Row label="当天报价" value={labelPay(j)} />
      <Row icon={<BookOpen />} label="招聘原文" value={j.sender} click={() => push(<Raw job={j} />)} />
      <Note kind="info">确认后的时间以当时记录为准。更换默认出发点不会改动已接班次。</Note>
    </Sheet>
  )
}
function CourseEdit({
  initial,
  instance,
  prefs,
  onSave,
  onDelete,
}: {
  initial?: Course
  instance?: EventRow
  prefs: Prefs
  onSave: (c: Course, d?: string) => void
  onDelete?: () => void
}) {
  const { day, push, pop, toast } = useApp()
  const key = instance?.key
  const [c, setC] = useState<Course>(initial || blankCourse(prefs, weekday(day)))
  const [once, single] = useState(!!key)
  const [v, change] = useState<Occurrence>((key && initial?.overrides[key]) || { ...c, day: key || c.day })
  const patch = (p: Partial<Course>) => setC({ ...c, ...p })
  const val = once ? v : c
  const occurrence = (p: Partial<Occurrence>) => (once ? change({ ...v, ...p }) : patch(p))
  const remove = () => {
    push(
      <Confirm
        title={once ? '取消这一次课？' : '删除整组课程？'}
        body={once ? '其他周的课程安排保持不变。' : '这门课的所有周次和调课记录都将删除。'}
        ok="确认"
        danger
        onYes={() => {
          if (once && key) onSave({ ...c, overrides: { ...c.overrides, [key]: null } })
          else onDelete?.()
          pop()
        }}
      />
    )
  }
  const save = () => {
    if (!c.title.trim()) return toast('请填写课程名称')
    if (!validTime(val.start) || !validTime(val.end) || minutes(val.start) >= minutes(val.end))
      return toast('请核对上课和下课时间')
    if (!validDay(val.day)) return toast('请核对日期')
    if (once && key) {
      onSave({ ...initial!, overrides: { ...initial!.overrides, [key]: v } }, v.day)
      pop()
      return
    }
    if (!c.weeks.length) return toast('至少选一周')
    const saveAll = () => {
      const next = { ...c, title: c.title.trim(), weeks: [...c.weeks].sort((a, b) => a - b), overrides: {} }
      const week = c.weeks.includes(weekNo(day, prefs)) ? weekNo(day, prefs) : next.weeks[0]
      onSave(next, courseOccurrence(next, week, prefs).day)
      pop()
    }
    if (Object.keys(c.overrides).length)
      push(
        <Confirm
          title="重设整组课程？"
          body="修改系列会替换这门课已有的临时调课或停课设置。"
          ok="修改系列"
          onYes={saveAll}
        />
      )
    else saveAll()
  }
  return (
    <Sheet
      title={initial ? '调整课程' : '手动添加课程'}
      footer={
        <button className="btn primary" onClick={save}>
          {initial ? '保存调整' : '添加课程'}
        </button>
      }
    >
      {key && (
        <>
          <h3>{initial?.title}</h3>
          <Options
            items={['只改这次', '修改系列']}
            value={once ? '只改这次' : '修改系列'}
            cols={2}
            onChange={(v) => single(v === '只改这次')}
          />
        </>
      )}
      {once ? (
        <Input label="新日期" type="date" value={v.day} onChange={(day) => occurrence({ day })} />
      ) : (
        <>
          <Input
            label="课程名称"
            placeholder="例 大学英语"
            value={c.title}
            onChange={(title) => patch({ title })}
          />
          <Multi title="每周几">
            <Options
              items={labels}
              value={weekText(c.day)}
              cols={4}
              onChange={(label) => patch({ day: plus(prefs.firstMonday, labels.indexOf(label)) })}
            />
          </Multi>
        </>
      )}
      <Times
        labels={['上课', '下课']}
        start={val.start}
        end={val.end}
        onChange={(start, end) => occurrence({ start, end })}
      />
      <Input label="教室" placeholder="选填" value={val.room} onChange={(room) => occurrence({ room })} />
      {once ? (
        <small className="fine">其他周的课程保持不变。</small>
      ) : (
        <Multi title="上课周次" sub={describeWeeks(c.weeks)}>
          <Options
            items={['1–16 周', '单周', '双周', '清空']}
            cols={4}
            value=""
            onChange={(v) =>
              patch({
                weeks:
                  v === '清空'
                    ? []
                    : parseWeeks('1-16' + (v.includes('单') ? '单' : v.includes('双') ? '双' : '')),
              })
            }
          />
          <div className="week-options options">
            {Array.from({ length: Math.max(24, ...c.weeks) }, (_, i) => i + 1).map((w) => (
              <button
                key={w}
                className={c.weeks.includes(w) ? 'selected' : ''}
                onClick={() => patch({ weeks: mix(c.weeks, w) })}
              >
                {w}
              </button>
            ))}
          </div>
        </Multi>
      )}
      {onDelete && (
        <button className="text-btn orange" onClick={remove}>
          {once ? '本次停课' : '删除这门课'}
        </button>
      )}
    </Sheet>
  )
}
export function editCourse(context: ReturnType<typeof useApp>, e?: EventRow, course?: Course) {
  const { s, push, select, set, toast } = context,
    c = course || e?.course
  push(
    <CourseEdit
      initial={c}
      instance={e}
      prefs={s.prefs}
      onSave={(course, day) => {
        set((v) => ({ ...v, courses: [...v.courses.filter((a) => a.id !== course.id), course] }))
        if (day) select(day)
        toast('课表和可用时段已更新')
      }}
      onDelete={
        c
          ? () => {
              set((v) => ({ ...v, courses: v.courses.filter((x) => x.id !== c.id) }))
              toast('已删除该课程')
            }
          : undefined
      }
    />
  )
}
function CourseList() {
  const app = useApp(),
    { s } = app
  return (
    <Page
      title="本学期课程"
      footer={
        <button className="btn primary" onClick={() => editCourse(app)}>
          手动添加课程
        </button>
      }
    >
      <div className="card">
        <b>{s.prefs.campus}</b>
        <p>
          {s.prefs.term} · 首周周一 {s.prefs.firstMonday}
        </p>
      </div>
      {s.courses.map((c) => (
        <button className="card course-row" key={c.id} onClick={() => editCourse(app, undefined, c)}>
          <BookOpen />
          <div className="grow">
            <b>{c.title}</b>
            <p>
              {weekText(c.day)} {c.start}–{c.end} · {describeWeeks(c.weeks)}
            </p>
            <small>{c.room}</small>
          </div>
          <ChevronRight size={16} />
        </button>
      ))}
    </Page>
  )
}
function SchoolBanner({ p }: { p: Prefs }) {
  return (
    <div className="school soft mint">
      <Landmark size={34} />
      <div>
        <h3>正方教务系统</h3>
        <p>
          {p.campus} · {p.term}
        </p>
      </div>
    </div>
  )
}
function PreviewCourses({ prefs, initial, notes }: { prefs: Prefs; initial: Course[]; notes: string[] }) {
  const { push, close, set, toast, select, day, s } = useApp()
  const [courses, update] = useState(initial)
  const complete = () => {
    const save = () => {
      set((v) => ({
        ...v,
        prefs: {
          ...v.prefs,
          term: prefs.term,
          firstMonday: prefs.firstMonday,
          campus: prefs.campus,
          portal: prefs.portal,
          slots: prefs.slots,
        },
        courses,
      }))
      const week = weekNo(day, prefs)
      if (!courses.some((c) => c.weeks.includes(week)))
        select(courseOccurrence(courses[0], courses[0].weeks[0], prefs).day)
      close()
      toast('已导入 ' + courses.length + ' 项课程')
    }
    if (s.courses.length)
      push(
        <Confirm
          title="替换已导入课表？"
          body="本学期旧课程和旧调课记录会被替换，临时活动和已确认的兼职都保留。"
          ok="替换课表"
          onYes={save}
        />
      )
    else save()
  }
  return (
    <Page
      title="核对课表"
      footer={
        <>
          <button
            className="btn outline"
            onClick={() => push(<CourseEdit prefs={prefs} onSave={(v) => update([...courses, v])} />)}
          >
            补一门课
          </button>
          <button className="btn primary" disabled={!courses.length} onClick={complete}>
            确认导入 {courses.length} 项
          </button>
        </>
      }
    >
      <SchoolBanner p={prefs} />
      <small className="fine">第一周从 {prefs.firstMonday} 开始。请核对周次和节次时间，点课程可修改。</small>
      {notes.length > 0 && (
        <Note>
          另有 {notes.length} 个课表单元格需要手动核对。{notes.slice(0, 4).join('、')}
        </Note>
      )}
      <div className="card rows">
        {courses.map((c) => (
          <button
            key={c.id}
            className="course-row"
            onClick={() =>
              push(
                <CourseEdit
                  initial={c}
                  prefs={prefs}
                  onSave={(next) => update(courses.map((v) => (v.id === next.id ? next : v)))}
                  onDelete={() => update(courses.filter((v) => v.id !== c.id))}
                />
              )
            }
          >
            <BookOpen size={20} color="#3176b3" />
            <div className="grow">
              <b>{c.title}</b>
              <p>
                {weekText(c.day)} {c.start}–{c.end}
              </p>
              {c.room && <small>{c.room}</small>}
            </div>
            <span className="tag">{describeWeeks(c.weeks)}</span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      <Note kind="info">导入后保留临时活动和已确认的兼职。</Note>
    </Page>
  )
}
function SlotEditor({ p, save }: { p: Prefs; save: (slots: [string, string][]) => void }) {
  const [slots, change] = useState(p.slots)
  const { pop, toast } = useApp()
  return (
    <Sheet
      title="每节课时间"
      footer={
        <>
          <button className="btn outline" onClick={() => change(standardSlots)}>
            重置
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (
                slots.some(
                  ([a, b], i) => !validTime(a) || !validTime(b) || a >= b || (i > 0 && a < slots[i - 1][1])
                )
              )
                return toast('请核对每节课的起止时间和顺序')
              save(slots)
              pop()
            }}
          >
            应用到本次导入
          </button>
        </>
      }
    >
      <p className="fine">当课表只提供节次，使用这里的时间换算。默认时间仅供参考，请按实际作息调整。</p>
      {slots.map(([a, b], i) => (
        <div key={i} className="slot-row">
          <b>第 {i + 1} 节</b>
          <Times start={a} end={b} onChange={(x, y) => change(slots.map((s, n) => (i === n ? [x, y] : s)))} />
        </div>
      ))}
    </Sheet>
  )
}
export function SchoolImport() {
  const app = useApp(),
    { s, push, pop } = app
  const [p, update] = useState(s.prefs)
  const patch = (v: Partial<Prefs>) => update({ ...p, ...v })
  const [custom, show] = useState(false),
    [error, warn] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { busy, run } = useTask()
  const load = async (data: Uint8Array, name: string) => {
    const report = await importCourses(data, name, p)
    push(<PreviewCourses prefs={p} initial={report.courses} notes={report.notices} />)
  }
  const withCheck = (action: () => Promise<void>) =>
    run(async () => {
      warn('')
      if (!validDay(p.firstMonday) || weekday(p.firstMonday) !== 1) {
        warn('第一周的起始日必须是周一')
        return
      }
      try {
        await action()
      } catch (e) {
        warn(e instanceof Error ? e.message : '课表读取失败，请检查文件')
      }
    })
  const portal = () =>
    withCheck(async () => {
      if (!android) {
        warn('请使用安卓安装包打开校园登录入口，或在这里选择已有的课表文件。')
        return
      }
      const html = await call<string>('portal', { url: p.portal })
      if (html) await load(new TextEncoder().encode(html), '个人课表.html')
    })
  const [manual, setManual] = useState(false)
  return (
    <Sheet
      title="导入课表"
      footer={
        <button className="btn primary" disabled={busy} onClick={portal}>
          {busy ? <Spinner /> : <Globe2 size={18} />}打开学校官网
        </button>
      }
    >
      <SchoolBanner p={p} />
      <Row label="学校" value={p.campus} click={() => show(!custom)} />
      {custom && (
        <>
          <Input label="学校全称" value={p.campus} onChange={(campus) => patch({ campus })} />
          <Input
            label="学校 HTTPS 教务入口（edu.cn）"
            value={p.portal}
            onChange={(portal) => patch({ portal })}
          />
          <button className="text-btn" onClick={() => patch({ campus: '浙江工业大学', portal: ZJUT_SSO })}>
            使用浙江工业大学正方入口
          </button>
        </>
      )}
      <Multi title="学期">
        <Options
          items={[...terms.map((t) => t.term), '其他学期']}
          value={manual ? '其他学期' : p.term}
          onChange={(v) => {
            const found = terms.find((t) => t.term === v)
            if (found) patch(found)
            setManual(!found)
          }}
        />
      </Multi>
      {(manual || !terms.some((t) => t.term === p.term)) && (
        <Input label="学期名称" value={p.term} onChange={(term) => patch({ term })} />
      )}
      <Input
        label="第一周周一"
        type="date"
        value={p.firstMonday}
        onChange={(firstMonday) => patch({ firstMonday })}
      />
      <Row
        label="核对节次时间"
        value={p.slots[0].join('–') + ' 起'}
        click={() => push(<SlotEditor p={p} save={(slots) => patch({ slots })} />)}
      />
      <small className="fine">
        仅在学校官网登录，应用不保存教务密码。进入学生课表查询，显示整张课表后再点读取。请按学校实际作息核对每节课时间。
      </small>
      {p.portal === ZJUT_SSO && (
        <small className="fine">
          浙工大统一认证使用 HTTPS，认证后可能跳转至校方 HTTP 教务页。如不希望在线访问，请使用文件导入。
        </small>
      )}
      {error && <Note>{error}</Note>}
      <input
        hidden
        type="file"
        ref={input}
        accept=".xls,.xlsx,.html,.htm,.csv,.json,.ics,.tsv"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file)
            withCheck(async () => {
              if (file.size > 8 * 1024 * 1024) throw new Error('请使用 8 MB 以内的个人课表')
              await load(new Uint8Array(await file.arrayBuffer()), file.name)
            })
        }}
      />
      <button className="wide-btn pale" disabled={busy} onClick={() => input.current?.click()}>
        <FileSpreadsheet size={18} />
        选择课表文件
      </button>
      <small className="fine center">支持 XLS、XLSX、HTML、CSV、JSON 和 ICS</small>
      <button
        className="text-btn center"
        onClick={() => {
          pop()
          editCourse(app)
        }}
      >
        手动添加课程
      </button>
    </Sheet>
  )
}

export function Schedule() {
  const app = useApp(),
    { s, push, day, ev, filter, setFilter, go } = app
  const calendar = forDay(ev, day),
    free = gaps(ev, day, s.prefs),
    longest = maxGap(ev, day, s.prefs)
  const items = [
    ...calendar.map((e) => ({ from: e.from, to: e.to, event: e })),
    ...free.map((g) => ({ ...g, event: null })),
  ].sort((a, b) => a.from - b.from)
  const add = () => push(<ActivityEdit />)
  const search = (from: number, to: number) => {
    setFilter({ ...filter, start: clock(from), end: clock(to) })
    go('home')
  }
  return (
    <div className="screen schedule">
      <header className="top">
        <h1>日程</h1>
        <div className="inline">
          <button className="btn outline mini" onClick={() => push(<SchoolImport />)}>
            <CalendarDays size={16} />
            导入课表
          </button>
          <button className="btn primary mini" onClick={add}>
            <Plus size={17} />
            活动
          </button>
        </div>
      </header>
      <div className="scroll core">
        <Week />
        <div className="between day-title">
          <h3>{dateLabel(day)}</h3>
          <small>最长空档 {longest ? duration(longest.size) : '暂无'}</small>
        </div>
        {!s.courses.length && (
          <Note kind="info" action={() => push(<SchoolImport />)}>
            还没核对课程 · 从正方或文件导入
          </Note>
        )}
        <div className="agenda">
          {items.map(({ from, to, event: e }) => {
            const conflict =
              e && calendar.find((other) => other.id !== e.id && overlap(from, to, other.from, other.to) > 0)
            const icon =
              e?.kind === 'course' ? (
                <BookOpen />
              ) : e?.kind === 'job' ? (
                <BriefcaseBusiness />
              ) : (
                <CalendarDays />
              )
            return (
              <div key={e?.id || from + 'gap'} className={'agenda-line ' + (e?.kind || 'free')}>
                <div className="agenda-time">
                  <b>{relative(from, day)}</b>
                  <span>{relative(to, day)}</span>
                </div>
                <div className="rail">
                  <i />
                </div>
                {e ? (
                  <button
                    className="agenda-entry"
                    onClick={() =>
                      e.course
                        ? editCourse(app, e)
                        : e.booking
                          ? push(<BookingDetail booking={e.booking} />)
                          : push(<ActivityEdit activity={e.activity} />)
                    }
                  >
                    <div className="flex-start">
                      {icon}
                      <div className="grow">
                        <b>{e.title}</b>
                        <small>
                          {e.booking
                            ? e.booking.job.start + '–' + e.booking.job.end + ' 上班'
                            : e.room || '地点未填'}
                        </small>
                      </div>
                      <span className="tag">
                        {e.course ? '课程' : e.booking ? '已确认' : e.hard ? '不可占用' : '仅提醒'}
                      </span>
                      {e.booking && <ChevronRight size={16} />}
                    </div>
                    {e.booking && (
                      <small className="travel-note">
                        <Bus size={15} />
                        {e.to - e.from > rangeOf(e.booking.job).to - rangeOf(e.booking.job).from
                          ? '已含往返通勤 ' +
                            duration(
                              e.to - e.from - (rangeOf(e.booking.job).to - rangeOf(e.booking.job).from)
                            )
                          : '已按确认时间占用'}
                      </small>
                    )}
                    {conflict && (
                      <small className="orange clash">
                        与{conflict.title}重叠 {overlap(from, to, conflict.from, conflict.to)} 分钟
                      </small>
                    )}
                  </button>
                ) : (
                  <button className="agenda-entry free-entry" onClick={() => search(from, to)}>
                    <div className="flex-start">
                      <Clock3 />
                      <div className="grow">
                        <b>空闲 {duration(to - from)}</b>
                        <small>可安排兼职</small>
                      </div>
                      <span className="mini-pill">找兼职</span>
                    </div>
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <div className="more-actions">
          {!!s.courses.length && (
            <button onClick={() => push(<CourseList />)}>
              <BookMarked size={16} />
              本学期课程
            </button>
          )}
          <button onClick={() => editCourse(app)}>
            <Plus size={17} />
            手动加课
          </button>
        </div>
      </div>
    </div>
  )
}
