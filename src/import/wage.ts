import { Job, RateUnit, Store, chNumber } from '../domain'

interface Wage {
  unit: RateUnit
  amount?: number
  amountMax?: number
  minimumPay?: boolean
  ambiguous?: boolean
  periodOnly?: '周薪' | '多日合计'
}
type Candidate = Wage & { score: number }

// Normalize only amounts. Dates, addresses and the original chat are kept intact.
const numeral: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}
const scale: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }
function amountInDigits(s: string) {
  if (!/[十百千]/.test(s)) return [...s].map((x) => numeral[x]).join('')
  let sum = 0,
    number = 0,
    last = 10000
  for (const ch of s) {
    if (scale[ch]) {
      if (scale[ch] >= last) return s
      last = scale[ch]
      sum += (number || 1) * last
      number = 0
    } else number = numeral[ch]
  }
  // “一百八” commonly means 180. Leave colloquial shorthand to the user.
  if (last > 10 && number && !/[零〇]/.test(s)) return s
  return String(sum + number)
}
function normalize(raw: string) {
  return chNumber(raw)
    .toLowerCase()
    .replace(/-少/g, '至少')
    .replace(/➕/g, '+')
    .replace(
      /(\d{1,2}(?:\.\d+)?)\s*k?\s*-\s*(\d{1,2}(?:\.\d+)?)\s*[k千](?=\s*\/\s*月)/g,
      (_, a, b) => String(+a * 1000) + '-' + String(+b * 1000)
    )
    .replace(
      /(^|[^\d.])(\d{1,2}(?:\.\d+)?)\s*[k千](?=\s*\/\s*月)/g,
      (_, start, n) => start + String(+n * 1000)
    )
    .replace(
      /(时薪|日薪|月薪|工资|每小时|工价|薪资|一天|每天|一小时|每场)[ :】]*([零〇一二两三四五六七八九十百千]{2,9})\s*(?:到|-)\s*([零〇一二两三四五六七八九十百千]{2,9})(?=[，,。；;\n ]|$)/g,
      (_, label, a, b) => label + ':' + amountInDigits(a) + '-' + amountInDigits(b)
    )
    .replace(
      /([零〇一二两三四五六七八九十百千]{2,9})\s*(?:到|-)\s*([零〇一二两三四五六七八九十百千]{2,9})(?=\s*(?:元|块|\/[天时班]))/g,
      (_, a, b) => amountInDigits(a) + '-' + amountInDigits(b)
    )
    .replace(
      /(时薪|日薪|月薪|工资|每小时|工价|薪资)[ :】]*([零〇一二两三四五六七八九十百千]{2,9})(?=[，,。；;\n ]|$)/g,
      (_, label, n) => label + ':' + amountInDigits(n)
    )
    .replace(
      /(月薪|每月|月工资)[:】\s]*(\d{1,2}(?:\.\d+)?)(?:\s*k?\s*-\s*(\d{1,2}(?:\.\d+)?))?\s*[k千](?![米克])/g,
      (_, key, a, b) => key + String(+a * 1000) + (b ? '-' + String(+b * 1000) : '')
    )
    .replace(/(?:^|[^\d.])\d{1,2}月\d{1,2}[日号]?(?=[，,。\s]|$)/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[￥💰💴💸🧧💵]/gu, '¥')
    .replace(/(?:人民币|rmb|cny)/gi, '元')
    .replace(/[零〇一二两三四五六七八九十百千]{2,9}(?=\s*(?:元|块|\/[天时班]|一小时|一天))/g, amountInDigits)
    .replace(/(\d{1,5})(?:块|元)(\d)(?:毛|角)/g, '$1.$2元')
    .replace(/(^|[^\d.])(\d{1,5})块([2-9])(?=\s*(?:\/|一|每|$|[，,。\n]))/g, '$1$2.$3元')
    .replace(/(\d),(\d{3})(?=\s*(?:元|块|\/月))/g, '$1$2')
    .replace(/[\t \u3000]+/g, ' ')
    .replace(/(\d)\s*[\\/∕]\s*(?=(?:小时|时|h|天|日|次|场|月|件|班|人|条|单))/g, '$1/')
    .replace(/(工资|时薪|日薪|薪资|工价|报酬|待遇|薪酬|每小时|月薪)([:】\s]*)(?=[¥\d])/g, '$1:')
    .replace(/(?:^|[^\d])\d{1,2}:\d{2}(?!\d)/g, ' ')
}

const unitOf = (s: string): RateUnit =>
  /小时|时|钟|h/.test(s)
    ? '时'
    : /件|条|单|个|份|篇/.test(s)
      ? '件'
      : /次|场|班|趟/.test(s)
        ? '次'
        : s === '月'
          ? '月'
          : '天'
const hourPrefix =
  /(?:小时工资|小时工价|小时薪资|时薪|时价|每(?:个)?小时|每钟头|每时|每钟|一(?:个)?小时|1(?:个)?小时|每h|1h|每小时工资|小时费|小时工工资)$/
const dayPrefix =
  /(?:日薪|日工资|日工价|天薪|每(?:人每?)?[天日]|一天|一日|每天工资|全天工资|每天薪资|当天工资)$/
const eachPrefix = /(?:计件(?:工资|单价)?|每(?:件|条|份|单|篇)|一(?:件|条|份|单|篇))$/
const salaryPrefix =
  /(?:招聘报价|单价|工价|工资|工钱|薪酬标准|薪水|薪资待遇|薪酬|薪资|薪金|待遇|报酬|酬劳|兼职费|劳务费|费用|价格|日结价|结算价|日结|现结|结算|到手|合计|总计|共计|一共|总共|底薪|保底|酬金|薪|常规|正常|工费|工时费)(?:标准|待遇|价格|为|是|约为?|大概|税前|税后|日结|现结|每人|每天|一人|起步|至少|不低于|保底|给到|给|可达|按){0,3}$/
const excluded =
  /(?:[押压鸭鸦]|🦆|押金|定金|订金|保证金|服装费|工服费|工具费|住宿费|介绍费|报名费|中介费|管理费|手续费|中介|食宿费|补偿|赔偿|违约赔偿|违约扣款|服务费|违约金|人身险|人身意外险|备用金|分成|扣款|扣除|另贴|培训费|培训(?:期|期间)?(?:工资|薪资|日薪|时薪|补贴)?|保险费?|意外险|保费|社保|体检费|餐补|餐贴|车补|返还|退回|退还|到场退|到岗退|车贴|交通补贴|话费|补贴|补助|饭补|话补|交通费|餐费|车费|路费|饭费|停车费|报销|加班(?:费|工资|工价|时薪)?|超时|超出(?:部分)?|额外工时|延时|提成|奖励|奖金|全勤奖|返现|返点|迟到|罚款|扣(?:除|费|款)?|另加|额外|另补)(?:[:¥/每一人次日天时班个小时扣除另加补给收付交多按为约费预缴需元共计算有退还返收取付发不超封顶自理最高]{0,9})$/u
const feeAfter =
  /^(?:元|块钱?|r|米|¥)?(?:\/[人天班日次])?(?:的|钱)?(?:押金|保证金|定金|订金|保险(?:费)?|意外险|人身险|赔偿|备用金|餐补|车补|餐费|饭补|车费|路费|交通补贴|补贴|提成|奖金|奖励|补助|服务费|服装费|报名费|加班费|培训费|小时加班|加班工资)/
const currency = /^(?:块钱?|元钱?|r(?![a-z])|米(?!饭|线|以内|外|左右|远|高|长|宽|路|距离|要求)|¥)/

// Separate the next field from a fee after the amount. Without punctuation,
// “工资150元 押金20元” has two amounts, but “交150元押金” has just one.
function amountIsFee(right: string) {
  const match = feeAfter.exec(right)
  if (!match) return false
  const next = right.slice(match[0].length)
  return !/^(?:[:【】()¥]|每人|每天|每班|扣除|扣|另扣|另收|收取|为|要|是|需|收|交|补){0,6}\d+(?:\.\d+)?(?![\d.名个位人岁])/u.test(
    next
  )
}

function unitAfter(s: string) {
  // 160元/8小时 is a shift quote. 20元/1小时 is an hourly quote.
  if (/^\/(?:[2-9]|1\d)(?:\.\d+)?(?:个)?(?:小时|h|时)/.test(s)) return '天'
  if (/^(?:\/个(?!小时|钟)|每个(?!小时|钟)|一个(?!小时|钟))/.test(s)) return '件'
  if (/^(?:\/|一|每)(?:半天|晚|夜|工)(?!作|具|程)/.test(s)) return '次'
  const tail = s.replace(/^(?:\/人|每人)(?=\/)/, '').replace(/^(?:\/?(?:每|一|1)(?:个)?|\/个?)/, '')
  const u = tail.match(
    /^(小时|钟头|钟(?!点)|时(?!间|候|长)|h(?:our|r)?s?(?![a-z])|天|日(?!结|常|用|期|号)|场|次|班|趟|月(?!\d)|件|条|份|单|篇|个|人)/
  )
  return u && s !== tail ? unitOf(u[1]) : undefined
}

// Read numeric candidates with bounded context. A travel reimbursement, deposit,
// training wage or overtime rate must never outrank the base offer.
export function wage(raw: string): Wage {
  const t = normalize(raw)
  let best: Candidate | undefined
  let conflict = false
  let periodOnly: Wage['periodOnly']
  const amounts = /(\d+(?:\.\d+)?)(?:[ ]*(?:块钱?|元|r|米|¥)?[ ]*(?:-+|到)[ ]*¥?[ ]*(\d+(?:\.\d+)?))?/g
  for (const m of t.matchAll(amounts)) {
    const start = m.index!,
      end = start + m[0].length
    const n = Number(m[1]),
      hi = m[2] ? Number(m[2]) : undefined
    if (
      n <= 0 ||
      n > 10000000 ||
      m[1].length > 10 ||
      /^0\d/.test(m[1]) ||
      (hi != null && (hi < n || hi > 10000000))
    )
      continue
    const before = t.slice(Math.max(0, start - 40), start)
    const after = t.slice(end, end + 36)
    const left = (before.split(/[\n，,;。!?]/).at(-1) || '').replace(/[\s:【】[\]()=·*、]/g, '')
    const right = after.split('\n')[0].replace(/\s/g, '')
    const prefix = left.replace(/[¥]+$/, '')
    if (excluded.test(left) || amountIsFee(right)) continue
    if (
      /^(?:岁|周岁|人(?:员|以上|以下|左右)?(?:$|[，,。;名个])|名|位|个(?:人|男|女|名额)|号|年|点|分钟|分(?:钟|钱)?$|周|路|楼|栋|层|室|段|站|月\d|:\d)/.test(
        right
      )
    )
      continue
    if (/(?:年龄|身高|电话|手机|联系|地址|微信|人数|招募|编号|qq|微信号)$/.test(prefix)) continue
    const cur = right.match(currency)?.[0] || ''
    const cash = right.slice(cur.length)
    const tail = cash.replace(/^\+(?=\/)/, '')
    // In “日结180（8个小时）” 8 is the duration, never an hourly wage.
    if (!cur && /^个(?:小时|钟头)/.test(tail)) continue
    const product =
      /^[*x×]\d{1,2}(?:\.\d+)?(?:个)?(?:小时|h)/.test(tail) &&
      (cur || /¥$/.test(left) || salaryPrefix.test(prefix))
    const explicit = product ? '时' : unitAfter(cur ? tail.replace(/^个(?=小时|钟头)/, '/') : tail)
    const bareUnit = tail.match(/^(小时|时(?!间)|钟头|h(?![a-z])|天|日(?!结)|次|场|件|条|月(?!\d))/)?.[1]
    const period = explicit || (cur && bareUnit ? unitOf(bareUnit) : undefined)
    // A week or an entire contract is not a shift. Keep looking for a
    // separately stated hourly or per-day price before requesting review.
    if (
      (/(?:周薪|周工资|每周工资|每周薪资|每周|一周|每星期|一个星期)$/.test(prefix) && !period) ||
      /^\/(?:每|一)?(?:周|星期|礼拜)(?![一二三四五六日天])/.test(tail)
    ) {
      periodOnly = '周薪'
      continue
    }
    const multipleDays =
      /(?:^|[^\d.])(?:[2-9]|\d{2}|[两二三四五六七八九十]{1,3})天(?:的|合起来|合计|共计|共|总共|一共|总|工资|薪资|收入|费用|全程|打包|一口价|为|是|给|约){0,5}$/
    const perPerson = /^(?:\/|每|一)人(?!\/)/.test(tail)
    // “连做三天，合计450元/人” is per person, not per day. Keep the
    // previous clause only for this check, to avoid treating a fee as pay.
    const contract = before.replace(/[\s:【】[\]()=·*、¥，,]/g, '')
    if (
      ((!period || perPerson) && multipleDays.test(contract)) ||
      /^\/(?:[2-9]|\d{2}|[两二三四五六七八九十]{1,3})天/.test(tail)
    ) {
      periodOnly = '多日合计'
      continue
    }
    const leftUnit =
      hourPrefix.test(prefix) && !/(?:\d{2}|[2-9])(?:个)?小时(?:工资|工价|薪资)?$/.test(prefix)
        ? '时'
        : /(?:月薪|月工资|每月|月工资待遇)$/.test(prefix)
          ? '月'
          : dayPrefix.test(prefix)
            ? '天'
            : eachPrefix.test(prefix)
              ? '件'
              : /(?:(?:每|一)(?:个)?(?:次|班次?|场|趟)|半天|半日|上午场|下午场)$/.test(prefix)
                ? '次'
                : n >= 50 &&
                    /(?:^|工资|薪资|工价|日结|工作|上班|工时|每天|待遇|每班|白班|夜班|班次)(?:[2-9]|1\d)(?:\.\d+)?(?:个)?(?:小时|h)(?:\/|[x×])?$/.test(
                      prefix
                    )
                  ? '天'
                  : undefined
    const hasLabel = salaryPrefix.test(prefix)
    const hasCurrency = !!cur || /¥$/.test(left)
    const meal =
      /^(?:\+?包(?:吃|住|餐|饭|午餐|午饭|中饭|晚餐|两餐|两顿|工作餐|一餐)|供(?:餐|饭)|\+(?:提成|奖金|绩效)|日结|现结|\/人|元起)/.test(
        tail
      )
    if (!period && !hasCurrency && /^(?:小时|时(?!薪)|天|日(?!结)|个月|月|h|人|个)/.test(tail)) continue
    if (!period && !leftUnit && !hasLabel && !hasCurrency && !meal) continue
    if (!period && !hasCurrency && !leftUnit && /日结$/.test(prefix) && n < 10) continue
    if (!period && !hasCurrency && leftUnit === '天' && /(?:每天|一日|一天|每日)$/.test(prefix) && n < 30)
      continue
    if (!hasLabel && !leftUnit && !hasCurrency && /^(?:一|1|一个|每)(?:天|月|日)/.test(tail) && n < 10)
      continue
    if (!leftUnit && !period && !hasLabel && !meal && cur === '米') continue
    // “18-25岁”, “20日结算” and e.g. a time or date next to a slash are not cash.
    if (!period && !leftUnit && !hasLabel && !hasCurrency && n < 50) continue
    const unit = period || leftUnit || (n < 50 ? '时' : '天')
    const ambiguous = !period && !leftUnit && n < 50
    const score =
      (leftUnit ? 62 : hasLabel ? 48 : 0) +
      (period ? 55 : 0) +
      (hasCurrency ? 12 : 0) +
      (meal ? 9 : 0) +
      (/(?:正常|常规|正式|基本|平时|平日|白班)(?:工资|日薪|时薪|工价|薪资)?$/.test(prefix) ? 45 : 0) -
      (ambiguous ? 20 : 0)
    const compound = /\d\s*(?:元|块)?\s*\+\s*$/.test(before)
    if (compound && best) {
      if (n !== best.amount && (period || hasCurrency)) conflict = true
      continue
    }
    const minimumPay =
      (hi == null &&
        (/^\+\//.test(cash) ||
          /(?:保底|底薪|至少|不低于)(?:日薪|时薪|工资)?$/.test(prefix) ||
          /^(?:起(?:步|薪)?|以上|\+(?:$|提成|奖金|绩效))/.test(
            tail.replace(/^(?:\/?(?:每|一|1)?(?:个)?(?:小时|天|日|时|h|月|件|次|班|场))/, '')
          ))) ||
      undefined
    const candidate: Candidate = {
      amount: n,
      unit,
      amountMax: hi != null && hi > n ? hi : undefined,
      minimumPay,
      ambiguous,
      score,
    }
    if (
      best &&
      best.unit === unit &&
      (best.amount !== n || best.amountMax !== candidate.amountMax) &&
      (period || leftUnit || hasLabel) &&
      best.score >= 45 &&
      score >= 45
    )
      conflict = true
    if (!best || score > best.score) best = candidate
  }
  if (!best) return periodOnly ? { unit: '天', periodOnly } : { unit: '天' }
  const { score: _, ...pay } = best
  return { ...pay, ambiguous: pay.ambiguous || conflict }
}

// An opt-in suggestion for an existing edited price. Never replace an existing
// positive price, even if the new parser disagrees with it.
export function wageSuggestion(j: Job) {
  if (!j.sourceId || !(j.desc || j.raw)) return
  const { amount, unit, amountMax, minimumPay, ambiguous } = wage(j.desc || j.raw)
  if (amount == null || ambiguous) return
  if (amount === j.amount && unit === j.unit && amountMax === j.amountMax && !!minimumPay === !!j.minimumPay)
    return
  return { amount, unit, amountMax, minimumPay }
}

// Upgrade old records in memory. Only blanks from imported messages are
// eligible, plus one reproducible v1.0 error: "17:00" and the next line's
// "一小时19" were combined into "00一小时". Preserve drafts for review.
export function recoverMissingPay(s: Store): Store {
  function recover(j: Job) {
    if (j.payChecked || !j.sourceId || !(j.desc || j.raw)) return j
    const zeroFromClock =
      j.amount === 0 &&
      j.unit === '时' &&
      /\d{1,2}[:：]00\s*\n\s*一(?:个)?小时\s*[:：¥￥]?\s*\d/.test(j.desc || j.raw)
    if (j.amount != null && !zeroFromClock) return j
    const pay = wageSuggestion(j)
    if (!pay || (zeroFromClock && pay.unit !== '时')) return j
    const { amount, amountMax, minimumPay, unit } = pay
    return { ...j, amount, amountMax, minimumPay, unit, review: j.review.filter((r) => r !== '薪资待确认') }
  }
  return { ...s, jobs: s.jobs.map(recover), pending: s.pending.map(recover) }
}
