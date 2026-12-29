import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { zipSync, strToU8 } from 'fflate'
import { utils, write } from '@e965/xlsx'
import { blankStore, clock, defaultFilter, weekNo, plus, shortDate, orderedDays } from '../src/domain'
import { parseZip, parseChats, parseDate } from '../src/import/chat'
import { parseWeeks, importCourses, blankCourse } from '../src/import/timetable'
import {
  brokerKey,
  conflicts,
  events,
  gaps,
  listJobs,
  makeBookings,
  mergeImports,
  originKey,
  quote,
  excludedKeyword,
  distance,
} from '../src/engine'

Object.assign(globalThis, { DOMParser: new JSDOM().window.DOMParser })
const day = '2026-12-20'
const warehouse =
  '招12月20号\n萧山区湘湖山姆云仓招日结工2人\n【岗位要求】女生20---45岁内\n【工作内容】打包、拣货、补货上架\n【工作时间】长白班8:00---21：\n30（不包吃 吃饭休息扣1小时）\n【薪资待遇】20/时（次日到账）\n地址：湘湖仓，萧山区湘湖电商园'
const academy =
  '25号需要2个女生\n年龄20-30岁，形象好一点\n时间：9.30-19\n工资：130包餐\n地址：杭州中国美术学院\n不要本校学生\n报名发照片 姓名 电话 鸭20'
const msg = (raw: string, sender = '小林') => ({ raw, sender, group: '杭州兼职', sent: '2026-12-19 18:30' })
const parse = (raw: string, sender?: string) => parseChats([msg(raw, sender)]).jobs[0]
const job = () => parse(warehouse)
const zip = (entries: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, strToU8(v)])))
test('仓库消息保留昵称、群名、原文，跨行时间和不计薪休息', () => {
  const j = job()
  assert.deepEqual(
    [
      j.title,
      j.start,
      j.end,
      j.sex,
      j.minAge,
      j.maxAge,
      j.meal,
      j.day,
      j.amount,
      j.unit,
      j.rest,
      j.settlement,
      j.review,
    ],
    ['湘湖山姆云仓', '08:00', '21:30', '女', 20, 45, '不包餐', day, 20, '时', 60, '次日到账', []]
  )
  assert.equal(j.raw, warehouse)
})
test('美院地点、日期、押金、学生限制', () => {
  const j = parse(academy)
  assert.deepEqual(
    [j.day, j.start, j.end, j.amount, j.deposit, j.meal],
    ['2026-12-25', '09:30', '19:00', 130, 20, '包餐']
  )
  assert.deepEqual(j.review, ['未注明具体校区', '学生身份要求'])
})
test('ZIP 支持 TXT / HTML / JSON / XML，跳过闲聊', () => {
  const samples: Record<string, string> = {
    '聊天记录.txt':
      '杭州兼职 微信群上的聊天记录如下，请查收。\n小林 2026-12-19 18:30\n' +
      warehouse +
      '\n小张 2026-12-19 18:31\n好的',
    'chat.html':
      '<html><div class="message"><span class="sender">小林</span><span class="time">2026-12-19 18:30</span><div class="content">' +
      warehouse.replace(/\n/g, '<br>') +
      '</div></div></html>',
    'records.json': JSON.stringify({
      groupName: '杭州兼职',
      messages: [{ sender: '小林', time: '2026-12-19 18:30', content: warehouse }],
    }),
    'log.xml':
      '<recordinfo><datalist><dataitem><sourcename>小林</sourcename><sourcetime>2026-12-19 18:30</sourcetime><datadesc><![CDATA[' +
      warehouse +
      ']]></datadesc></dataitem></datalist></recordinfo>',
  }
  for (const [name, text] of Object.entries(samples)) {
    const r = parseZip(zip({ [name]: text }))
    assert.equal(r.jobs.length, 1, name)
    assert.equal(r.jobs[0].sender, '小林', name)
    assert.equal(r.jobs[0].day, day, name)
  }
})
test('拒绝损坏、无文本和膨胀过大的压缩包', () => {
  assert.throws(() => parseZip(new Uint8Array(20)), /ZIP/)
  assert.throws(() => parseZip(zip({ 'only.jpg': '...' })), /文字/)
  assert.throws(() => parseZip(zip({ 'chat.txt': 'a'.repeat(13 * 1024 * 1024) })), /分批/)
})
test('不以文件名或机器时间推断消息日期', () => {
  assert.equal(parseDate('25号', ''), '')
  assert.equal(parseDate('明天', '12:20'), '')
  assert.equal(parseDate('明天', '2026-12-31 19:00'), '2027-01-01')
  assert.equal(parseDate('1月3日', '2026-12-31 19:00'), '2027-01-03')
  assert.equal(parseDate('下周一', '2026-12-20'), '2026-12-21')
  assert.equal(parseZip(zip({ '聊天记录_20261219_123045.txt': academy })).jobs[0].day, '')
})
test('跨年显示年份，优先最近的未来日期，只有旧记录时先看最近一天', () => {
  const next = '2027-01-12'
  const old = ['2026-12-01', '2026-12-17']
  assert.equal(shortDate(next, day), '2027年1月12日')
  assert.equal(shortDate(old[1], day), '12月17日')
  assert.deepEqual(orderedDays([next, ...old, next, day], day), [day, next, old[1], old[0]])
  assert.deepEqual(orderedDays(old, day), [old[1], old[0]])
})
test('单条拆多岗，保留来源，岗位描述分开', () => {
  const { jobs } = parseChats([msg(warehouse + '\n-------\n' + academy)])
  assert.equal(jobs.length, 2)
  assert.ok(!jobs[0].desc.includes('鸭20'))
  assert.ok(jobs[0].raw.includes('鸭20'))
})
test('屏蔽词识别同义与否定', () => {
  for (const s of ['无需拉新', '不需要拉新', '不用拉新', '不涉及拉新'])
    assert.equal(excludedKeyword({ ...job(), desc: s }, ['拉新']), '')
  assert.equal(excludedKeyword({ ...job(), desc: '邀请新用户注册' }, ['拉新']), '拉新')
})
test('实际时薪、满员切换、不重复入库和旧消息不复活', () => {
  const s = blankStore(day),
    a = job(),
    b = parse(warehouse.replace('20/时', '19/时'), '小周')
  a.route = {
    out: 50,
    back: 50,
    outFee: 4,
    backFee: 4,
    mode: s.prefs.mode,
    origin: originKey(s.prefs),
    source: '手动填写',
  }
  a.deposit = 20
  const r = mergeImports(s, [a, b, a])
  assert.deepEqual([r.added, r.alternatives, r.skipped], [1, 1, 1])
  const list = () => listJobs(r.store, day, defaultFilter(s.prefs), '实际时薪').cards
  const card = list()[0]
  assert.equal(card.job.sender, '小林')
  assert.deepEqual(
    [card.q.rate, card.q.gross, card.q.paid, card.q.total, card.clashes[0].mins],
    [15.96, 250, 750, 910, 20]
  )
  r.store.full.push(brokerKey(a))
  r.store.jobs = mergeImports(r.store, [job()]).store.jobs
  assert.equal(list()[0].job.sender, '小周')
  assert.equal(list()[0].q.rate, 15.13)
  r.store.full.push(brokerKey(b))
  assert.equal(list().length, 0)
})
test('未知车费不按零计算，换出发点清除旧路线', () => {
  const s = blankStore(day),
    j = job()
  j.route = { out: 20, back: 10, origin: originKey(s.prefs), mode: s.prefs.mode, source: '手动填写' }
  assert.equal(quote(j, s.prefs).rate, undefined)
  j.route.outFee = 0
  j.route.backFee = 0
  assert.ok(quote(j, s.prefs).rate)
  s.prefs.origin.address = '新的位置'
  assert.equal(quote(j, s.prefs).rate, undefined)
  assert.ok((distance({ ...j.place, lat: 30, lon: 120 }, { ...j.place, lat: 31, lon: 120 }) || 0) > 110)
})
test('年龄、性别、薪资、日结、时段和屏蔽按各自条件执行', () => {
  const s = blankStore(day)
  s.jobs = [job()]
  const f = defaultFilter(s.prefs)
  const count = () => listJobs(s, day, f, '实际时薪').cards.length
  assert.equal(count(), 1)
  s.prefs.age = 19
  assert.equal(count(), 0)
  s.prefs.age = 20
  s.prefs.gender = '男'
  assert.equal(count(), 0)
  f.match = false
  f.settlement = '日结'
  assert.equal(count(), 1)
  f.rateMin = 1
  assert.equal(count(), 1)
  f.payBasis = '实际时薪'
  assert.equal(count(), 0)
  delete f.rateMin
  f.start = '09:00'
  f.end = '22:00'
  assert.equal(count(), 0)
  f.start = '07:00'
  assert.equal(count(), 1)
  s.prefs.blocked = ['仓库分拣']
  assert.equal(count(), 0)
})
test('招聘名额已满、满周岁、性别优先和男女分别招聘可以区分', () => {
  const read = (rule: string) => parse('明天招聘店员 09:00-17:00\n' + rule + '\n工资150元/天\n地址：示例商店')
  const adult = read('女生满 18 周岁，年龄不超过35岁')
  assert.deepEqual([adult.sex, adult.minAge, adult.maxAge], ['女', 18, 35])
  assert.equal(read('年龄要求 20-30，男生已满').sex, '女')
  assert.equal(read('女生名额已满，男生还缺1名').sex, '男')
  assert.equal(read('男生2人，女生3人').sex, '不限')
  assert.equal(read('不招男生').sex, '女')
  const s = blankStore(day)
  s.jobs = [read('男女不限，女生优先，年龄要求 20-30')]
  assert.equal(s.jobs[0].sex, '女生优先')
  s.prefs.gender = '男'
  s.prefs.age = 21
  assert.equal(listJobs(s, day, defaultFilter(s.prefs), '实际时薪').cards.length, 1)
  s.prefs.age = 19
  assert.equal(listJobs(s, day, defaultFilter(s.prefs), '实际时薪').cards.length, 0)
})
test('门店协助按门店分类，只有工作小时数时不编排起止时间', () => {
  const j = parse('明天招聘花店协助 工作时间10小时\n工资160元/天\n地址：示例街区')
  assert.equal(j.category, '门店协助')
  assert.deepEqual([j.start, j.end], ['', ''])
  assert.ok(j.notes?.some((n) => n.includes('10 小时')))
  assert.ok(j.review.includes('时间待确认'))
})
test('没有通勤信息时可独立按招聘时薪、每班工资、计件价和月薪筛选', () => {
  const s = blankStore(day)
  const j = job()
  j.deduction = 3.5
  s.jobs = [j]
  const f = defaultFilter(s.prefs)
  const count = () => listJobs(s, day, f, '实际时薪').cards.length
  f.rateMin = f.rateMax = 20
  assert.equal(count(), 0)
  f.payBasis = '招聘时薪'
  assert.equal(count(), 1)
  f.payBasis = '每班工资'
  assert.equal(count(), 0)
  f.rateMin = f.rateMax = 250
  assert.equal(count(), 1)
  j.unit = '月'
  j.amount = 4500
  assert.equal(count(), 0)
  f.payBasis = '月薪'
  f.rateMin = 4000
  f.rateMax = 5000
  assert.equal(count(), 1)
  f.payBasis = '计件单价'
  assert.equal(count(), 0)
  j.unit = '件'
  j.amount = 0.6
  f.rateMin = 0.5
  f.rateMax = 0.6
  assert.equal(count(), 1)
  j.amount = undefined
  assert.equal(count(), 0)
})
test('课程提醒包含去程，活动可以禁止冲突，确认后占用往返时间', () => {
  const s = blankStore(day),
    p = s.prefs,
    next = plus(day, 1),
    d = weekNo(next, p)
  assert.equal(d, 14)
  const j = { ...job(), day: next, start: '11:30', end: '14:30', rest: 0, unit: '天' as const, amount: 90 }
  j.route = {
    origin: originKey(p),
    mode: p.mode,
    source: '手动填写',
    out: 20,
    back: 20,
    outFee: 0,
    backFee: 0,
  }
  s.jobs = [j]
  s.courses = [{ ...blankCourse(p), title: '大学英语', start: '10:00', end: '11:40', weeks: [d] }]
  const cards = () => listJobs(s, next, defaultFilter(p), '实际时薪').cards
  const c = cards()[0]
  assert.equal(c.q.rate, 24.55)
  assert.deepEqual([c.clashes[0].mins, c.clashes[0].out, c.clashes[0].work], [30, 20, 10])
  s.activities = [{ id: '1', title: '讲座', day: next, start: '14:40', end: '15:00', room: '', hard: true }]
  assert.equal(cards().length, 0)
  s.activities[0].hard = false
  assert.equal(cards().length, 1)
  s.bookings = makeBookings(j, p)
  assert.equal(clock(s.bookings[0].to), '14:50')
  assert.equal(cards().length, 0)
  s.bookings = []
  assert.equal(cards().length, 1)
  s.courses[0].overrides[next] = { day: plus(next, 1), room: '', start: '10:00', end: '11:40' }
  assert.equal(cards()[0].clashes.length, 1)
})
test('跨天班次、连做多天、周次和空档', () => {
  const s = blankStore(day),
    j = { ...job(), start: '21:30', end: '02:00', minDays: 2 }
  assert.equal(quote(j, s.prefs).total, 270)
  s.activities = [
    { id: 'a', title: '早场', day: plus(day, 2), start: '01:00', end: '04:00', room: '', hard: true },
  ]
  assert.ok(conflicts(j, s.prefs, events(s)).some((c) => c.block))
  assert.equal(makeBookings(j, s.prefs).length, 2)
  assert.equal(gaps(events(s), day, s.prefs)[0].size, 900)
  assert.deepEqual(parseWeeks('1-8周(单),10-16周(双)'), [1, 3, 5, 7, 10, 12, 14, 16])
})
test('正方 JSON、HTML、Excel 网格和 ICS', async () => {
  const p = blankStore(day).prefs
  const rows = [
    ['节次', '星期一', '星期二', '星期三'],
    ['第1-2节', '高等数学\n1-16周(单) [01-02节]\n上课地点:教A201', '', ''],
  ]
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet(rows), '课表')
  const inputs: [string, Uint8Array][] = [
    ['课表.xlsx', new Uint8Array(write(book, { type: 'array', bookType: 'xlsx' }))],
    [
      '课表.html',
      strToU8(
        '<table><tr><th>节次</th><th>星期一</th><th>星期二</th></tr><tr><td>第1节</td><td><div class="kbcontent">高等数学<br>1-16周(单) [01-02节]<br><font title="上课地点">教A201</font></div></td><td></td></tr></table>'
      ),
    ],
    [
      '正方.json',
      strToU8(
        JSON.stringify({
          kbList: [{ kcmc: '高等数学', xqj: '1', cdmc: '教A201', jcs: '1-2', zcd: '1-16周(单)' }],
        })
      ),
    ],
    [
      '课表.ics',
      strToU8(
        'BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:高等数学\nLOCATION:教A201\nDTSTART:20260921T080000\nDTEND:20260921T094000\nRRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=8\nEND:VEVENT\nEND:VCALENDAR'
      ),
    ],
  ]
  for (const [name, data] of inputs) {
    const c = (await importCourses(data, name, p)).courses[0]
    assert.deepEqual(
      [c.title, c.start, c.end, c.day, c.room, c.weeks],
      ['高等数学', '08:00', '09:40', '2026-09-21', '教A201', [1, 3, 5, 7, 9, 11, 13, 15]],
      name
    )
  }
})

test('正方网页和 Excel 合并节次读取完整时间，明确写出的节次优先', async () => {
  const p = blankStore(day).prefs
  const rows = [
    ['学生个人课表', '', '', ''],
    ['时段', '节次', '星期一', '星期二'],
    ['上午', '第3节', '大学物理\n1-16周(单)\n教室：理A103', '实验课\n2-14周(双) [03-03节]'],
    ['', '第4节', '', ''],
  ]
  const book = utils.book_new()
  const ws = utils.aoa_to_sheet(rows)
  ws['!merges'] = [0, 2, 3].map((c) => ({ s: { r: 2, c }, e: { r: 3, c } }))
  utils.book_append_sheet(book, ws, '课表')
  const html =
    '<table><tr><td colspan="2">节次</td><td>星期一</td><td>星期二</td></tr>' +
    '<tr><td rowspan="2">上午</td><td>第3节</td><td rowspan="2">大学物理<br>1-16周(单)<br>教室：理A103</td>' +
    '<td rowspan="2">实验课<br>2-14周(双) [03-03节]</td></tr><tr><td>第4节</td></tr></table>'
  const files: [string, Uint8Array][] = [
    ['正方网页.html', strToU8(html)],
    ['正方网格.xlsx', new Uint8Array(write(book, { type: 'array', bookType: 'xlsx' }))],
  ]
  for (const [name, bytes] of files) {
    const report = await importCourses(bytes, name, p)
    assert.deepEqual(report.notices, [])
    const [a, b] = report.courses
    assert.deepEqual([a.title, a.start, a.end, a.room], ['大学物理', '10:00', '11:40', '理A103'], name)
    assert.deepEqual([b.title, b.start, b.end], ['实验课', '10:00', '10:45'], name)
    const s = blankStore(day)
    s.courses = report.courses
    const j = { ...job(), day: p.firstMonday, start: '11:10', end: '13:00', rest: 0 }
    assert.equal(conflicts(j, p, events(s))[0]?.mins, 30)
  }
})
test('缺少星期的课程留作核对，避免被导入周一', async () => {
  const p = blankStore(day).prefs
  const bytes = strToU8(
    JSON.stringify({
      kbList: [
        { kcmc: '正常课程', xqj: '4', jcs: '3-4', zcd: '1-16周' },
        { kcmc: '缺少星期', xqj: '', jcs: '1-2', zcd: '1-16周' },
      ],
    })
  )
  const result = await importCourses(bytes, '明细.json', p)
  assert.equal(result.courses.length, 1)
  assert.equal(result.courses[0].title, '正常课程')
  assert.match(result.notices[0], /未读到星期/)
})

test('微信项目符号、隔日日期、表情数字、午休、加班与押金', () => {
  const raw =
    '·[聊天记录]\n\n    ·群成员甲\n    2026年12月31日 21:15\n    明天招展会引导员\n    9:00-18:00  午休1小时，加班至20:30\n    押金12元，保险扣2.5元/天\n    工资2️⃣2️⃣元/时，地点：示例展馆\n\n    ·群成员乙\n    2026年12月31日 21:18\n    明天 09:00-11:00 有课'
  const r = parseZip(zip({ '聊天记录.txt': raw }))
  const j = r.jobs[0]
  assert.deepEqual(
    [r.count, r.skipped, r.jobs.length, j.day, j.amount, j.deduction, j.deposit, j.overtimeEnd, j.group],
    [2, 1, 1, '2027-01-01', 22, 2.5, 12, '20:30', '']
  )
  assert.ok(j.review.includes('加班时间待确认'))
  assert.ok(j.review.includes('休息是否计薪'))
})
test('夜班的次日下班不误作次日结薪，分段工时提示核对', () => {
  const j = parse('明天招聘货架理货员\n上班时间 20:00-次日06:00\n工资260元/天\n地点：示例便利店')
  assert.deepEqual([j.start, j.end, j.settlement, j.amount], ['20:00', '06:00', '未注明', 260])
  const split = parse('明日招聘传菜员 09:00-12:00、16:00-20:00\n工资150元/天\n地址：示例餐厅')
  assert.ok(split.review.includes('核对多个时段'))
})
test('分阶段工资和培训日程，每天分别保留计薪依据', () => {
  const j = parse(
    '招聘促销员 1.03-1.10号必须连做，女生已满\n1.03-1.04为培训，培训工资90元/天，正常工资185元/天\n时间 9:00-18:00\n地点：示例百货一楼'
  )
  assert.deepEqual(
    [j.day, j.minDays, j.sex, j.amount, j.trainingDays, j.trainingPay],
    ['2027-01-03', 8, '男', 185, 2, 90]
  )
  const list = makeBookings(j, blankStore().prefs)
  assert.deepEqual(
    list.map((b) => b.job.amount),
    [90, 90, 185, 185, 185, 185, 185, 185]
  )
  assert.equal(list.at(-1)?.job.day, '2027-01-10')
})
test('连做按培训与常规工资合计，往返时间、车费和扣费逐日计入，押金单列', () => {
  const s = blankStore(day)
  const j = {
    ...job(),
    start: '09:00',
    end: '18:00',
    rest: 0,
    amount: 185,
    unit: '天' as const,
    minDays: 8,
    trainingDays: 2,
    trainingPay: 90,
    deduction: 3.5,
    deposit: 30,
  }
  const base = quote(j, s.prefs)
  assert.equal(base.period?.wages, 1290)
  assert.equal(base.period?.net, undefined)
  assert.equal(base.rate, undefined)
  j.route = {
    out: 30,
    back: 30,
    outFee: 4,
    backFee: 4,
    mode: s.prefs.mode,
    origin: originKey(s.prefs),
    source: '手动填写',
  }
  const q = quote(j, s.prefs)
  assert.deepEqual(q.period, {
    days: 8,
    regular: 6,
    training: 2,
    wages: 1290,
    costs: 28,
    trips: 64,
    net: 1198,
    total: 4800,
  })
  assert.equal(q.rate, 14.98)
  assert.equal(quote({ ...j, deposit: 0 }, s.prefs).rate, q.rate)
  const booked = makeBookings(j, s.prefs)
  assert.equal(quote(booked[0].job, s.prefs).net, 78.5)
  assert.equal(quote(booked[2].job, s.prefs).net, 173.5)
  assert.equal(
    booked.reduce((sum, b) => sum + quote(b.job, s.prefs).net!, 0),
    1198
  )
  const alt = {
    ...j,
    id: 'other',
    title: '另一份示例岗位',
    amount: 165,
    trainingDays: undefined,
    trainingPay: undefined,
  }
  s.jobs = [j, alt]
  const f = defaultFilter(s.prefs)
  assert.deepEqual(
    listJobs(s, day, f, '实际时薪').cards.map((c) => c.job.id),
    [alt.id, j.id]
  )
  assert.deepEqual(
    listJobs(s, day, { ...f, payBasis: '实际时薪', rateMin: 15 }, '实际时薪').cards.map((c) => c.job.id),
    [alt.id]
  )
  assert.deepEqual(
    listJobs(s, day, { ...f, payBasis: '每班工资', rateMin: 175 }, '实际时薪').cards.map((c) => c.job.id),
    [j.id]
  )
})
test('无需地图密钥也可手填坐标，补导同班报价共享地点', () => {
  const s = blankStore(day),
    a = job(),
    b = parse(warehouse.replace('20/时', '19/时'), '第二家')
  s.prefs.origin = { ...a.place, lon: 120, lat: 30 }
  a.place = { ...a.place, lon: 120, lat: 30.01 }
  const r = mergeImports(s, [a, b])
  assert.equal(quote(r.store.jobs[1], s.prefs).route.km, 1.112)
  assert.equal(quote(r.store.jobs[1], s.prefs).rate, undefined)
  const q = quote({ ...a, category: '线上兼职' }, s.prefs)
  assert.deepEqual([q.route.km, q.fare, q.total], [0, 0, 810])
})

test('大量群消息可以批量去重，超过单次上限会提示分批', () => {
  const batch = (count: number) =>
    zip({
      '聊天记录.txt': [
        '·[聊天记录]',
        ...Array.from(
          { length: count },
          (_, n) =>
            `    ·示例成员${n % 80}
    2026年12月25日 18:33
    明天招聘仓库分拣员，女生优先，18至45周岁，日结
    工作时间 08:30-18:00，休息扣1小时
    工资${17 + (n % 12)}元/时
    工作地点：示例工业园第${n + 1}区`
        ),
      ].join('\n\n'),
    })
  const data = batch(1500)
  const { jobs, count } = parseZip(data)
  assert.equal(count, 1500)
  const { store, added } = mergeImports(blankStore('2026-12-26'), jobs)
  assert.equal(added, 1500)
  const again = mergeImports(store, parseZip(data).jobs)
  assert.deepEqual([again.added, again.skipped, again.store.jobs.length], [0, 1500, 1500])
  assert.throws(() => parseZip(batch(1501)), /1500 条，请分批/)
})
