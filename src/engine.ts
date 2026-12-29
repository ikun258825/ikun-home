import {
  Activity,
  Booking,
  Course,
  Filter,
  Job,
  Occurrence,
  Place,
  Prefs,
  Route,
  Store,
  base,
  clock,
  dateFrom,
  id,
  plus,
  rangeOf,
  stamp,
  validDay,
  validTime,
  weekday,
  weekNo,
} from './domain'
import { cents, moneyBand, shiftPay } from './pay'

export const clean = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s，。！？,.;；:：_－\-\[\]【】（）()·#、]/g, '')
export function shortKey(s: string) {
  // A compact stable local identifier for repeat imports, never a credential.
  let a = 2166136261,
    b = 5381
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619)
    b = (Math.imul(b, 33) ^ s.charCodeAt(i)) | 0
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}
const normalizeTitle = (s: string) =>
  clean(s).replace(/(?:日结工|日结|兼职|招聘|急招|大量招|小时工|临时工|诚聘)/g, '')
export function shiftKey(j: Job) {
  const site = clean(j.place.address || j.place.name)
  const title = normalizeTitle(j.title)
  return [j.day, j.start, j.end, site, title || j.category, j.minDays, j.long ? 1 : 0].join('|')
}
export function brokerKey(j: Job) {
  return shiftKey(j) + '|' + (clean(j.sender) || shortKey(j.group + clean(j.raw || j.id)))
}
export const offerKey = (j: Job) =>
  [
    brokerKey(j),
    j.amount,
    j.amountMax,
    j.minimumPay || undefined,
    j.unit,
    j.rest,
    j.settlement,
    j.sex,
    j.minAge,
    j.maxAge,
    j.meal,
    j.deposit,
    j.deduction,
    j.trainingDays,
    j.trainingPay,
  ].join('|')
export const originKey = (p: Prefs) =>
  [p.originType, p.origin.address, p.origin.lon?.toFixed(5), p.origin.lat?.toFixed(5)].join('|')
export const hasPoint = (p: Place) =>
  Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat!) <= 90 && Math.abs(p.lon!) <= 180
export function distance(a: Place, b: Place) {
  if (!hasPoint(a) || !hasPoint(b)) return undefined
  const rad = Math.PI / 180,
    x = ((b.lat! - a.lat!) * rad) / 2,
    y = ((b.lon! - a.lon!) * rad) / 2
  const h = Math.sin(x) ** 2 + Math.cos(a.lat! * rad) * Math.cos(b.lat! * rad) * Math.sin(y) ** 2
  return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, h))) * 1000) / 1000
}
export function currentRoute(j: Job, p: Prefs): Route {
  const origin = originKey(p)
  if (j.category === '线上兼职')
    return { origin, mode: p.mode, out: 0, back: 0, outFee: 0, backFee: 0, km: 0, source: '线上' }
  const r = j.route,
    km = distance(p.origin, j.place)
  if (r && r.origin === origin && r.mode === p.mode) return { ...r, km: km ?? r.km }
  return { origin, mode: p.mode, km: km ?? (r?.origin === origin ? r.km : undefined), source: '仅距离' }
}
function multiDay(j: Job, gross: number | undefined, fare: number | undefined, occupied: number | undefined) {
  const days = j.minDays
  const training = j.trainingDays || 0
  const regular = days - training
  if (days < 2 || gross == null || (training && j.trainingPay == null)) return
  const wages = (cents(gross) * regular + cents(j.trainingPay ?? 0) * training) / 100
  const costs = (cents(j.deduction ?? 0) * days) / 100
  const trips = fare == null ? undefined : (cents(fare) * days) / 100
  const total = occupied != null && occupied <= 1440 ? occupied * days : undefined
  const net = trips == null ? undefined : (cents(wages) - cents(costs) - cents(trips)) / 100
  return { days, regular, training, wages, costs, trips, net, total }
}
export function quote(j: Job, p: Prefs) {
  const { from, to } = rangeOf(j)
  const route = currentRoute(j, p)
  const start = from - (route.out ?? 0),
    end = to + (route.back ?? 0)
  const travelKnown = route.out != null && route.back != null
  const fare =
    route.outFee != null && route.backFee != null
      ? (cents(route.outFee) + cents(route.backFee)) / 100
      : undefined
  const shift = shiftPay(j)
  const { gross } = shift
  const takeHome = gross == null ? undefined : (cents(gross) - cents(j.deduction ?? 0)) / 100
  const net = takeHome != null && fare != null ? (cents(takeHome) - cents(fare)) / 100 : undefined
  // A lower-paid training day counts toward a required multi-day job. Compare
  // offers over their minimum commitment while retaining the regular daily pay.
  const dailyTime = travelKnown ? end - start : undefined
  const period = multiDay(j, gross, fare, dailyTime)
  const pay = j.minDays > 1 ? period?.net : net
  const occupied = j.minDays > 1 ? period?.total : dailyTime
  const rate =
    pay != null && occupied != null && occupied > 0
      ? (Math.sign(pay) * Math.round((Math.abs(cents(pay)) * 60) / occupied)) / 100
      : undefined
  return {
    ...shift,
    period,
    takeHome,
    rate,
    net,
    fare,
    route,
    travelKnown,
    from: start,
    to: end,
    workFrom: from,
    workTo: to,
    total: end - start,
  }
}
export const labelPay = (j: Job) =>
  j.amount == null ? '工资待确认' : moneyBand(j.amount, j.amountMax, j.minimumPay) + '/' + j.unit
export function jobError(j: Job) {
  if (!j.title.trim()) return '补充岗位名称'
  if (!validDay(j.day)) return '确认上班日期'
  if (!validTime(j.start) || !validTime(j.end) || j.start === j.end) return '确认上班和下班时间'
  if (j.rest < 0 || j.rest >= rangeOf(j).to - rangeOf(j).from || !Number.isInteger(j.rest))
    return '核对不计薪的休息时长'
  if (j.category !== '线上兼职' && !j.place.address.trim()) return '补充工作地点'
  if (!Number.isInteger(j.minDays) || j.minDays < 1 || j.minDays > 90) return '最少天数需在 1 至 90 之间'
  if (j.amount != null && (j.amount < 0 || j.amount > 10000000)) return '核对工资金额'
  if (
    j.amountMax != null &&
    (j.amount == null || !Number.isFinite(j.amountMax) || j.amountMax < j.amount || j.amountMax > 10000000)
  )
    return '核对工资上限'
  if (j.deposit != null && j.deposit < 0) return '核对押金金额'
  if ([j.minAge, j.maxAge].some((a) => a != null && (!Number.isInteger(a) || a <= 0 || a > 120)))
    return '核对年龄范围'
  if ((j.minAge ?? 0) > (j.maxAge ?? 120)) return '最低年龄超过最高年龄'
  if ((j.deduction ?? 0) < 0) return '核对每班扣费'
  if (
    j.trainingDays &&
    (!Number.isInteger(j.trainingDays) ||
      j.trainingDays < 0 ||
      j.trainingDays >= j.minDays ||
      j.trainingPay == null ||
      j.trainingPay < 0)
  )
    return '核对培训天数和培训日薪'
  return ''
}
export function mergeImports(s: Store, rows: Job[], pending: Job[] = []) {
  const list = s.jobs.slice(),
    seen = new Set(list.map(offerKey))
  const sources = new Set(list.map((j) => j.sourceId).filter(Boolean))
  // Keep the first confirmed destination or commute for each shift, including shifts
  // whose initial offer had no location yet.
  const known = new Map<string, Job | undefined>()
  const remember = (j: Job, key: string) => {
    if (!known.get(key)) known.set(key, j.route || hasPoint(j.place) ? j : undefined)
  }
  for (const j of list) remember(j, shiftKey(j))
  let added = 0,
    skipped = 0,
    alternatives = 0
  const old = new Map(s.pending.map((j) => [j.sourceId || j.id, j]))
  for (const j of rows) {
    if (jobError(j) || j.review.length) {
      old.set(j.sourceId || j.id, j)
      continue
    }
    old.delete(j.sourceId || j.id)
    const offer = offerKey(j)
    if (seen.has(offer) || (j.sourceId && sources.has(j.sourceId))) {
      skipped++
      continue
    }
    const key = shiftKey(j)
    const twin = known.get(key)
    if (known.has(key)) alternatives++
    else added++
    remember(j, key)
    seen.add(offer)
    if (j.sourceId) sources.add(j.sourceId)
    list.push(twin && !j.route && !hasPoint(j.place) ? { ...j, route: twin.route, place: twin.place } : j)
  }
  for (const j of pending)
    if (!sources.has(j.sourceId) && !old.has(j.sourceId || j.id)) old.set(j.sourceId || j.id, j)
  return { store: { ...s, jobs: list, pending: [...old.values()] }, added, alternatives, skipped }
}

export interface EventRow {
  id: string
  kind: 'course' | 'activity' | 'job'
  title: string
  room: string
  from: number
  to: number
  hard: boolean
  course?: Course
  key?: string
  activity?: Activity
  booking?: Booking
}
export const overlap = (a: number, b: number, x: number, y: number) =>
  Math.max(0, Math.min(b, y) - Math.max(a, x))
export function courseOccurrence(c: Course, week: number, p: Prefs): Occurrence {
  return {
    day: plus(p.firstMonday, (week - 1) * 7 + weekday(c.day) - 1),
    start: c.start,
    end: c.end,
    room: c.room,
  }
}
export function events(s: Store): EventRow[] {
  const out: EventRow[] = []
  for (const c of s.courses)
    for (const w of c.weeks) {
      const normal = courseOccurrence(c, w, s.prefs)
      const v = normal.day in c.overrides ? c.overrides[normal.day] : normal
      if (v)
        out.push({
          id: c.id + normal.day,
          kind: 'course',
          course: c,
          key: normal.day,
          title: c.title,
          room: v.room,
          ...rangeOf(v),
          hard: false,
        })
    }
  for (const a of s.activities)
    out.push({
      id: a.id,
      kind: 'activity',
      activity: a,
      title: a.title,
      room: a.room,
      ...rangeOf(a),
      hard: a.hard,
    })
  for (const b of s.bookings)
    out.push({
      id: b.id,
      kind: 'job',
      title: b.job.title,
      room: b.job.place.name,
      from: b.from,
      to: b.to,
      hard: true,
      booking: b,
    })
  return out.sort((a, b) => a.from - b.from)
}
export function forDay(all: EventRow[], day: string) {
  const start = base(day)
  return all.filter((e) => e.from < start + 1440 && e.to > start)
}
export function gaps(all: EventRow[], day: string, p: Prefs) {
  let point = stamp(day, p.dayStart)
  const end = stamp(day, p.dayEnd)
  const free: { from: number; to: number; size: number }[] = []
  for (const e of forDay(all, day)) {
    if (point >= end) break
    if (e.from > point)
      free.push({ from: point, to: Math.min(end, e.from), size: Math.min(end, e.from) - point })
    point = Math.max(point, e.to)
  }
  if (point < end) free.push({ from: point, to: end, size: end - point })
  return free
}
export const maxGap = (all: EventRow[], day: string, p: Prefs) =>
  gaps(all, day, p).sort((a, b) => b.size - a.size)[0]
export interface Clash {
  title: string
  mins: number
  type: '提前' | '超时' | '重叠'
  e?: EventRow
  out: number
  work: number
  back: number
  day: string
  block: boolean
}
export function conflicts(j: Job, p: Prefs, all: EventRow[]) {
  const warnings: Clash[] = []
  for (let i = 0; i < j.minDays; i++) {
    const day = plus(j.day, i),
      q = quote({ ...j, day }, p)
    const begin = stamp(day, p.dayStart),
      end = stamp(day, p.dayEnd)
    for (const e of all) {
      if (e.from >= q.to) break
      const n = overlap(q.from, q.to, e.from, e.to)
      if (n > 0)
        warnings.push({
          title: e.title,
          mins: n,
          type: '重叠',
          e,
          day,
          block: e.hard,
          out: overlap(q.from, q.workFrom, e.from, e.to),
          work: overlap(q.workFrom, q.workTo, e.from, e.to),
          back: overlap(q.workTo, q.to, e.from, e.to),
        })
    }
    if (q.from < begin)
      warnings.push({
        title: '早于可用时间',
        mins: begin - q.from,
        type: '提前',
        out: 0,
        work: 0,
        back: 0,
        day,
        block: false,
      })
    if (q.to > end)
      warnings.push({
        title: '晚于可用时间',
        mins: q.to - end,
        type: '超时',
        out: 0,
        work: 0,
        back: 0,
        day,
        block: false,
      })
  }
  return warnings
}
export function makeBookings(j: Job, p: Prefs): Booking[] {
  const result: Booking[] = []
  for (let d = 0; d < j.minDays; d++) {
    const job: Job = {
      ...j,
      day: plus(j.day, d),
      minDays: 1,
      trainingDays: undefined,
      trainingPay: undefined,
      ...(d < (j.trainingDays ?? 0)
        ? { unit: '天', amount: j.trainingPay, amountMax: undefined, minimumPay: undefined }
        : {}),
    }
    const q = quote(job, p)
    result.push({ id: id(), job, from: q.from, to: q.to, leaveFrom: p.origin.name || p.originType })
  }
  return result
}
export function clashTitle(c: Clash, q: ReturnType<typeof quote>) {
  if (c.type === '重叠') return `与${c.title}重叠 ${c.mins} 分钟`
  if (c.type === '提前') return `预计 ${clock(q.from)} 出发，提前 ${c.mins} 分钟`
  return `预计 ${clock(q.to)} 返回，超时 ${c.mins} 分钟`
}
export const weekDate = (p: Prefs, d: string) =>
  weekNo(d, p) > 0 && weekNo(d, p) <= 30 ? '第 ' + weekNo(d, p) + ' 周' : '学期外'

const synonyms: Record<string, string[]> = {
  拉新: [
    '推广注册',
    '拉新用户',
    '邀请新用户',
    '邀请新人',
    '邀新',
    '新用户注册',
    '扫码注册',
    '注册新用户',
    '拉人注册',
    '推广办卡',
  ],
  发传单: ['派单宣传', '派发传单', '传单派发', '派发宣传单'],
  地推: ['地面推广', '街头推广'],
  电话销售: ['电销', '电话推销'],
}
export function excludedKeyword(j: Job, keywords: string[]) {
  const s = clean([j.title, j.desc || j.raw].join(' '))
  for (const kw of keywords) {
    const k = clean(kw)
    if (!k) continue
    for (const term of [k, ...(synonyms[k] || [])]) {
      let i = s.indexOf(term)
      while (i >= 0) {
        const pre = s.slice(Math.max(0, i - 9), i)
        if (
          !/(?:无需|不需要|不用|不必|无须|没有|不含|不做|不涉及|不要求|非|不|免)(?:做|进行|负责|任何|参与|从事)?$/.test(
            pre
          )
        )
          return kw
        i = s.indexOf(term, i + term.length)
      }
    }
  }
  return ''
}
export function matches(j: Job, p: Prefs, f: Filter) {
  if (p.blocked.includes(j.category) || excludedKeyword(j, p.keywords)) return false
  if (f.match) {
    if (p.gender && (j.sex === '女' || j.sex === '男') && p.gender !== j.sex) return false
    if (p.age != null && ((j.minAge ?? 0) > p.age || (j.maxAge ?? 150) < p.age)) return false
  }
  if (f.tenure === '只做一天' && (j.long || j.minDays > 1)) return false
  if (f.tenure === '长期工' && !j.long) return false
  if (f.tenure === '可连做' && j.long) return false
  if (f.categories.length && !f.categories.includes(j.category)) return false
  if (
    f.settlement !== '不限' &&
    !(f.settlement === '日结'
      ? ['当天到账', '次日到账', '日结'].includes(j.settlement)
      : j.settlement === f.settlement)
  )
    return false
  const { rate, gross, route, dayPay } = quote(j, p)
  if (f.distance != null && (route.km == null || route.km > f.distance)) return false
  if (f.rateMin != null || f.rateMax != null) {
    const pay = {
      总薪资: dayPay,
      实际时薪: rate,
      招聘时薪: j.unit === '时' ? j.amount : undefined,
      每班工资: gross,
      月薪: j.unit === '月' ? j.amount : undefined,
      计件单价: j.unit === '件' ? j.amount : undefined,
    }[f.payBasis]
    if (pay == null || pay < (f.rateMin ?? -Infinity) || pay > (f.rateMax ?? Infinity)) return false
  }
  if (f.start && f.end) {
    const selected = rangeOf({ day: j.day, start: f.start, end: f.end })
    const { from, to } = rangeOf(j)
    if (from < selected.from || to > selected.to) return false
  }
  return true
}
export type Card = { job: Job; alternatives: Job[]; q: ReturnType<typeof quote>; clashes: Clash[] }
export type SortBy = '总薪资' | '实际时薪' | '距离最近' | '最新导入'
export function listJobs(s: Store, day: string, f: Filter, order: SortBy, all = events(s)) {
  const groups = new Map<string, Job[]>(),
    full = new Set(s.full)
  let total = 0,
    blocked = 0,
    filled = 0
  for (const j of s.jobs) {
    if (j.day !== day) continue
    total++
    if (full.has(brokerKey(j))) {
      filled++
      continue
    }
    if (!matches(j, s.prefs, f)) continue
    const k = shiftKey(j),
      group = groups.get(k) || []
    group.push(j)
    groups.set(k, group)
  }
  const value = (j: Job) => shiftPay(j).dayPay ?? -1
  const cards: Card[] = []
  for (const offers of groups.values()) {
    offers.sort((a, b) => value(b) - value(a) || (b.amount ?? 0) - (a.amount ?? 0) || b.added - a.added)
    const seen = new Set<string>(),
      available = offers.filter((o) => {
        const key = brokerKey(o)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    const [job, ...alternatives] = available,
      q = quote(job, s.prefs),
      clashes = conflicts(job, s.prefs, all)
    if (clashes.some((c) => c.block)) {
      blocked++
      continue
    }
    cards.push({ job, alternatives, q, clashes })
  }
  const priority = (j: Job) => (f.tenure === '单日优先' ? (j.long ? 2 : j.minDays > 1 ? 1 : 0) : 0)
  const key = (c: Card) =>
    order === '实际时薪'
      ? c.q.rate
      : order === '距离最近'
        ? c.q.route.km == null
          ? undefined
          : -c.q.route.km
        : order === '总薪资'
          ? c.q.dayPay
          : c.job.added
  cards.sort(
    (a, b) =>
      Number(key(a) == null) - Number(key(b) == null) ||
      priority(a.job) - priority(b.job) ||
      (key(b) ?? 0) - (key(a) ?? 0) ||
      a.job.start.localeCompare(b.job.start)
  )
  return { cards, total, blocked, filled }
}
export const belongsToDay = (e: EventRow, d: string) => dateFrom(e.from) === d
export function replaceShift(s: Store, job: Job, updated: Job): Store {
  const prevKey = shiftKey(job)
  // All alternative quotes share one workplace and trip. Keep their own pay and requirements.
  const jobs = s.jobs.map((j) =>
    j.id === job.id
      ? updated
      : shiftKey(j) === prevKey &&
          updated.day === j.day &&
          j.start === updated.start &&
          j.end === updated.end &&
          job.title === updated.title
        ? { ...j, place: updated.place, route: updated.route }
        : j
  )
  const full = s.full.map((key) => {
    const i = s.jobs.findIndex((j) => brokerKey(j) === key)
    return i >= 0 ? brokerKey(jobs[i]) : key
  })
  return { ...s, jobs, full }
}
