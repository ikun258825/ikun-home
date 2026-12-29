import {
  Course,
  Prefs,
  chNumber,
  dayDiff,
  id,
  minutes,
  pad,
  plus,
  validDay,
  validTime,
  weekDayNumber,
  weekday,
} from '../domain'
import { checkArchive, decode, htmlDoc, textOf } from './archive'

export function parseWeeks(raw: string, defaultEnd = 18): number[] {
  let t = chNumber(raw)
    .replace(/(第|周次|[（）(){}【】\s])/g, '')
    .replace(/[、，;；]/g, ',')
    .replace(/到/g, '-')
  if (!t) return []
  if (/^[单双每]周?$/.test(t)) t = '1-' + defaultEnd + t
  const result = new Set<number>()
  // Support both "1-8周(单),10-16周(双)" and "1,3,5-9周".
  for (const piece of t.split(',')) {
    const m = piece.match(/^(\d{1,2})(?:-(\d{1,2}))?(?:周)?([单双每])?周?$/)
    if (!m) continue
    for (let i = +m[1]; i <= +(m[2] || m[1]) && i <= 32; i++)
      if (i > 0 && !(m[3] === '单' && i % 2 === 0) && !(m[3] === '双' && i % 2 === 1)) result.add(i)
  }
  return [...result].sort((a, b) => a - b)
}
export function describeWeeks(weeks: number[]) {
  const w = [...weeks].sort((a, b) => a - b),
    a = w[0],
    b = w[w.length - 1]
  if (!w.length) return '未选周次'
  if (w.length === 1) return a + ' 周'
  if (w.length === b - a + 1) return a + '–' + b + ' 周'
  if (w.every((x, i) => x === a + 2 * i)) return a + '–' + b + ' ' + (a % 2 ? '单' : '双') + '周'
  return w.join('、') + ' 周'
}
export const blankCourse = (prefs: Prefs, day = 1): Course => ({
  day: plus(prefs.firstMonday, day - 1),
  id: id(),
  title: '',
  room: '',
  start: '08:00',
  end: '09:40',
  weeks: parseWeeks('1-16'),
  overrides: {},
})
const norm = (s: string) => chNumber(s).replace(/\r/g, '').trim()
function timeFrom(s: string) {
  const m = norm(s).match(/(\d{1,2}):(\d\d)/)
  return m ? pad(+m[1]) + ':' + m[2] : ''
}
function periodPair(raw: string, slots: Prefs['slots']) {
  const t = norm(raw)
    .replace(/\s/g, '')
    .replace(/[,\u3001]/g, '-')
  const hours = t.match(/(\d{1,2}:\d\d)-+(\d{1,2}:\d\d)/)
  if (hours) return [timeFrom(hours[1]), timeFrom(hours[2])]
  const all = [...t.matchAll(/\d{1,2}/g)].map((x) => Number(x[0]))
  if (!all.length) return []
  return [slots[all[0] - 1]?.[0], slots[all[all.length - 1] - 1]?.[1]]
}
function columnDay(label: string) {
  return weekDayNumber(
    norm(label)
      .replace(/星期|周|礼拜|[\s()]/g, '')
      .slice(0, 1)
  )
}
interface Report {
  courses: Course[]
  notices: string[]
}
function valid(c: Course) {
  return !!(
    c.weeks.length &&
    c.title &&
    validDay(c.day) &&
    validTime(c.start) &&
    validTime(c.end) &&
    minutes(c.start) < minutes(c.end)
  )
}
function add(report: Report, course: Course) {
  if (!valid(course)) {
    report.notices.push('需核对节次或周次 · ' + course.title.slice(0, 24))
    return
  }
  const found = report.courses.find(
    (c) =>
      c.title === course.title &&
      c.day === course.day &&
      c.room === course.room &&
      c.start === course.start &&
      c.end === course.end
  )
  if (found) found.weeks = [...new Set([...found.weeks, ...course.weeks])].sort((a, b) => a - b)
  else report.courses.push(course)
}
function objects(list: Record<string, unknown>[], p: Prefs, report: Report) {
  for (const row of list) {
    const get = (...keys: string[]) =>
      String(keys.map((k) => row[k]).find((v) => v != null && v !== '') ?? '').trim()
    const title = get('kcmc', '课程名称', '课程名', '科目', '课程', '课程标题', 'title', 'name')
    const d = columnDay(get('xqj', 'xqjmc', '周几', '星期', '星期几', '周', 'weekday', 'day'))
    if (!title || !d) {
      if (title) report.notices.push('未读到星期 · ' + title)
      continue
    }
    const weeks = parseWeeks(get('zcd', '周次', '上课周次', '周数', 'weeks', '教学周'))
    const times = periodPair(get('jcs', 'jc', '节次', '上课节次', '时间', '课节', 'period'), p.slots)
    const start = timeFrom(get('开始时间', '开始', 'start')) || times[0] || ''
    const end = timeFrom(get('结束时间', '结束', 'end')) || times[1] || ''
    add(report, {
      ...blankCourse(p, d),
      title,
      start,
      end,
      weeks,
      room: get('cdmc', '上课教室', '上课地点', '教室', '地点', 'room'),
    })
  }
}
function readJson(value: unknown, p: Prefs, report: Report, level = 0) {
  if (!value || typeof value !== 'object' || level > 8) return
  if (Array.isArray(value)) {
    const list = value.filter((x) => x && typeof x === 'object')
    if (list.some((x) => 'kcmc' in x || 'title' in x || '课程名称' in x || 'name' in x)) {
      objects(list, p, report)
      return
    }
  }
  for (const child of Object.values(value))
    if (typeof child === 'object') readJson(child, p, report, level + 1)
}
function courseCell(cell: string, d: number, period: string, p: Prefs, report: Report) {
  for (const raw of norm(cell).split(/(?:-{4,}|={4,}|◇|\n\s*\n)/)) {
    const t = raw.trim().replace(/\s*\|\s*/g, '\n')
    if (!t || /^\d+$/.test(t) || t === '无') continue
    const w =
      t.match(
        /(?:第)?(?:\d{1,2}\s*[-,、]\s*)*\d{1,2}\s*周(?:\s*[(]?[单双]周?[)]?)?(?:[,、]\d{1,2}(?:-\d{1,2})?周(?:[(]?[单双]周?[)]?)?)*/
      )?.[0] || ''
    const section = t.match(/(?:第|\[|\()?\s*(\d{1,2}(?:(?:[-,、])\d{1,2})*)\s*节/)?.[1]
    const literal = t.match(/\d{1,2}:\d\d\s*-\s*\d{1,2}:\d\d/)?.[0]
    const when = periodPair(literal || section || period, p.slots)
    const title = t
      .split(/\n|[/]|教师[:]|周次[:]|教室[:]|(?:第)?\d+[-,]\d+(?:周|节)|[●◆★○]/)[0]
      .replace(/\s*[(\[]$/, '')
      .trim()
    if (!title || /^(星期|节次|上课时间|上午|下午|晚上|备注|周次|课程表|作息)/.test(title)) continue
    let room = t.match(/(?:上课地点|上课教室|教室|场地|地点)[:\s]+([^\n/]+)/)?.[1]?.trim() || ''
    if (!room) {
      const parts = t.split(/\n|[/]/).map((v) => v.trim())
      room =
        parts
          .slice(1)
          .find(
            (v) =>
              !/周|节次|学分|班级|教师|学时|节\)|节\]|课程/.test(v) &&
              /楼|教室|馆|操场|校区|[a-zA-Z]\d{2,}|[一-龥]\d{2,}/.test(v)
          ) || ''
    }
    const weeks = parseWeeks(w)
    add(report, { ...blankCourse(p, d), title, room, start: when[0] || '', end: when[1] || '', weeks })
  }
}
// A course often occupies several grid rows. The times inside the cell, if any,
// take precedence over the span inferred from the first and last row labels.
function gridPeriod(meta: string, fallback: number) {
  const label = norm(meta)
  return (
    label.match(/(?:第\s*)?(\d{1,2}(?:[-,、]\d{1,2})*)\s*节/)?.[1] ||
    label.match(/\d{1,2}:\d\d\s*-\s*\d{1,2}:\d\d/)?.[0] ||
    label.match(/(?:^|\s)(\d{1,2}(?:-\d{1,2})?)(?:$|\s)/)?.[1] ||
    String(fallback)
  )
}
export function readTable(rows: string[][], p: Prefs, report: Report, spans = new Map<string, number>()) {
  const oi = rows.findIndex(
    (r) =>
      r.some((c) => /^(课程名称|课程名|课程|kcmc|title)$/.test(c.trim())) &&
      r.some((c) => /^(星期|星期几|xqj|周几|weekday|周)$/.test(c.trim()))
  )
  if (oi >= 0) {
    objects(
      rows.slice(oi + 1).map((row) => Object.fromEntries(rows[oi].map((h, i) => [h.trim(), row[i] || '']))),
      p,
      report
    )
    return
  }
  const h = rows.findIndex(
    (row) => row.filter((c) => /^(星期|周|礼拜)[一二三四五六日天1-7]/.test(c.trim())).length >= 2
  )
  if (h < 0) return
  const days = rows[h].map((s) => (/^(周|星期|礼拜)/.test(s.trim()) ? columnDay(s) : 0))
  const first = days.findIndex((d) => d > 0)
  const labels = rows.map((row) => row.slice(0, first).join(' ').trim())
  for (let n = h + 1; n < rows.length; n++) {
    const row = rows[n]
    const meta = labels[n]
    if (/备注|说明|未安排|其他课程|时间冲突|无节次/.test(meta)) break
    const named = gridPeriod(meta, n - h)
    days.forEach((d, i) => {
      if (!d || !row[i]?.trim()) return
      let period = named
      const span = spans.get(n + ',' + i) ?? 1
      if (span > 1) {
        const last = n + span - 1
        const start = periodPair(named, p.slots)[0]
        const base = /^\d+$/.test(named) ? +named : n - h
        const end = periodPair(gridPeriod(labels[last] || '', base + span - 1), p.slots)[1]
        period = start && end && span <= p.slots.length ? start + '-' + end : ''
      }
      courseCell(row[i], d, period, p, report)
    })
  }
}
function fromHtml(raw: string, p: Prefs, report: Report) {
  const doc = htmlDoc(raw)
  for (const table of Array.from(doc.querySelectorAll('table'))) {
    const rows: string[][] = []
    const spans = new Map<string, number>()
    const filled: number[] = []
    for (const [n, tr] of Array.from(table.rows).entries()) {
      if (n > 120) break
      const row: string[] = []
      let x = 0
      for (const cell of Array.from(tr.cells)) {
        while (filled[x] > n) row[x++] = ''
        const blocks = Array.from(cell.querySelectorAll('.kbcontent,.kbContent,.kb-content,[data-course]'))
        const content = (el: Element) => {
          const copy = el.cloneNode(true) as Element
          for (const item of Array.from(copy.querySelectorAll('[title]'))) {
            const k = item.getAttribute('title') || ''
            if (/教室|上课地点/.test(k)) item.prepend('\n教室:')
          }
          return textOf(copy)
        }
        const colspan = Math.min(cell.colSpan, 12)
        if (cell.rowSpan > 1) spans.set(n + ',' + x, cell.rowSpan)
        row[x] = blocks.length ? blocks.map(content).join('\n-----\n') : content(cell)
        for (let z = 0; z < colspan; z++) filled[x + z] = n + cell.rowSpan
        x += colspan
      }
      rows.push(Array.from({ length: x }, (_, i) => row[i] || ''))
    }
    readTable(rows, p, report, spans)
  }
}
function calendarTime(v: string) {
  const m = v.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z)?$/)
  if (!m) return
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + (m[7] ? 8 : 0), +m[5]))
  return { date: dt.toISOString().slice(0, 10), time: dt.toISOString().slice(11, 16) }
}
function calendar(raw: string, p: Prefs, r: Report) {
  for (const section of raw
    .replace(/\r?\n[ \t]/g, '')
    .replace(/\r/g, '')
    .split('BEGIN:VEVENT')
    .slice(1)) {
    const get = (key: string) =>
      section.match(new RegExp('^' + key + '(?:;[^:\\n]+)?:(.*)$', 'm'))?.[1]?.trim() || ''
    const start = calendarTime(get('DTSTART')),
      end = calendarTime(get('DTEND'))
    if (!start || !end) continue
    const rule = get('RRULE'),
      origin = parseInt(rule.match(/INTERVAL=(\d+)/)?.[1] || '1')
    const limit = parseInt(rule.match(/COUNT=(\d+)/)?.[1] || '32')
    const until = rule.match(/UNTIL=(\d{8})/)?.[1] || '99999999'
    const exceptions = get('EXDATE')
      .split(',')
      .map((d) => d.slice(0, 8))
    const c = blankCourse(p, weekday(start.date))
    c.title = get('SUMMARY').replace(/\\,/g, ',')
    c.room = get('LOCATION')
    c.start = start.time
    c.end = end.time
    c.weeks = []
    for (let i = 0; i < Math.min(limit, 32); i++) {
      if (i && !rule.includes('FREQ=WEEKLY')) break
      const day = plus(start.date, i * origin * 7),
        str = day.replace(/-/g, '')
      if (str > until) break
      const w = Math.floor(dayDiff(day, p.firstMonday) / 7) + 1
      if (w > 0 && w <= 32 && !exceptions.includes(str)) c.weeks.push(w)
    }
    add(r, c)
  }
}
export async function importCourses(data: Uint8Array, name: string, p: Prefs): Promise<Report> {
  if (!validDay(p.firstMonday) || weekday(p.firstMonday) !== 1) throw new Error('请选择第一周的周一')
  if (data.byteLength > 8 * 1024 * 1024) throw new Error('课表文件请控制在 8 MB 以内')
  const report: Report = { courses: [], notices: [] }
  const head = decode(data.subarray(0, 1500)).trim()
  if (/^<|<table\b/i.test(head) && !/^<\?xml.*Workbook/i.test(head)) fromHtml(decode(data), p, report)
  else if (/BEGIN:VCALENDAR/i.test(head)) calendar(decode(data), p, report)
  else if (/\.json$/i.test(name) || /^[\[{]/.test(head)) readJson(JSON.parse(decode(data)), p, report)
  else {
    if (data[0] === 0x50 && data[1] === 0x4b) checkArchive(data, /.*/, 24 * 1024 * 1024)
    const sheet = await import('@e965/xlsx')
    const workbook = sheet.read(/\.(csv|tsv)$/i.test(name) ? decode(data) : data, {
      type: /\.(csv|tsv)$/i.test(name) ? 'string' : 'array',
      sheetRows: 600,
      dense: true,
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
    })
    for (const n of workbook.SheetNames.slice(0, 6)) {
      const ws = workbook.Sheets[n]
      if (!ws?.['!ref']) continue
      const range = sheet.utils.decode_range(ws['!ref'])
      range.e.c = Math.min(range.e.c, 36)
      const rows = sheet.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, range, defval: '' })
      const spans = new Map<string, number>()
      for (const { s, e } of ws['!merges'] ?? []) {
        if (e.r > s.r) spans.set(s.r - range.s.r + ',' + (s.c - range.s.c), e.r - s.r + 1)
      }
      readTable(rows, p, report, spans)
    }
  }
  if (report.courses.length > 350) throw new Error('课表内容过多，请选择本学期的个人课表')
  if (!report.courses.length)
    throw new Error('没识别到课程。请打开正方的个人课表页，检查周次、星期、节次，或手动加课')
  return report
}
