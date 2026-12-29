import { strict as assert } from 'node:assert'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { blankStore, Chat, RateUnit } from '../src/domain'
import { wage, recoverMissingPay } from '../src/import/wage'
import { parseChats, parseZip, parseZipAsync } from '../src/import/chat'
import { shiftPay, shiftLabel } from '../src/pay'

const message = (price: string, time = '09:00-18:00', index = 0): Chat => ({
  sent: '2026-12-26 10:00',
  sender: '测试员' + index,
  group: '测试群',
  raw: ['明天招聘门店理货员', '工作时间 ' + time, price, '地点：模拟商业中心' + index + '号'].join('\n'),
})
const job = (price: string, time?: string) => {
  const record = message(price, time)
  const out = parseChats([record])
  assert.equal(out.jobs.length, 1, record.raw)
  assert.equal(out.jobs[0].raw, record.raw)
  return out.jobs[0]
}

const adjacent: [string, number, RateUnit, number?][] = [
  ['工资150元 押金20元', 150, '天'],
  ['日薪180 押金20', 180, '天'],
  ['工资180保险扣3.5元/天', 180, '天'],
  ['工价：180元（9小时，超出每小时20元）', 180, '天'],
  ['待遇 每小时¥25 保险扣3元/天', 25, '时'],
  ['日结180餐补15', 180, '天'],
  ['薪酬每人200，劳务分成10/人', 200, '天'],
  ['半天100，超时25一小时', 100, '次'],
  ['8小时/160', 160, '天'],
  ['日结价180', 180, '天'],
  ['200+包吃', 200, '天'],
  ['20元×8小时', 20, '时'],
  ['工资：20元*8h', 20, '时'],
  ['待遇4-5K/月', 4000, '月', 5000],
  ['工资 6.5K/月', 6500, '月'],
  ['工资180元/天，连做3天共540元', 180, '天'],
  ['工资一天180，周薪1200元', 180, '天'],
  ['时薪十八到二十', 18, '时', 20],
  ['工资一天一百五十到一百八十', 150, '天', 180],
  ['连做3天，工资180元/天', 180, '天'],
  ['三天一共450元，每天150元', 150, '天'],
  ['做两天，工资每小时20元', 20, '时'],
  ['日薪200/天，次日到账', 200, '天'],
]
for (const [raw, amount, unit, high] of adjacent)
  test('工资与后续条件分开 ' + raw, () => {
    const j = job(raw, '09:00-17:00')
    assert.deepEqual([j.amount, j.unit, j.amountMax], [amount, unit, high])
    assert(!j.review.includes('薪资待确认'))
  })

test('已核对的报价保留，只从原文补空工资', () => {
  const j = job('工资150元 押金20元 保险扣3.5元/天')
  assert.deepEqual([j.amount, j.deposit, j.deduction], [150, 20, 3.5])
  const s = blankStore('2026-12-27')
  s.jobs = [
    { ...j, amount: undefined },
    { ...j, amount: 188 },
    { ...j, amount: undefined, payChecked: true },
  ]
  const output = recoverMissingPay(s)
  assert.deepEqual(
    output.jobs.map((j) => j.amount),
    [150, 188, undefined]
  )
  assert.deepEqual(
    s.jobs.map((j) => j.amount),
    [undefined, 188, undefined]
  )
})
for (const raw of [
  '押金20，到场退20元',
  '工资私聊，交通补助最高30元',
  '违约赔偿200元/次',
  '统一人身险3元/天',
  '每人带20元备用金',
  '报名交150元押金，工资另谈',
  '先交20元/人保险',
  '超出部分按25/小时，工资面议',
])
  test('不拿其他款项作工资 ' + raw, () => {
    assert.equal(wage(raw).amount, undefined)
    assert.equal(shiftLabel(job(raw)), '待确认')
  })
for (const raw of [
  '连做3天 450元共计',
  '三天共450元',
  '要求连做3天，合计450元',
  '连续两天，工资共计400',
  '三天一共450元/人',
  '两天共计400元/人',
  '共计3天，工资450',
  '连做3天\n合计400元',
  '全程2天合计400',
  '2天一共300',
  '工资600元/3天',
  '周薪1500元',
  '工资 1200元/周',
])
  test('不把整段费用当日薪 ' + raw, () => {
    const j = job(raw)
    assert.equal(j.amount, undefined)
    assert(j.review.includes('薪资待确认'))
    assert(j.notes?.some((line) => line.includes('当天能拿到的工资')))
    assert.equal(shiftLabel(j), '待确认')
  })
const shifts: [string, number, number, number][] = [
  ['08:00-18:00 午休12:00-13:00不计薪', 600, 60, 180],
  ['9.00-20.00年龄18-35岁', 660, 0, 220],
  ['9.30-17.30日结', 480, 0, 160],
  ['9.30-17.30人数3名', 480, 0, 160],
  ['8-16年龄要求18至40岁', 480, 0, 160],
  ['9-18人员不限', 540, 0, 180],
  ['9.30-17.30周结', 480, 0, 160],
  ['08:00-18:00日结，午休1小时，带薪', 600, 0, 200],
  ['08:00-18日结 休息1小时，不计薪', 600, 60, 180],
  ['08:00-18:00 午休12点到13点，带薪休息', 600, 0, 200],
  ['08:00-18:00 午休12:00-13:00，不计薪', 600, 60, 180],
  ['08:00-18:00 午休12:00-13:00（休息一小时）不计薪', 600, 60, 180],
  ['08:00-18:00 午休12:00-13:00（共计60分钟，带薪）', 600, 0, 200],
  ['08:00-18:00 午休扣一小时，晚餐扣30分钟', 600, 90, 170],
  ['08:00-18:00 午休12点到13点不算工资', 600, 60, 180],
  ['09:00-18:00，吃饭扣一个半小时', 540, 90, 150],
  ['9:00到18:30，包含1.5小时不计薪休息', 570, 90, 160],
  ['9:00至17:00，中间1个小时不计薪', 480, 60, 140],
  ['9点—17点，吃饭扣半个钟', 480, 30, 150],
  ['09:30-17:00，休息一小时算薪', 450, 0, 150],
  ['09:30-17:00，休息一小时不算薪', 450, 60, 130],
  ['09:30-17:00，休息扣1小时30分钟', 450, 90, 120],
  ['09:00-18:00，吃饭1个半小时带薪', 540, 0, 180],
  ['09:00-18:00，吃饭扣1个半小时', 540, 90, 150],
  ['20:00-次日06:00，中间休息00:30-01:00不计薪', 600, 30, 190],
  ['7:30-16:30，薪资计算8个小时', 540, 60, 160],
  ['08:00-12:00，13:00-17:00，午休1小时不计薪', 540, 60, 160],
  ['8:00-12:00、13:30-18:00，中间不计薪', 600, 90, 170],
  ['8:00-12:00、13:00-18:00，两段都上，中间休息1小时不算工资', 600, 60, 180],
]
for (const [raw, span, rest, total] of shifts)
  test('识别班次与休息 ' + raw, () => {
    const j = job('工资20/小时', raw)
    const pay = shiftPay(j)
    assert.deepEqual([pay.span, j.rest, pay.dayPay], [span, rest, total])
    if (/两段|、|12:00，13/.test(raw)) assert(j.review.includes('核对多个时段'))
    else assert(!j.review.includes('核对多个时段'))
  })
test('休息计薪未知或时间落在班次之外，保留核对提示', () => {
  assert(job('工资20/时', '08:00-18:00，午休12:00-13:00').review.includes('休息是否计薪'))
  assert(job('工资20/时', '08:00-18:00，午休12:00-13:00（休息30分钟）不计薪').review.includes('核对休息时长'))
  assert(!job('工资20/时', '08:00-18:00，午休12:00-13:00，不计薪').review.includes('休息是否计薪'))
  const wrong = job('工资20/时', '08:00-18:00，午休20:00-21:00不计薪')
  assert(wrong.review.includes('核对休息时长'))
  assert.equal(wrong.rest, 0)
})
test('两个班次任选时不合并为一个长班', () => {
  const j = job('工价20元/时', '早晚班任选，08:00-12:00、13:00-17:00，午休1小时不计薪')
  assert(j.review.includes('核对多个时段'))
  assert.equal(j.end, '12:00')
})
for (const price of ['时薪18.5–22.5元', '工资：18.5–22.5元/小时', '时薪18.5–22.5', '薪资范围：18-22元/时'])
  test('不拿价格区间当作工作时间 ' + price, () => {
    const j = job(price, '待定')
    assert.equal(j.start, '')
    assert.equal(j.end, '')
    assert(j.review.includes('时间待确认'))
  })
for (const other of ['人数1–2人', '工期3-5天', '年龄18-22周岁', '3-5名', '10月1-3号', '1.12-1.13培训期'])
  test('不将其他范围识别为上下班 ' + other, () => {
    const j = job('日薪150', '待定，' + other)
    assert.equal(j.start, '')
    assert.equal(j.end, '')
    assert(j.review.includes('时间待确认'))
  })

const zip = (records: Chat[]) =>
  zipSync({
    '记录.json': strToU8(
      JSON.stringify(
        records.map(({ sent, raw, sender, group }) => ({ time: sent, content: raw, sender, group }))
      )
    ),
  })
test('分批处理同一份 ZIP 保持原有顺序、去重标识、工资和跳过数量', async () => {
  const chats = Array.from({ length: 169 }, (_, i) =>
    message(i % 2 ? '工资150元 押金20元' : '19元/时', '10:00-18:00', i)
  )
  chats.splice(19, 0, { ...chats[0], raw: '天气很好' })
  const data = zip(chats)
  let pauses = 0
  const asyncResult = await parseZipAsync(data, async () => {
    pauses++
  })
  assert(pauses >= 6)
  const compare = ({ jobs, skipped, count }: ReturnType<typeof parseZip>) => ({
    skipped,
    count,
    posts: jobs.map((j) => [j.sourceId, j.raw, j.start, j.end, shiftLabel(j)]),
  })
  assert.deepEqual(compare(asyncResult), compare(parseZip(data)))
  assert.equal(asyncResult.count, 170)
  assert.equal(asyncResult.skipped, 1)
})
test('分批识别与同步识别使用相同的整包上限和格式检查', async () => {
  const data = zip(Array.from({ length: 1501 }, (_, i) => message('工资160元/天', '09:00-17:00', i)))
  await assert.rejects(
    parseZipAsync(data, async () => {}),
    /1500/
  )
  await assert.rejects(parseZipAsync(new Uint8Array([1, 2, 3])), /不完整|ZIP/)
})
