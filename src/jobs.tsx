import { useState, useMemo } from 'react'
import {
  ArrowDown,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  FileArchive,
  FilePlus2,
  Info,
  MapPin,
  MessageCircleMore,
  PenLine,
  Plus,
  Route as RouteIcon,
  Search,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react'
import {
  Job,
  Filter,
  clock,
  relative,
  dateLabel,
  money,
  duration,
  defaultFilter,
  plus,
  monthDay,
  today,
  orderedDays,
  weekText,
} from './domain'
import {
  quote,
  shiftKey,
  brokerKey,
  listJobs,
  clashTitle,
  conflicts,
  makeBookings,
  replaceShift,
  maxGap,
  gaps,
  mergeImports,
  Card,
  labelPay,
} from './engine'
import { useApp, Note, Sheet, Confirm, Page, Week, Row, Empty, GoDate, useTask, PagedRows } from './ui'
import { EditJob, Pending, addManual } from './ingest'
import { FilterSheet, SortSheet } from './settings'
import { OriginSheet, RouteSheet, kmLabel, ModeIcon } from './places'
import { copy } from './platform'
import { Campus } from './visuals'
import { DistanceBar } from './distance'
import { moneyBand, shiftLabel, timeLabel, spanLabel } from './pay'

function PayNumber({ value }: { value?: number }) {
  return (
    <span className={'pay' + (value == null ? ' unset' : '')}>
      {value == null ? (
        '待核算'
      ) : (
        <>
          <span>¥</span>
          {value.toFixed(2)}
        </>
      )}
    </span>
  )
}
export function Raw({ job: j }: { job: Job }) {
  const { toast } = useApp(),
    { run } = useTask()
  const doCopy = (t: string) =>
    run(async () => {
      await copy(t)
      toast('已复制，回微信搜索或联系发布人')
    })
  const keyword = j.sender || j.title
  return (
    <Sheet
      title="招聘原文"
      footer={
        <>
          <button className="btn outline" onClick={() => doCopy(keyword)}>
            复制{j.sender ? '发布人' : '关键词'}
          </button>
          <button className="btn primary" onClick={() => doCopy(j.raw || j.desc || j.title)}>
            复制原文
          </button>
        </>
      }
    >
      <div className="spread">
        <MessageCircleMore color="var(--green)" size={30} />
        <div>
          <b>{j.sender || '发布人未注明'}</b>　<span className="muted">{j.group || '群名未注明'}</span>
          <small className="block">{j.sent || '发送时间未注明'}</small>
        </div>
      </div>
      <article className="pre soft selectable">{j.raw || j.desc || j.title}</article>
      <button className="text-btn" onClick={() => doCopy(j.title)}>
        复制岗位关键词「{j.title}」
      </button>
      <small className="fine">回微信在群内搜索原文，私聊发布人。应用不会自动报名。</small>
    </Sheet>
  )
}
export function PaySheet({ job: j }: { job: Job }) {
  const { s, pop } = useApp(),
    p = s.prefs,
    q = quote(j, p),
    period = q.period
  const spend = period ? period.total : q.travelKnown ? q.total : undefined
  const net = period ? period.net : q.net
  return (
    <Sheet
      title="薪资明细"
      footer={
        <button className="btn primary" onClick={() => pop()}>
          知道了
        </button>
      }
    >
      <div className="moneybox">
        <Wallet size={26} />
        {q.rate != null ? (
          <>
            <PayNumber value={q.rate} />
            <span>{period ? period.days + ' 天平均实际时薪' : '实际时薪'}</span>
          </>
        ) : (
          <>
            <span className="pay">{shiftLabel(j, q)}</span>
            <span>当天总薪资</span>
          </>
        )}
      </div>
      {(j.amountMax != null || j.minimumPay) && (
        <Note kind="info">按报价低值估算到手收入和实际时薪，未计不确定的提成或奖金。</Note>
      )}
      <div className="rows">
        <Row label={period ? '常规报价' : '招聘报价'} value={labelPay(j)} />
        <Row label="上班时长" value={duration(q.span ?? 0)} />
        {j.rest > 0 && <Row label="不计薪休息" value={duration(j.rest)} />}
        {period ? (
          <>
            {!!period.training && (
              <Row label="培训工资" value={money(j.trainingPay) + ' × ' + period.training + ' 天'} />
            )}
            <Row label="常规工资" value={money(q.gross) + ' × ' + period.regular + ' 天'} />
            <Row label="工资合计" value={money(period.wages)} />
            {!!period.costs && <Row label="每班扣费合计" value={'− ' + money(period.costs)} />}
            <Row label="往返车费合计" value={period.trips != null ? '− ' + money(period.trips) : '待补充'} />
          </>
        ) : (
          <>
            <Row label="计薪时间" value={duration(q.paid)} />
            <Row label="总薪资" value={shiftLabel(j, q)} />
            {!!j.deduction && <Row label="每班扣费" value={'− ' + money(j.deduction)} />}
            <Row label="往返车费" value={q.fare != null ? '− ' + money(q.fare) : '待补充'} />
          </>
        )}
        <Row
          label="总占用时间"
          value={spend != null ? duration(spend) : q.travelKnown ? '相邻班次重叠' : '需确认通勤'}
        />
        <Row label="扣费后" value={money(net)} />
      </div>
      {net != null && spend != null && q.rate != null && (
        <div className="soft">
          <b>
            {money(net)} ÷ {duration(spend)} ≈ ¥{q.rate.toFixed(2)}/小时
          </b>
        </div>
      )}
      {(j.unit === '件' || j.unit === '月') && (
        <Note kind="info">按件或按月报价无法确定单班收入。确认单班工资后可在编辑岗位中改为元 / 天。</Note>
      )}
      {(!q.travelKnown || q.fare == null) && (
        <Note kind="info">往返时间、车费均需填写，免费请填 0。可在兼职详情中补充。</Note>
      )}
      <small className="fine">
        总占用时间含去程、工作、休息和返程。只扣除明确的费用，不扣餐费和可退押金。
        {period && '按最少连做天数估算，假设每天的班次时长、通勤和扣费相同。'}
      </small>
    </Sheet>
  )
}
function ConflictSheet({ job: j }: { job: Job }) {
  const { s, ev, go, push, close, select } = useApp(),
    q = quote(j, s.prefs),
    list = conflicts(j, s.prefs, ev)
  return (
    <Sheet
      title="时间冲突"
      footer={
        <>
          <button
            className="btn outline"
            onClick={() => {
              select(list[0]?.day || j.day)
              close()
              go('schedule')
            }}
          >
            查看日程
          </button>
          <button
            className="btn primary"
            onClick={() => {
              close()
              push(<JobDetail jobId={j.id} />)
            }}
          >
            查看兼职
          </button>
        </>
      }
    >
      {list.map((c, i) => (
        <div key={i} className="warning-block">
          <div className="soft amber">
            <b>{clashTitle(c, q)}</b>
            <p>
              {dateLabel(c.day)} · {j.title}
            </p>
          </div>
          {c.e && (
            <Row
              icon={<BookOpen color="#347dd1" />}
              label={c.title}
              value={relative(c.e.from, c.day) + '–' + relative(c.e.to, c.day)}
            />
          )}
          {c.out > 0 && (
            <Row
              icon={<ModeIcon mode={q.route.mode} />}
              label="去程"
              value={relative(q.from, j.day) + '–' + j.start}
            />
          )}
          <Row
            icon={<BriefcaseBusiness />}
            label="上班时间"
            value={j.start + '–' + relative(q.workTo, j.day)}
          />
          {(c.back > 0 || c.type === '超时') && q.route.back != null && (
            <Row
              icon={<ModeIcon mode={q.route.mode} />}
              label="返程"
              value={j.end + '–' + relative(q.to, j.day)}
            />
          )}
          {c.e && (
            <p>
              {[
                c.out ? '去程占用 ' + c.out + ' 分钟' : '',
                c.work ? '上班占用 ' + c.work + ' 分钟' : '',
                c.back ? '返程占用 ' + c.back + ' 分钟' : '',
              ]
                .filter(Boolean)
                .join('，')}
              。
            </p>
          )}
        </div>
      ))}
      <small className="fine">
        岗位仍在列表里，是否报名由你决定。{!q.travelKnown && '通勤时间未补全，实际冲突可能更长。'}
      </small>
    </Sheet>
  )
}
function Warning({ card }: { card: Card }) {
  const { push } = useApp(),
    { clashes, q, job } = card
  if (!clashes.length) return null
  return (
    <Note action={() => push(<ConflictSheet job={job} />)}>
      {clashTitle(clashes[0], q)}
      {clashes.length > 1 ? ' 等 ' + clashes.length + ' 项' : ''}
    </Note>
  )
}
function ConfirmWork({ job: j }: { job: Job }) {
  const { s, set, ev, toast, push, pop, close, select, go } = useApp(),
    q = quote(j, s.prefs)
  const clashes = conflicts(j, s.prefs, ev)
  const schedule = () => {
    if (clashes.some((c) => c.block)) return toast('与不可占用的日程冲突，请先调整')
    if (j.minDays > 1 && q.total > 1440) return toast('相邻班次重叠，请核对时间或分天安排')
    const records = makeBookings(j, s.prefs)
    set((v) => ({ ...v, bookings: [...v.bookings, ...records] }))
    select(j.day)
    close()
    go('schedule')
    toast('已加入本机日程')
  }
  return (
    <Sheet
      title="确认上班"
      footer={
        <>
          <button className="btn outline" onClick={() => pop()}>
            再想想
          </button>
          <button className="btn primary" onClick={schedule} disabled={clashes.some((c) => c.block)}>
            加入日程
          </button>
        </>
      }
    >
      <div>
        <h2>已和中介确认录用？</h2>
        <p className="fine">这里只记录日程，不会发送微信消息。</p>
      </div>
      <div className="soft">
        <h3>{j.title}</h3>
        <p>
          {dateLabel(j.day)} · {j.start}–{j.end}
        </p>
        <div className="booking-time">
          <Clock3 size={21} />
          占用 {relative(q.from, j.day)}–{relative(q.to, j.day)}
        </div>
        <small className="fine">
          {q.travelKnown
            ? '已含往返通勤 ' + duration(q.route.out! + q.route.back!)
            : '路线未补全，只占用已知时间'}
        </small>
      </div>
      {j.minDays > 1 && (
        <Note kind="info">
          将连续加入 {j.minDays} 天，至 {monthDay(plus(j.day, j.minDays - 1))}，每天占用相同时段。
          {j.trainingDays ? '前 ' + j.trainingDays + ' 天为培训。' : ''}
          {q.period && '预计总工资 ' + money(q.period.wages) + '。'}
          {q.period?.net != null && '扣除车费和每班费用后约 ' + money(q.period.net) + '。'}
        </Note>
      )}
      {j.long && <Note kind="info">长期岗位只加入已明确的 {j.minDays} 天，请核对后续排班。</Note>}
      {j.day < today() && (
        <Note kind="info">上班日期早于今天，请核对原文日期。仍可将这份兼职补记到日程。</Note>
      )}
      {clashes.map((c, i) => (
        <Note key={i}>
          {monthDay(c.day)} · {clashTitle(c, q)}
        </Note>
      ))}
      {!q.travelKnown && (
        <Note
          action={() =>
            push(
              <RouteSheet
                job={j}
                onSave={(v) => {
                  set((d) => replaceShift(d, j, v))
                  pop()
                }}
              />
            )
          }
        >
          补充往返时间后可核对完整行程
        </Note>
      )}
    </Sheet>
  )
}
function Filled({ job: j, next }: { job: Job; next?: Job }) {
  const { s, set, pop, toast, replace } = useApp()
  return (
    <Sheet
      title="这家已满"
      footer={
        <>
          <button className="btn outline" onClick={() => pop()}>
            取消
          </button>
          <button
            className="btn primary"
            onClick={() => {
              set((v) => ({ ...v, full: [...new Set([...v.full, brokerKey(j)])] }))
              pop()
              if (next) replace(<JobDetail jobId={next.id} />)
              else pop()
              toast(next ? '已切换到下一家，请重新联系' : '已标记，该班次暂无其他报价')
            }}
          >
            {next ? '标记并切换' : '标记已满'}
          </button>
        </>
      }
    >
      <p className="fine">只标记这位中介的本次班次。</p>
      <div className="soft">
        <small>当前报价</small>
        <div className="between">
          <h3>{j.sender || '发布人未注明'}</h3>
          <b>{labelPay(j)}</b>
        </div>
        <p>
          {monthDay(j.day)} · {j.title}
        </p>
      </div>
      {next ? (
        <>
          <div className="soft mint">
            <small>下一家报价</small>
            <div className="between">
              <h3>{next.sender || '其他发布人'}</h3>
              <b className="green">{labelPay(next)}</b>
            </div>
            <p>预计实际时薪 {money(quote(next, s.prefs).rate)}</p>
          </div>
          <small className="fine">换一家后，请重新询问名额。招聘原文与联系人一起切换。</small>
        </>
      ) : (
        <Note kind="info">没有其他符合当前条件的报价。可在「偏好 → 本地数据管理」中恢复。</Note>
      )}
    </Sheet>
  )
}
export function JobDetail({ jobId }: { jobId: string }) {
  const { s, push, pop, set, toast, ev, filter, sort, select } = useApp()
  const { run } = useTask()
  const j = s.jobs.find((j) => j.id === jobId)
  if (!j) return <Page title="兼职详情">该岗位已移除</Page>
  const card = listJobs(s, j.day, filter, sort, ev).cards.find((c) => c.job.id === j.id)
  const next = card?.alternatives[0],
    q = quote(j, s.prefs),
    clashes = conflicts(j, s.prefs, ev)
  const route = () =>
    push(
      <RouteSheet
        job={j}
        onSave={(v) => {
          set((d) => replaceShift(d, j, v))
          toast('路线和实际时薪已更新')
        }}
      />
    )
  const edit = () =>
    push(
      <EditJob
        job={j}
        onSave={(v) => {
          set((d) => replaceShift(d, j, v))
          select(v.day)
          toast('已保存修改')
        }}
      />
    )
  const arrival = s.prefs.originType === '学校' ? '回校' : '返回'
  const blocked = clashes.some((c) => c.block)
  return (
    <Page
      title="兼职详情"
      right={
        <button className="icon" onClick={edit} aria-label="编辑岗位">
          <PenLine size={18} />
        </button>
      }
      footer={
        <>
          <button className="btn bare shrink" onClick={() => push(<Filled job={j} next={next} />)}>
            这家已满
          </button>
          <button
            className="btn outline"
            onClick={() =>
              run(async () => {
                await copy(j.raw || j.title)
                toast('招聘原文已复制')
              })
            }
          >
            <Copy size={17} />
            复制原文
          </button>
          <button className="btn primary" disabled={blocked} onClick={() => push(<ConfirmWork job={j} />)}>
            确认上班
          </button>
        </>
      }
    >
      <div className="card detail-title">
        <h2>
          {j.title} <span className="tag">{j.category}</span>
        </h2>
        <div className="info-line">
          <CalendarDays size={16} />
          {dateLabel(j.day)} <i /> {timeLabel(j)}
        </div>
        <button className="quote" onClick={() => push(<PaySheet job={j} />)}>
          <div>
            <span className="quote-label">
              总薪资 <Info size={14} />
            </span>
            <strong className={'pay' + (q.dayPay == null ? ' unset' : '')}>{shiftLabel(j, q)}</strong>
          </div>
          <div>
            <span className="quote-label">上班时长</span>
            <strong>{spanLabel(q.span)}</strong>
          </div>
        </button>
        <button className="detail-pay-row" onClick={() => push(<PaySheet job={j} />)}>
          <span>
            {q.training ? '培训日' : labelPay(j)}
            {j.unit === '时' && !q.training ? ' × ' + spanLabel(q.paid) : ''}
          </span>
          <span className="green">
            薪资明细 <ChevronRight size={15} />
          </span>
        </button>
        {!!j.trainingDays && j.trainingPay != null && (
          <p className="small">
            前 {j.trainingDays} 天培训日薪 {money(j.trainingPay)}，其余 {j.minDays - j.trainingDays} 天常规班{' '}
            {moneyBand(q.gross, q.grossMax, j.minimumPay)}。
          </p>
        )}
        {!!j.deduction && (
          <p className="small">
            每班另扣 {money(j.deduction)}，{q.period ? '常规班' : ''}扣费后 {money(q.takeHome)}。
          </p>
        )}
        {q.period && (
          <p className="small">
            连做 {q.period.days} 天预计工资合计{' '}
            <b>
              {money(q.period.wages)}
              {j.minimumPay || j.amountMax != null ? '起' : ''}
            </b>
            {q.period.net != null
              ? '，扣除车费和每班费用后约 ' + money(q.period.net) + '。'
              : '，补充车费后可核算到手总额。'}
          </p>
        )}
      </div>
      <div className="card commute">
        <div className="between">
          <h3>往返通勤</h3>
          <button className="text-btn" onClick={route}>
            <RouteIcon size={16} />
            {q.travelKnown ? '查看路线' : '补充路线'}
            <ChevronRight size={16} />
          </button>
        </div>
        <button className="between addressline" onClick={route}>
          <span>
            <MapPin size={16} />
            {j.place.address || '线上'}
          </span>
          <small>
            {q.route.km != null ? '直线 ' : ''}
            {kmLabel(q.route.km)}
          </small>
        </button>
        <div className="timeline">
          {[
            [q.route.out != null ? relative(q.from, j.day) : '--:--', '出发'],
            [j.start, '上班'],
            [relative(q.workTo, j.day), '下班'],
            [q.route.back != null ? relative(q.to, j.day) : '--:--', arrival],
          ].map(([t, l]) => (
            <div key={l}>
              <i />
              <b>{t}</b>
              <small>{l}</small>
            </div>
          ))}
        </div>
        <div className="info-line">
          <ModeIcon mode={q.route.mode} />
          {q.travelKnown
            ? q.route.out === q.route.back
              ? '单程 ' + q.route.out + ' 分钟'
              : '往返 ' + duration(q.route.out! + q.route.back!)
            : '时长待补充'}{' '}
          <i /> 往返车费 {money(q.fare)}
        </div>
        <Warning card={{ job: j, q, clashes, alternatives: [] }} />
        {!q.travelKnown && (
          <Note kind="info" action={route}>
            补充路线可查看通勤时间和实际时薪
          </Note>
        )}
      </div>
      <div className="card job-req">
        <h3>工作要求</h3>
        {(j.settlement !== '未注明' || j.meal !== '未注明') && (
          <p>
            {[j.settlement, j.meal]
              .filter((item) => item !== '未注明')
              .map((item) => (
                <span className="tag" key={item}>
                  {item}
                </span>
              ))}
          </p>
        )}
        <p>
          {[
            j.sex === '未注明'
              ? '性别未注明'
              : j.sex === '不限'
                ? '男女不限'
                : j.sex === '男' || j.sex === '女'
                  ? j.sex + '生'
                  : j.sex,
            j.minAge || j.maxAge ? (j.minAge || '不限') + '–' + (j.maxAge || '不限') + ' 岁' : '年龄未注明',
            j.rest ? '休息 ' + duration(j.rest) + '不计薪' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {j.desc && <div className="job-desc selectable">{j.desc}</div>}
        {(j.long || j.minDays > 1) && (
          <Row label="工作天数" value={(j.long ? '长期工 · ' : '') + '最少 ' + j.minDays + ' 天'} />
        )}
        <Row label="押金" value={j.deposit != null ? money(j.deposit) : '未注明'} />
      </div>
      <div className="card rows">
        <Row
          icon={<MessageCircleMore />}
          label="招聘原文"
          value={[j.sender, j.group].filter(Boolean).join(' · ') || '查看内容'}
          click={() => push(<Raw job={j} />)}
        />
      </div>
      {!!next && (
        <small className="fine">另有 {card!.alternatives.length} 家可选报价，当前中介招满后可切换。</small>
      )}
      <button
        className="text-btn center orange"
        onClick={() =>
          push(
            <Confirm
              title="移除这条报价？"
              body="将移除当前中介的这条报价。其他中介和已确认的日程不受影响。"
              ok="移除"
              danger
              onYes={() => {
                set((v) => ({ ...v, jobs: v.jobs.filter((x) => x.id !== j.id) }))
                pop()
              }}
            />
          )
        }
      >
        移除此报价
      </button>
    </Page>
  )
}

function JobTile({ card }: { card: Card }) {
  const { push } = useApp()
  const { job: j, q, clashes } = card
  const pay = shiftLabel(j, q)
  const when = timeLabel(j)
  const span = spanLabel(q.span)
  const distance = kmLabel(q.route.km)
  const alert = clashes[0] && clashTitle(clashes[0], q)
  return (
    <article className={'card job-tile' + (alert ? ' with-clash' : '')}>
      <button
        className="tile-hit"
        aria-label={[j.title, when, span, distance, '总薪资' + pay].join('，')}
        onClick={() => push(<JobDetail jobId={j.id} />)}
      >
        <span className="tile-time">
          {j.start}
          <span className="dash">–</span>
          {j.end < j.start && '次日 '}
          {j.end}
        </span>
        <span className="tile-facts">
          <span className="tile-duration">
            {!alert && <Clock3 size={15} />}
            {span}
          </span>
          <span className="tile-distance">
            <MapPin size={15} />
            {distance}
          </span>
        </span>
        <strong className={'tile-salary' + (q.dayPay == null ? ' missing' : pay.length > 7 ? ' wide' : '')}>
          {pay}
        </strong>
      </button>
      {alert && (
        <button
          className="tile-warning"
          aria-label={alert}
          title={alert}
          onClick={() => push(<ConflictSheet job={j} />)}
        >
          <CalendarClock size={17} />
        </button>
      )}
    </article>
  )
}
function DayPicker() {
  const { s, pop, select, push } = useApp()
  const now = today()
  const shifts = new Map<string, Set<string>>()
  for (const j of s.jobs) {
    const keys = shifts.get(j.day) || new Set<string>()
    shifts.set(j.day, keys.add(shiftKey(j)))
  }
  const days = orderedDays([...shifts.keys()], now)
  return (
    <Sheet title="有兼职的日期">
      <p className="fine">以下按已导入的班次统计，切换日期后会应用当前筛选条件。</p>
      {days.map((d) => (
        <Row
          key={d}
          label={dateLabel(d)}
          value={(d < now ? '往期 · ' : d === now ? '今天 · ' : '') + shifts.get(d)!.size + ' 个班次'}
          click={() => {
            select(d)
            pop()
          }}
        />
      ))}
      <button
        className="btn pale"
        onClick={() => {
          pop()
          push(<GoDate />)
        }}
      >
        其他日期
      </button>
    </Sheet>
  )
}
function FreeTime() {
  const { s, day, ev, pop, go, filter, setFilter, toast } = useApp()
  const free = gaps(ev, day, s.prefs)
  return (
    <Sheet
      title={weekText(day) + '可用时段'}
      footer={
        <button
          className="btn outline"
          onClick={() => {
            pop()
            go('schedule')
          }}
        >
          查看完整日程
        </button>
      }
    >
      {!free.length ? (
        <p>这一天没有完整空档。可查看日程，或保留有课程提醒的兼职。</p>
      ) : (
        <p className="fine">选一个空档，查看上班时间完整落在其中的岗位。</p>
      )}
      {free.map((g) => (
        <Row
          key={g.from}
          label={clock(g.from) + '–' + clock(g.to)}
          value={duration(g.size)}
          click={() => {
            setFilter({ ...filter, start: clock(g.from), end: clock(g.to) })
            pop()
            toast('已按空档筛选，可在筛选中改回全天')
          }}
        />
      ))}
    </Sheet>
  )
}
export function Home() {
  const { s, day, ev, filter, setFilter, sort, push, select, set, chooseZIP, go, toast, showDemo, demo } =
    useApp()
  const [collapsed, fold] = useState(false)
  const { cards, total, blocked, filled } = useMemo(
    () => listJobs(s, day, filter, sort, ev),
    [s, day, filter, sort, ev]
  )
  const defaults = defaultFilter(s.prefs)
  const changed = Object.entries(filter).some(
    ([k, v]) => k !== 'payBasis' && (Array.isArray(v) ? v.length > 0 : v !== defaults[k as keyof Filter])
  )
  const g = maxGap(ev, day, s.prefs)
  const noData = !s.jobs.length
  const add = () =>
    addManual(push, day, (j) => {
      set((v) => mergeImports(v, [j]).store)
      select(j.day)
      toast('兼职已保存')
    })
  const title = noData
    ? s.pending.length
      ? '先核对导入的岗位'
      : '从微信群整理兼职'
    : total === 0
      ? '这天还没有岗位'
      : blocked || filled
        ? '当前班次已占用或招满'
        : '没有符合条件的岗位'
  const message = noData
    ? s.pending.length
      ? '补充缺少的信息后，岗位会出现在对应日期。'
      : '在微信里多选招聘消息，把聊天记录 ZIP 分享到这里，或从手机选择文件。'
    : total === 0
      ? '可以切换到有兼职的日期，或继续导入聊天记录。'
      : blocked || filled
        ? '与已确认兼职或不可占用活动冲突的班次会自动避开。'
        : '可放宽距离和薪资条件，或检查屏蔽偏好。'
  return (
    <div className={'screen home ' + (collapsed ? 'compact' : '')}>
      <header className="top home-top">
        <h1>找兼职</h1>
        <i className="separator" />
        <button className="location" onClick={() => push(<OriginSheet />)}>
          <MapPin size={17} />
          <span>{s.prefs.originType}</span>
          <ChevronDown size={16} />
        </button>
        <button className="btn primary import" onClick={chooseZIP}>
          <Download size={17} />
          导入 ZIP
        </button>
      </header>
      <div
        className="scroll core"
        onScroll={(e) => {
          const scroller = e.currentTarget
          const top = scroller.scrollTop
          if (!collapsed && top > 130) {
            const h = scroller.querySelector<HTMLElement>('.calendar-wrap')?.offsetHeight || 225
            scroller.style.setProperty('--calendar-height', h + 'px')
            fold(true)
          } else if (collapsed && top < 78) fold(false)
        }}
      >
        <div className="calendar-wrap">
          <Week home />
          <button className="availability" onClick={() => push(<FreeTime />)}>
            <div className="air-label">
              <Clock3 size={16} />
              {weekText(day)}
              {gaps(ev, day, s.prefs).length > 1 ? '最长空档' : '可用时段'}
            </div>
            <b>{g ? clock(g.from) + ' – ' + clock(g.to) : '暂无空档'}</b>
            <Campus />
          </button>
        </div>
        <Pending />
        <DistanceBar />
        {!s.courses.length && (
          <div className="no-table">
            <span>
              <BookOpen size={15} />
              还没核对课程
            </span>
            <button className="text-btn" onClick={() => go('schedule')}>
              导入课表
              <ChevronRight size={15} />
            </button>
          </div>
        )}
        <div className="results-bar">
          <button
            onClick={() => (s.jobs.length ? push(<DayPicker />) : push(<GoDate />))}
            className="result-count"
          >
            可选兼职 <span>{cards.length}</span>
          </button>
          <button onClick={() => push(<SortSheet />)} aria-label="选择排序">
            {sort}
            <ArrowDown size={15} />
          </button>
          <i className="separator" />
          <button className={changed ? 'active-filter' : ''} onClick={() => push(<FilterSheet />)}>
            <SlidersHorizontal size={17} />
            筛选
          </button>
        </div>
        {changed && (
          <button className="filter-status" onClick={() => setFilter(defaults)}>
            {filter.start ? filter.start + '–' + filter.end + ' ' : ''}已应用筛选 · 重置
            <X size={14} />
          </button>
        )}
        <div className="stack jobs">
          <PagedRows key={JSON.stringify([day, filter, sort])} items={cards}>
            {(c) => <JobTile key={c.job.id} card={c} />}
          </PagedRows>
          {!cards.length && (
            <Empty
              title={title}
              icon={noData ? <FileArchive size={28} /> : <Search size={26} />}
              actions={
                <div className="empty-acts">
                  {noData ? (
                    <button className="btn primary" onClick={chooseZIP}>
                      <FilePlus2 size={17} />
                      选择微信 ZIP
                    </button>
                  ) : changed ? (
                    <button className="btn primary" onClick={() => setFilter(defaults)}>
                      重置筛选
                    </button>
                  ) : (
                    <button className="btn primary" onClick={() => push(<DayPicker />)}>
                      查看其他日期
                    </button>
                  )}
                  {noData &&
                    !s.pending.length &&
                    !demo &&
                    document.documentElement.dataset.offline !== 'true' && (
                      <button className="btn outline" onClick={() => showDemo(true)}>
                        体验示例
                      </button>
                    )}
                </div>
              }
            >
              {message}
            </Empty>
          )}
        </div>
        <div className="more-actions">
          {!!s.jobs.length && (
            <button onClick={() => push(<DayPicker />)}>
              <CalendarDays size={15} />
              有兼职的日期
            </button>
          )}
          <button onClick={add}>
            <Plus size={16} />
            手动添加
          </button>
        </div>
        {demo && (
          <button className="text-btn center" onClick={() => showDemo(false)}>
            退出示例体验
          </button>
        )}
      </div>
    </div>
  )
}
