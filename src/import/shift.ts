import { chNumber, minutes, pad } from '../domain'
import { shiftSpan } from '../pay'

export function parseTimeRange(input: string) {
  const digits = '零一二三四五六七八九'
  const text = chNumber(input)
    .replace(/([零一二三四五六七八九十两]{1,3})(?=点|时(?!薪|间)|晚[零一二三四五六七八九十两])/g, (x) => {
      const value = x.replace('两', '二')
      if (!value.includes('十')) return [...value].map((c) => digits.indexOf(c)).join('')
      const [a, b] = value.split('十')
      return String((a ? digits.indexOf(a) : 1) * 10 + (b ? digits.indexOf(b) : 0))
    })
    .replace(
      /早(?:上)?(\d{1,2}(?:[:.]\d\d)?)[点时]?\s*晚(?:上)?([零一二三四五六七八九两]|\d{1,2}(?:[:.]\d\d)?)/g,
      (_, a, b) => '早' + a + '-晚' + (b === '两' ? '2' : digits.includes(b) ? digits.indexOf(b) : b)
    )
    // Keep dot-separated hours when a new field immediately follows,
    // e.g. “9.00–20.00年龄…” or “9.30–17.30日结”.
    .replace(
      /\b(\d{1,2})[.月/](\d{1,2})\s*-+\s*(\d{1,2})[.月/](\d{1,2})(?=号|日(?!结|薪|期)|为|活动|[^\d\n]{0,6}(?:期间|培训期|工期))/g,
      (raw, a, b, c, d) =>
        [a, c].every((x) => +x >= 1 && +x <= 12) && [b, d].every((x) => +x >= 1 && +x <= 31) ? ' ' : raw
    )
    .replace(/(\d):\s+(\d)/g, '$1:$2')
    .replace(/(\d)点半/g, '$1:30')
    .replace(/(\d)[点时](\d{2})分?/g, '$1:$2')
    .replace(/20\d\d[-./]\d{1,2}[-./]\d{1,2}/g, '')
  const pattern =
    /(^|[^\d.])((?:上午|下午|中午|早上?|晚上?|凌晨|早班|晚班)?)\s*(\d{1,2})(?:[:.](\d{1,2}))?[点时]?\s*(?:-+|到|~)\s*(?:次日|第二天|隔天)?\s*(上午|下午|中午|早上?|晚上?|凌晨)?\s*(\d{1,2})(?:[:.](\d{1,2}))?[点时]?(?![\d.:])/g
  const choices: { start: string; end: string; rank: number }[] = []
  for (const m of text.matchAll(pattern)) {
    let h = +m[3],
      e = +m[6]
    if (h >= 24 || e > 24 || +(m[4] || 0) > 59 || +(m[7] || 0) > 59) continue
    if (e === 24 && +(m[7] || 0) !== 0) continue
    const follows = text.slice(m.index! + m[0].length, m.index! + m[0].length + 24)
    const clockDigits = /[:点时]/.test(m[0].slice(m[0].search(/\d/)))
    if (
      !clockDigits &&
      /^ *(?:元|块|米|r|\/ *(?:小时|时|天|h|班|人)|周?岁|人(?!员|数|力)|名(?!额|字)|天|号|日(?!结|薪|期|工资)|年(?!龄)|周(?!结|薪|[一二三四五六日天]))/i.test(
        follows
      )
    )
      continue
    if (/下午|晚/.test(m[2]) && h < 12) h += 12
    if (/下午|晚/.test(m[5] || '') && e < 12) e += 12
    if (!m[5] && /下午|晚/.test(m[2]) && e < 12 && e + 12 > h && !/次日|凌晨|隔天|第二天|通宵/.test(m[0]))
      e += 12
    if (
      (!m[5] || m[5] === '下午') &&
      h <= 14 &&
      e <= 8 &&
      e > 0 &&
      e < h &&
      !/次日|凌晨|隔天|通宵/.test(m[0])
    )
      e += 12
    const context = text.slice(Math.max(0, m.index! - 12), m.index! + 1)
    if (
      /(?:年龄|薪资|男女|工资|报酬|时薪|日薪|工价|待遇|薪酬|单价)(?:范围|区间)?[:】 ¥]*$/.test(context) &&
      !clockDigits &&
      !m[2]
    )
      continue
    const start = pad(h) + ':' + pad(+(m[4] || 0)),
      end = pad(e % 24) + ':' + pad(+(m[7] || 0))
    if (start === end) continue
    choices.push({
      start,
      end,
      rank: (/上班|工作|时间|白班|夜班|班次/.test(context) ? 4 : 0) + (m[4] || m[7] ? 2 : 0) + (m[2] ? 1 : 0),
    })
  }
  return choices.sort((a, b) => b.rank - a.rank)[0]
}

// Keep these rewrites separate from job descriptions, source IDs and wages.
function breakLengths(raw: string) {
  return raw
    .replace(
      /([一二两]|\d{1,2})\s*个\s*半\s*(?:小时|钟头|钟(?!头)|h)/gi,
      (_, n) => String((n === '一' ? 1 : /[二两]/.test(n) ? 2 : Number(n)) + 0.5) + '小时'
    )
    .replace(
      /([一二两]|\d{1,2})\s*个?\s*(?:小时|钟头|h)\s*([0-5]?\d)\s*分(?:钟)?/gi,
      (_, n, m) => String((n === '一' ? 1 : /[二两]/.test(n) ? 2 : Number(n)) * 60 + Number(m)) + '分钟'
    )
    .replace(/半个?钟(?!头)/g, '半小时')
    .replace(
      /(^|包含?|含|其中|中间|[,;。\n(])\s*((?:半|一|两|二|\d+(?:\.\d+)?)\s*个?\s*(?:小时|钟头|分钟|h)\s*(?:不计薪|不算工资|无薪|不计工时|不算工时))/gi,
      '$1休息$2'
    )
}

const clockSpan =
  /(?:上午|下午|晚上?|中午|早上?|凌晨)?\d{1,2}(?::\d\d|点(?:半|\d\d分?)?)\s*[-到]+\s*(?:次日|隔天|第二天)?(?:上午|下午|晚上?|中午|早上?|凌晨)?\d{1,2}(?::\d\d|点(?:半|\d\d分?)?)/g
const pauseWindow = new RegExp(
  '((?:午休|午餐|晚餐|餐休|中间休息|休息|用餐|吃饭)(?:时间)?[ :】(]*)(' + clockSpan.source + ')',
  'g'
)

// “工作 08:00–17:00，午休 12:00–13:00” contains a break, not two shifts.
// Mask named breaks when choosing the primary work period, then check that
// each one actually lies within it (also for breaks after midnight).
export function readShift(original: string) {
  const source = breakLengths(original)
  const working = source.replace(pauseWindow, ' ')
  const slots = working.match(clockSpan) || []
  let times = parseTimeRange(working)
  let gap: number | undefined
  if (
    slots.length === 2 &&
    /(?:中间|间隔)(?:休息|停工)?(?:不计薪|不算工资|不算工时|不计工时|无薪)|分段(?:上班|工作|计薪)|两段(?:都|均|全)|午休[^，,。\n]{0,10}(?:不计薪|不计工时|不算工资)/.test(
      working
    ) &&
    !/任选|可选|二选一|或者|任一|早晚班|轮班|培训|加班|面试|集合|候场/.test(working)
  ) {
    const first = parseTimeRange(slots[0])
    const second = parseTimeRange(slots[1])
    if (first && second) {
      const between = (minutes(second.start) - minutes(first.end) + 1440) % 1440
      if (
        between > 0 &&
        between <= 360 &&
        (shiftSpan(first) ?? 0) + between + (shiftSpan(second) ?? 0) < 1440
      ) {
        times = { ...first, end: second.end }
        gap = between
      }
    }
  }
  const span = times && shiftSpan(times)
  let invalidBreak = false
  // A parenthesised duration can repeat the same clock interval.
  const withDuration = new RegExp(
    pauseWindow.source +
      String.raw`(?:\s*\((?:休息|共计|共|计)?\s*(半|一|两|二|\d+(?:\.\d+)?)\s*个?\s*(小时|分钟|分|钟头|h)(?=\s*[,;)带不无]))?`,
    'gi'
  )
  const text = source.replace(withDuration, (_, label: string, window: string, n?: string, u?: string) => {
    const pause = parseTimeRange(window)
    const duration = pause && shiftSpan(pause)
    if (
      !duration ||
      !times ||
      !span ||
      ((minutes(pause.start) - minutes(times.start) + 1440) % 1440) + duration > span ||
      duration >= span
    ) {
      invalidBreak = true
      return ' '
    }
    if (n && u && restMinutes(n, u) !== duration) invalidBreak = true
    return label.replace(/午餐|晚餐/, '用餐') + duration + '分钟'
  })
  return { times, text, slotCount: slots.length, invalidBreak, gap }
}

function restMinutes(n: string, u: string) {
  const amount = n === '半' ? 0.5 : n === '一' ? 1 : /[两二]/.test(n) ? 2 : +n
  return Math.round(amount * (u.startsWith('分') ? 1 : 60))
}

// Deduct unpaid breaks only once. A separately quoted paid duration is
// authoritative when it is compatible with the shift on the same day.
export function breakTime(
  t: string,
  times: ReturnType<typeof parseTimeRange>,
  review: string[],
  notes: string[],
  gap?: number
) {
  const span = times && shiftSpan(times)
  const counted = t.match(
    /(?:实际计薪|实际算薪|薪资计算|计酬工时|计薪时间|算薪时间|计薪时长|结算工时|计薪工时|算薪工时|实计|实算|实付工时|实际工时|计薪|算薪|计时工资按|工资按|按)\s*[:】]?\s*(\d{1,2}(?:\.\d+)?)\s*(?:个)?(?:小时|h)(?:(?:计薪|结算|计费|算工资))?/i
  )
  // A bare “按 X 小时” can describe a minimum or a bonus, not necessarily paid hours.
  let paid: number | undefined
  if (
    counted &&
    !/(?:不|未|无|休息|午休|午餐|吃饭|餐休)\s*$/.test(t.slice(0, counted.index)) &&
    (!counted[0].startsWith('按') || /计薪|结算|计费|算工资/.test(counted[0]))
  ) {
    const minutes = Math.round(+counted[1] * 60)
    if (span && minutes > 0 && minutes <= span) paid = minutes
    else if (span) review.push('核对计薪时长')
  }
  const text = t.replace(/(?:保险(?:费)?|意外险)(?:每班)?[扣: ]*[\d.]+/g, '')

  const restPattern =
    /(?:休息|中间休|午休|餐休|用餐|午饭|午餐|晚饭|晚餐|吃饭|扣休|扣(?:除|掉)?|不计薪|无薪)[^\d\n，,。；;]{0,8}?(半|一|两|二|\d+(?:\.\d+)?)\s*个?\s*(小时|分钟|分|钟头|h)(半)?/gi
  const breaks = Array.from(text.matchAll(restPattern))
  let deduction = 0,
    uncertain = false
  for (const item of breaks) {
    const tail = text
      .slice(item.index! + item[0].length, item.index! + item[0].length + 16)
      .replace(/^\s*[,;]\s*(?=(?:带薪(?:休息)?|不计薪|照常计薪|不扣工资|不算工资|无薪)(?:$|[\s.,;。)]))/, '')
      .split(/[\n，,;；。]/)[0]
    const lead =
      text
        .slice(Math.max(0, item.index! - 5), item.index!)
        .split(/[\n，,;；。]/)
        .pop() || ''
    const phrase = lead + item[0] + tail
    const minutes = restMinutes(item[1], item[2]) + (item[3] ? 30 : 0)
    if (
      /不扣|免扣|照算|照常计薪|算工时|算工资|算薪|带薪|计入工时|计薪/.test(
        phrase.replace(/不算工时|不计入工时|不带薪|不算工资|不算薪|不计薪|不计算工资|不计算薪资/g, '')
      )
    )
      continue
    if (!/扣|不计|不算|无薪|不带薪/.test(phrase)) uncertain = true
    deduction += minutes
  }
  if (paid != null && span) {
    if (!uncertain && breaks.length && span - paid !== deduction) review.push('核对计薪时长')
    return span - paid
  }
  if (gap != null) {
    const explicitlyUnpaid = /(?:中间|间隔)(?:休息|停工)?(?:不|无薪)/.test(t)
    if (deduction && gap !== deduction) review.push('核对休息时长')
    if (!deduction && (explicitlyUnpaid || !/带薪|照算|不扣|算工资/.test(t))) {
      deduction = gap
      if (!explicitlyUnpaid) uncertain = true
    }
  }
  if (uncertain) review.push('休息是否计薪')
  if (breaks.length > 1 && (span == null || deduction >= span)) {
    review.push('核对休息时长')
    notes.push('原文中有多段休息，请核对不计薪的总分钟数。')
    return 0
  }
  return deduction
}
