import assert from 'node:assert/strict'
import test from 'node:test'
import { blankJob, blankStore, defaultFilter, Job, RateUnit } from '../src/domain'
import { wage, recoverMissingPay } from '../src/import/wage'
import { parseChats } from '../src/import/chat'
import { labelPay, listJobs, makeBookings, mergeImports, offerKey, quote } from '../src/engine'
import { shiftLabel, shiftPay, spanLabel, timeLabel } from '../src/pay'

const date = '2026-12-27'
const msg = (pay: string, period = '09:00-17:00') => ({
  raw: ['明天招聘店员', '工作时间 ' + period, pay, '地址：示例商业中心'].join('\n'),
  group: '测试群',
  sent: '2026-12-26 09:00',
  sender: '甲',
})
const job = (pay: string, period?: string) => {
  const rows = parseChats([msg(pay, period)]).jobs
  assert.equal(rows.length, 1, pay)
  return rows[0]
}

const cases: [string, number, RateUnit, number?][] = [
  ['薪资：20/时（次日到账）', 20, '时'],
  ['18块钱一小时', 18, '时'],
  ['时薪💰22', 22, '时'],
  ['工价：21/钟', 21, '时'],
  ['工价19.5元/小时', 19.5, '时'],
  ['2️⃣0️⃣元一个小时', 20, '时'],
  ['工资二十元每小时', 20, '时'],
  ['薪资待遇】 18.5元1小时', 18.5, '时'],
  ['一小时22', 22, '时'],
  ['1小时22元', 22, '时'],
  ['每个小时20', 20, '时'],
  ['工资20块一个钟头', 20, '时'],
  ['20¥/小时', 20, '时'],
  ['20米一小时', 20, '时'],
  ['21块/1h', 21, '时'],
  ['22R/h', 22, '时'],
  ['23 / H', 23, '时'],
  ['18块5/小时', 18.5, '时'],
  ['18元5角/时', 18.5, '时'],
  ['工资20元/时，另有车补10元/天', 20, '时'],
  ['加班25元/时，正常时薪20', 20, '时'],
  ['薪资：日结180', 180, '天'],
  ['【工资】130包餐', 130, '天'],
  ['工钱 150 包两餐', 150, '天'],
  ['160包午饭', 160, '天'],
  ['日薪一百八十元', 180, '天'],
  ['日结180（8个小时）', 180, '天'],
  ['工资8小时160，超时25/小时', 160, '天'],
  ['每个班次150', 150, '次'],
  ['时薪十八到二十元', 18, '时', 20],
  ['22元个小时', 22, '时'],
  ['工资日结180，每天工作8个小时', 180, '天'],
  ['¥180', 180, '天'],
  ['💰200/人', 200, '天'],
  ['200/人/天', 200, '天'],
  ['薪资 180/8h', 180, '天'],
  ['薪资：200元/8小时', 200, '天'],
  ['日工资170/人', 170, '天'],
  ['日薪160，超时每小时25元', 160, '天'],
  ['薪水：175/班', 175, '次'],
  ['费用 200元/场', 200, '次'],
  ['日结，保险4元/天，日薪185', 185, '天'],
  ['押金20/人，保险3.5元/天，餐补15元，工资150', 150, '天'],
  ['培训工资80一天 正常工资180一天', 180, '天'],
  ['工资 ２１.５ 元／小时', 21.5, '时'],
  ['薪酬 18~22/小时', 18, '时', 22],
  ['日薪150-180元', 150, '天', 180],
  ['时薪:20至25元', 20, '时', 25],
  ['工资：18元到22元一个小时', 18, '时', 22],
  ['月薪5000元', 5000, '月'],
  ['计件0.8元/件', 0.8, '件'],
  ['评论1r一条', 1, '件'],
]
for (const [example, amount, unit, high] of cases) {
  test('读取报价 ' + example, () => {
    const j = job(example)
    assert.deepEqual([j.amount, j.unit, j.amountMax], [amount, unit, high])
    assert.ok(!j.review.includes('薪资待确认'))
    const pay = shiftPay(j)
    assert.equal(pay.gross, unit === '时' ? amount * 8 : unit === '月' || unit === '件' ? undefined : amount)
    if (high) assert.equal(pay.grossMax, unit === '时' ? high * 8 : high)
    assert.equal(j.raw, msg(example).raw)
  })
}
const negatives = [
  '工资面议，保险扣3元/人，报名押金20元',
  '报名🦆20，另交50元的押金',
  '报名押金：100元，提供工作餐',
  '管饭，报销车费20元，保险3.5元/天',
  '年龄18-30岁，8人，押30，吃饭补贴15元',
  '限女生、年龄20至45岁内，联系电话 13000000000',
  '日结3人，明早9点前到',
  '时间9:00-18:00 工作8小时，休息1小时',
  '工作8个小时，午休1个小时，工资面议',
  '每班次工作6个小时，底薪面议',
  '距地铁口约300米，公交122路',
  '制服押金 120元、50元/人保证金，迟到扣20元',
  '只说加班工资28元/时，平时面议',
  '中介费100元，服务费20/天，体检费120元',
  '保险3.5元/天，餐补20元/天，报销30元/人',
  '补贴：200元，工资后续公布',
  '报名鸭20，保险扣4元；未提供工资',
]
for (const example of negatives)
  test('排除无关数字 ' + example, () => {
    const j = job(example)
    assert.equal(j.amount, undefined)
    assert.ok(j.review.includes('薪资待确认'))
    assert.equal(shiftLabel(j), '待确认')
  })

test('按分钟算工资，通勤、押金、保险、未填位置均不影响总薪资', () => {
  const j = job('工资 20元/小时，午休扣1小时，押金20元，保险3.5元/天', '08:00-18:00')
  const q = quote(j, blankStore().prefs)
  assert.deepEqual(
    [q.dayPay, q.paid, q.span, q.takeHome, q.rate, q.route.km],
    [180, 540, 600, 176.5, undefined, undefined]
  )
  assert.equal(shiftLabel(j, q), '¥180')
  assert.equal(spanLabel(q.span), '10小时')
  const short = job('工资19.5元/时', '09:00-09:25')
  assert.equal(shiftLabel(short), '¥8.13')
  assert.equal(spanLabel(shiftPay(short).span), '25分钟')
})
test('跨午夜、分钟时长、带薪休息和无完整时间', () => {
  const j = job('工资20元/时，休息1小时不扣工资', '20:00-次日04:30')
  assert.equal(j.rest, 0)
  assert.equal(timeLabel(j), '20:00–次日 04:30')
  assert.equal(spanLabel(shiftPay(j).span), '8小时30分')
  assert.equal(shiftLabel(j), '¥170')
  assert.equal(shiftLabel({ ...j, end: '' }), '待确认')
  assert.equal(shiftLabel({ ...j, end: '', unit: '天', amount: 120 }), '¥120')
})
test('按低值筛选和排序，单价与总额分开，区间原样保留', () => {
  const s = blankStore(date)
  const a = job('薪资18-22元/小时'),
    b = job('固定日薪150元', '10:00-17:00')
  const c = job('月薪5000元', '09:30-17:00'),
    d = job('每件0.5元', '09:10-17:15')
  s.jobs = [c, a, d, b]
  assert.equal(shiftLabel(a), '¥144–176')
  assert.equal(labelPay(a), '¥18–22/时')
  assert.equal(shiftLabel(c), '月薪待折算')
  assert.equal(shiftLabel(d), '计件待定')
  const f = defaultFilter(s.prefs)
  assert.equal(f.payBasis, '总薪资')
  assert.deepEqual(
    listJobs(s, date, f, '总薪资')
      .cards.slice(0, 2)
      .map((c) => c.q.dayPay),
    [150, 144]
  )
  const selected = listJobs(s, date, { ...f, rateMin: 145 }, '总薪资').cards
  assert.deepEqual(
    selected.map((c) => c.job.id),
    [b.id]
  )
  assert.notEqual(offerKey(a), offerKey({ ...a, amountMax: 25 }))
})
test('连做时区分培训首日与常规日，按天算，不把多天报酬当作单日总薪资', () => {
  const j = { ...job('日薪180元'), trainingDays: 2, trainingPay: 80, minDays: 20 }
  const q = quote(j, blankStore().prefs)
  assert.deepEqual([q.dayPay, q.gross, q.period?.wages], [80, 180, 3400])
  assert.equal(shiftLabel(j), '¥80')
  const list = makeBookings(j, blankStore().prefs)
  assert.deepEqual(
    list.slice(0, 3).map((b) => shiftLabel(b.job)),
    ['¥80', '¥80', '¥180']
  )
})
test('保留保底和区间，单价相同、上限不同的报价不会被当成完全一致', () => {
  assert.equal(shiftLabel(job('保底180元+提成')), '¥180起')
  assert.equal(shiftLabel(job('20元/小时起')), '¥160起')
  assert.equal(shiftLabel(job('150–180元/天')), '¥150–180')
  assert.equal(shiftLabel(job('工资面议')), '待确认')
  assert.equal(wage('工资：22').ambiguous, true)
  assert.equal(wage('白班20/小时，夜班25/小时').ambiguous, true)
})
test('更新时只给既有导入记录的空工资补值，保留校对与手动记录，重复导入不会新增', () => {
  const s = blankStore(date)
  const fromZip = job('时薪💰22')
  const missing: Job = { ...fromZip, amount: undefined, unit: '天' }
  const touched: Job = { ...missing, id: 'two', sourceId: 'two', payChecked: true }
  const revised: Job = { ...missing, id: 'three', sourceId: 'three', amount: 188 }
  const manual: Job = { ...blankJob(date), desc: '时薪💰22' }
  const draft: Job = {
    ...missing,
    sourceId: 'draft',
    id: 'draft',
    place: { address: '手工填写的地址', name: '地址' },
    review: ['薪资待确认', '时间待确认'],
  }
  const unsure: Job = { ...missing, sourceId: 'maybe', desc: '工资20', review: ['薪资待确认'] }
  s.jobs = [missing, touched, revised, manual]
  s.pending = [draft, unsure]
  const newer = recoverMissingPay(s)
  assert.deepEqual(
    newer.jobs.map((j) => j.amount),
    [22, undefined, 188, undefined]
  )
  assert.equal(shiftLabel(newer.jobs[0]), '¥176')
  assert.deepEqual(
    newer.pending.map((j) => j.amount),
    [22, undefined]
  )
  assert.deepEqual(newer.pending[0].review, ['时间待确认'])
  assert.equal(newer.pending[0].place.address, '手工填写的地址')
  assert.equal(mergeImports(newer, [fromZip]).added, 0)
  assert.deepEqual(recoverMissingPay(newer), newer)
  assert.equal(s.jobs[0].amount, undefined)
})

const periods: [string, string, string, number, number, boolean?][] = [
  ['早八晚五', '08:00', '17:00', 0, 180],
  ['早8:30晚5:30', '08:30', '17:30', 0, 180],
  ['上午九点到下午五点', '09:00', '17:00', 0, 160],
  ['晚上7:00-10:00', '19:00', '22:00', 0, 60],
  ['晚上七点半到十点半', '19:30', '22:30', 0, 60],
  ['晚上8点到凌晨5点', '20:00', '05:00', 0, 180],
  ['20:30-次日04:00，休息扣半个小时', '20:30', '04:00', 30, 140],
  ['08:00到20:00 午休扣半小时', '08:00', '20:00', 30, 230],
  ['8-17点，吃饭不扣1小时', '08:00', '17:00', 0, 180],
  ['08:00-18:00，吃饭休息1小时不算工资', '08:00', '18:00', 60, 180],
  ['8点到下午5点 午休60分钟不计薪', '08:00', '17:00', 60, 160],
  ['8点至17点休息一个小时', '08:00', '17:00', 60, 160, true],
  ['08:00—18:00 工资按8小时', '08:00', '18:00', 120, 160],
  ['8:00-17:00，结算工时8小时', '08:00', '17:00', 60, 160],
  ['8:00-18:00，午休扣30分钟，晚饭扣半小时', '08:00', '18:00', 60, 180],
]
for (const [period, start, end, rest, total, caution] of periods)
  test('核算时段 ' + period, () => {
    const j = job('时薪20元', period)
    assert.deepEqual([j.start, j.end, j.rest, shiftPay(j).gross], [start, end, rest, total])
    assert.equal(j.review.includes('休息是否计薪'), !!caution)
  })
test('缺失或不符的工时需核对，时薪区间不能成为上班时间', () => {
  const hourly = job('薪资18-22/时', '待定')
  assert.equal(hourly.start, '')
  assert.equal(shiftLabel(hourly), '待确认')
  assert.ok(hourly.review.includes('时间待确认'))
  const conflict = job('时薪20', '09:00-17:00，计薪工时10小时')
  assert.ok(conflict.review.includes('核对计薪时长'))
  const choice = job('白班20/小时，夜班25/小时')
  assert.ok(choice.review.includes('薪资待确认'))
  assert.equal(wage('时薪18+2元/小时').ambiguous, true)
})
test('更多缩写、工资与额外费用区分', () => {
  for (const [raw, amount, unit] of [
    ['日结总共250', 250, '天'],
    ['160/半天', 160, '次'],
    ['160一晚', 160, '次'],
    ['每时20块', 20, '时'],
    ['工作满8小时工资180', 180, '天'],
    ['18元/hr', 18, '时'],
    ['时薪二十二', 22, '时'],
    ['月薪4-5k', 4000, '月'],
    ['可以发广告图文20+/条', 20, '件'],
    ['单价0.75/个', 0.75, '件'],
  ] as const) {
    const w = wage(raw)
    assert.deepEqual([w.amount, w.unit], [amount, unit], raw)
  }
  assert.equal(wage('月薪4-5k').amountMax, 5000)
  assert.equal(wage('押金退还50元，工资面谈').amount, undefined)
  assert.equal(wage('20元/天补助').amount, undefined)
})

test('常规班和加班的休息时间分开，每段只扣一次', () => {
  for (const more of ['加班晚上休息0.5小时', '加班另休息半个小时', '加班吃饭30分钟']) {
    const j = job(
      '时薪18元，保险每班扣3.5元，押金10元',
      '09:00-18:00，中午休息1小时，' + more + '，最晚到21点'
    )
    assert.deepEqual(
      [j.start, j.end, j.rest, j.overtimeRest, j.overtimeEnd],
      ['09:00', '18:00', 60, 30, '21:00']
    )
    assert.equal(shiftLabel(j), '¥144')
    assert.equal(shiftLabel({ ...j, end: j.overtimeEnd!, rest: j.rest + j.overtimeRest! }), '¥189')
    assert.ok(j.review.includes('加班时间待确认'))
    assert.ok(j.review.includes('休息是否计薪'))
  }
})
test('旧版把上班时间中的分钟视为 0 元时薪时，仅在原文有明确报价时更正', () => {
  const j = { ...job('一小时19'), unit: '时' as const, amount: 0 }
  const store = blankStore(date)
  store.jobs = [j, { ...j, id: 'x', payChecked: true }, { ...j, id: 'y', desc: '义务劳动，工资0元' }]
  const result = recoverMissingPay(store)
  assert.deepEqual(
    result.jobs.map((j) => j.amount),
    [19, 0, 0]
  )
})
