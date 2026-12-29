export const categories = [
  '餐饮服务',
  '仓库分拣',
  '展会活动',
  '商场导购',
  '家教助教',
  '线上兼职',
  '配送跑腿',
  '门店协助',
  '其他',
] as const
export const settlements = ['当天到账', '次日到账', '日结', '周结', '月结', '完工结', '未注明'] as const
export const modes = ['公交地铁＋步行', '步行', '骑行'] as const
export const tenures = ['单日优先', '只做一天', '可连做', '长期工'] as const
export type Mode = (typeof modes)[number]
export type Category = (typeof categories)[number]
export type Tenure = (typeof tenures)[number]
export const genderRules = ['不限', '男', '女', '男生优先', '女生优先', '未注明'] as const
export type Gender = (typeof genderRules)[number]
export type Settlement = (typeof settlements)[number]
export type RateUnit = '时' | '天' | '次' | '件' | '月'
export interface Place {
  name: string
  address: string
  lat?: number
  lon?: number
  cityCode?: string
  accuracy?: number
}
export interface Route {
  km?: number
  out?: number
  back?: number
  outFee?: number
  backFee?: number
  outLine?: string
  backLine?: string
  mode: Mode
  origin: string
  source: '手动填写' | '高德地图' | '示例' | '仅距离' | '线上'
}
export interface Chat {
  raw: string
  sender: string
  group: string
  sent: string
}
export interface Job extends Chat {
  id: string
  title: string
  day: string
  start: string
  end: string
  place: Place
  category: Category
  minDays: number
  long: boolean
  sex: Gender
  minAge?: number
  maxAge?: number
  deposit?: number
  meal: '包餐' | '不包餐' | '未注明'
  amount?: number
  amountMax?: number
  minimumPay?: boolean
  payChecked?: boolean
  unit: RateUnit
  settlement: Settlement
  rest: number
  deduction?: number
  trainingDays?: number
  trainingPay?: number
  overtimeEnd?: string
  regularEnd?: string
  overtimeRest?: number
  notes?: string[]
  desc: string
  route?: Route
  review: string[]
  sourceId: string
  added: number
}
export interface Occurrence {
  day: string
  start: string
  end: string
  room: string
}
export interface Course extends Occurrence {
  id: string
  title: string
  weeks: number[]
  overrides: Record<string, Occurrence | null>
  // week numbers are relative to the stored Monday for this semester
}
export interface Activity extends Occurrence {
  id: string
  title: string
  hard: boolean
}
export interface Booking {
  id: string
  job: Job
  from: number
  to: number
  leaveFrom: string
}
export interface Filter {
  distance?: number
  payBasis: '总薪资' | '实际时薪' | '招聘时薪' | '每班工资' | '月薪' | '计件单价'
  rateMin?: number
  rateMax?: number
  start: string
  end: string
  settlement: '不限' | '日结' | '周结' | '月结' | '完工结'
  tenure: Tenure
  categories: Category[]
  match: boolean
}
export interface Prefs {
  age?: number
  gender?: '男' | '女'
  origin: Place
  school: Place
  originType: '学校' | '当前位置' | '自定义'
  city: string
  mode: Mode
  dayStart: string
  dayEnd: string
  blocked: Category[]
  keywords: string[]
  tenure: Tenure
  firstMonday: string
  term: string
  portal: string
  campus: string
  slots: [string, string][]
  aiEndpoint: string
  aiModel: string
  mapOn: boolean
}
export interface Store {
  version: 1
  jobs: Job[]
  pending: Job[]
  full: string[]
  courses: Course[]
  activities: Activity[]
  bookings: Booking[]
  prefs: Prefs
}
export const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const today = () => iso(new Date())
export const atDay = (day: string) => new Date(day + 'T12:00:00')
export const validDay = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && iso(atDay(day)) === day
export function plus(day: string, n: number) {
  const d = atDay(day)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const weekday = (day: string) => atDay(day).getDay() || 7
export const monday = (day: string) => plus(day, 1 - weekday(day))
export function dayDiff(day: string, other: string) {
  return Math.round((atDay(day).getTime() - atDay(other).getTime()) / 86400000)
}
export const weekNo = (day: string, p: Prefs) => Math.floor(dayDiff(day, p.firstMonday) / 7) + 1
export const monthDay = (day: string) => Number(day.slice(5, 7)) + '月' + Number(day.slice(8)) + '日'
export const shortDate = (day: string, now = today()) =>
  (day.slice(0, 4) === now.slice(0, 4) ? '' : day.slice(0, 4) + '年') + monthDay(day)
export function orderedDays(values: string[], now = today()) {
  const all = [...new Set(values)].sort()
  return [...all.filter((d) => d >= now), ...all.filter((d) => d < now).reverse()]
}
export const weekText = (day: string) => '周' + '一二三四五六日'[weekday(day) - 1]
export const dateLabel = (day: string) => (day ? shortDate(day) + ' ' + weekText(day) : '日期待确认')
export const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
export const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export function clock(minute: number) {
  const n = ((Math.round(minute) % 1440) + 1440) % 1440
  return pad(Math.floor(n / 60)) + ':' + pad(n % 60)
}
export const base = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / 60000)
export const dateFrom = (t: number) => new Date(t * 60000).toISOString().slice(0, 10)
export const stamp = (day: string, time: string) => base(day) + minutes(time)
export function rangeOf(v: Pick<Occurrence, 'day' | 'start' | 'end'>) {
  const from = stamp(v.day, v.start),
    to = stamp(v.day, v.end)
  return { from, to: to > from ? to : to + 1440 }
}
export const relative = (min: number, day: string) =>
  (min < base(day) ? '前日 ' : min >= base(day) + 1440 ? '次日 ' : '') + clock(min)
export const duration = (n: number) =>
  n >= 60 ? Math.floor(n / 60) + ' 小时' + (n % 60 ? ' ' + (n % 60) + ' 分钟' : '') : n + ' 分钟'
export const shortDuration = (n: number) =>
  n >= 60 ? Math.floor(n / 60) + (n % 60 ? ':' + pad(n % 60) : 'h') : n + '分'
export const money = (v?: number) =>
  v == null || !Number.isFinite(v) ? '待补充' : '¥' + String(Number(v.toFixed(2)))
export const id = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), (x) => x.toString(36)).join('')
export const chNumber = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\ufe0f\u20e3]/g, '')
    .replace(/[—–－〜至~]/g, '-')
export const num = (s: string | undefined) =>
  s != null && s.trim() !== '' && isFinite(+s) ? Number(s) : undefined
export const blankPlace = (address = ''): Place => ({ name: address, address })
export function blankJob(day = ''): Job {
  return {
    id: id(),
    title: '',
    day,
    start: '',
    end: '',
    place: blankPlace(),
    category: '其他',
    minDays: 1,
    long: false,
    sex: '未注明',
    meal: '未注明',
    unit: '时',
    settlement: '未注明',
    rest: 0,
    desc: '',
    review: [],
    sender: '',
    sent: '',
    group: '',
    raw: '',
    sourceId: '',
    added: Date.now(),
  }
}
export const defaultFilter = (p: Prefs): Filter => ({
  payBasis: '总薪资',
  start: '',
  end: '',
  tenure: p.tenure,
  settlement: '不限',
  categories: [],
  match: true,
})
export const standardSlots: [string, string][] = [
  ['08:00', '08:45'],
  ['08:55', '09:40'],
  ['10:00', '10:45'],
  ['10:55', '11:40'],
  ['14:00', '14:45'],
  ['14:55', '15:40'],
  ['15:50', '16:35'],
  ['16:45', '17:30'],
  ['18:30', '19:15'],
  ['19:25', '20:10'],
  ['20:20', '21:05'],
  ['21:15', '22:00'],
]
// Zhejiang University of Technology published calendar, 2026-2027.
// https://www.zjut.edu.cn/2026/0618/c4520a334978/page.htm
export const ZJUT_SSO =
  'https://oauth.zjut.edu.cn/cas/login?service=http%3A%2F%2Fwww.gdjw.zjut.edu.cn%2Fsso%2Fzfiotlogin'
export const terms = [
  { term: '2026 年秋季', firstMonday: '2026-09-21' },
  { term: '2027 年春季', firstMonday: '2027-02-22' },
]
export function semester(day: string) {
  if (day >= '2026-08-01' && day < '2027-02-01') return terms[0]
  if (day >= '2027-02-01' && day < '2027-08-01') return terms[1]
  const m = Number(day.slice(5, 7)),
    y = Number(day.slice(0, 4)) - (m === 1 ? 1 : 0)
  const fall = m >= 8 || m === 1
  return {
    term: y + ' 年' + (fall ? '秋季' : '春季'),
    firstMonday: monday(y + (fall ? '-09-07' : '-03-07')),
  }
}
export function blankStore(day = today()): Store {
  return {
    version: 1,
    jobs: [],
    pending: [],
    full: [],
    activities: [],
    bookings: [],
    courses: [],
    prefs: {
      origin: blankPlace(),
      school: blankPlace(),
      originType: '学校',
      city: '杭州',
      mode: modes[0],
      dayStart: '07:00',
      dayEnd: '22:00',
      keywords: [],
      blocked: [],
      tenure: '单日优先',
      ...semester(day),
      portal: ZJUT_SSO,
      campus: '浙江工业大学',
      slots: standardSlots,
      aiEndpoint: 'https://api.deepseek.com/chat/completions',
      aiModel: 'deepseek-chat',
      mapOn: false,
    },
  }
}

export const weekDayNumber = (s: string) =>
  !s ? 0 : /^[1-7]$/.test(s) ? Number(s) : s === '天' ? 7 : '一二三四五六日'.indexOf(s) + 1
