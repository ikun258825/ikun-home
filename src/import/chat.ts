import {
  Chat,
  Job,
  Settlement,
  blankJob,
  blankPlace,
  chNumber,
  dayDiff,
  iso,
  pad,
  plus,
  validDay,
  weekDayNumber,
  weekday,
} from '../domain'
import { jobError, shortKey } from '../engine'
import { wage } from './wage'
import { parseTimeRange, readShift, breakTime } from './shift'
export { parseTimeRange } from './shift'
import { extractChat, htmlDoc, textOf } from './archive'

export function parseSent(s: string): string {
  if (/^\d{10,13}$/.test(s)) {
    const d = new Date(Number(s) * (s.length === 10 ? 1000 : 1) + 8 * 3600000)
    return d.toISOString().slice(0, 16).replace('T', ' ')
  }
  const m = s
    .normalize('NFKC')
    .match(/(20\d\d)[-./年](\d{1,2})[-./月](\d{1,2})日?(?:[T\s]+(\d{1,2}):(\d\d))?/)
  return m
    ? [m[1], pad(+m[2]), pad(+m[3])].join('-') + (m[4] ? ' ' + pad(+m[4]) + ':' + m[5] : '')
    : s.trim().slice(0, 36)
}
const get = (obj: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys)
    if (typeof obj[k] === 'string' || typeof obj[k] === 'number') return String(obj[k]).trim()
  return ''
}
export function jsonChats(data: unknown): Chat[] {
  const out: Chat[] = []
  const visit = (v: unknown, group = '', depth = 0) => {
    if (!v || typeof v !== 'object' || depth > 15 || out.length > 5000) return
    if (Array.isArray(v)) {
      for (const child of v) visit(child, group, depth + 1)
      return
    }
    const o = v as Record<string, unknown>
    group = get(o, 'group', 'groupName', 'chatName', 'roomName', 'chatroom', '群名', '群聊名称') || group
    const raw = get(
      o,
      'text',
      'content',
      'message',
      'msgContent',
      'msg',
      'datadesc',
      'description',
      'Content',
      'strContent',
      '消息内容',
      '消息',
      '内容'
    )
    const sender = get(
      o,
      'sender',
      'nickname',
      'nickName',
      'senderName',
      'displayName',
      'fromName',
      'sourcename',
      'name',
      'talker',
      '发送者',
      '发送人',
      '发言人',
      '昵称'
    )
    const sent = parseSent(
      get(
        o,
        'time',
        'date',
        'createTime',
        'timestamp',
        'msgTime',
        'sourcetime',
        'sendTime',
        'CreateTime',
        '时间',
        '发送时间'
      )
    )
    if (raw && raw.length <= 60000) {
      out.push({ raw, sender, sent, group })
    }
    for (const [key, value] of Object.entries(o))
      if (value && typeof value === 'object')
        visit(
          value,
          group || (/messages|records|msglist|list/i.test(key) ? get(o, 'title', 'name') : ''),
          depth + 1
        )
  }
  visit(data)
  return out
}
const groupHeader = /^(.{1,100}?)(?:\s*微信群?)(?:中的?|里的?|内的?|上的?|的)?聊天记录(?:如下|内容)?/m
const dt = String.raw`20\d\d[-.年/]\d{1,2}[-.月/]\d{1,2}日?(?:[ \t]+\d{1,2}[:：]\d\d(?::\d\d)?)?`
const senderFirst = new RegExp(
  '^\\[?([^\\n]{1,64}?)\\]?\\s+[\\[（(]?(' + dt + ')[\\]）)]?\\s*[:：]?\\s*(.*)$'
)
const dateFirst = new RegExp('^\\[?(' + dt + ')[\\]]?(?:\\s+([^:：\\n]{1,56})[:：]?\\s*(.*))?$')
export function textChats(input: string, group = ''): Chat[] {
  const text = input
    .replace(/\r/g, '')
    .trim()
    .replace(/^[-=]{4,}$/gm, '')
  group = text.match(groupHeader)?.[1]?.trim() || group
  // Android WeChat exports each message as a loose bullet, timestamp and indented text.
  // Keep the raw body intact. An archive can have a generic title with no group name.
  const bullet =
    /^\s*[·•]\s*([^\n]{1,130}?)\s*\n[ \t]*((?:20\d\d[年.\/-]\d{1,2}[月.\/-]\d{1,2}日?\s+)?\d{1,2}[:：]\d{2}(?::\d\d)?)[ \t]*\n/gm
  const matches = Array.from(text.matchAll(bullet))
  if (matches.length) {
    const header = text
      .slice(0, matches[0].index)
      .replace(/^[·•]\s*/, '')
      .trim()
    const titled = header.match(/^(?:\[|【)?(.+?)(?:微信群的|群的|的|群)?聊天记录(?:\]|】)?$/)?.[1] || ''
    if (titled && !/^[\[【]$/.test(titled) && !group) group = titled.trim()
    return matches
      .map((m, i) => ({
        group,
        sender: m[1].trim(),
        sent: parseSent(m[2]),
        raw: text
          .slice(m.index! + m[0].length, matches[i + 1]?.index)
          .replace(/^ {4}/gm, '')
          .trim(),
      }))
      .filter((m) => m.raw && m.raw.length < 60000)
  }
  const result: Chat[] = []
  let lines: string[] = [],
    sender = '',
    sent = ''
  function flush() {
    const raw = lines.join('\n').trim()
    if (raw && raw.length <= 60000) result.push({ raw, sender, group, sent })
    lines = []
  }
  for (let line of text.split('\n')) {
    line = line.trim()
    if (groupHeader.test(line) || /^(?:以下是|以上是).{0,40}聊天记录/.test(line)) continue
    const sf = line.match(senderFirst),
      df = line.match(dateFirst)
    if (sf && (!sf[3] || sf[2].includes(':'))) {
      flush()
      sender = sf[1].trim()
      sent = parseSent(sf[2])
      if (sf[3]) lines.push(sf[3])
      continue
    }
    if (df && (df[1].match(/[:：]/) || !df[2])) {
      flush()
      sent = parseSent(df[1])
      sender = df[2]?.trim() || ''
      if (df[3]) lines.push(df[3])
      continue
    }
    const h = line.match(/^([^：:\n]{1,36})[：:]\s*$/)
    if (
      h &&
      !/时间|地点|薪资|工资|待遇|内容|工作|报名|岗位|日期|地址|要求|联系|备注|性别|年龄|福利|人数|区域|说明|报酬|待遇|工钱|工价|酬劳|日薪|时薪|月薪|薪酬|薪水/.test(
        h[1]
      )
    ) {
      flush()
      sender = h[1]
      continue
    }
    if (line || lines.length) lines.push(line)
  }
  flush()
  return result
}
function markupChats(source: string) {
  const doc = htmlDoc(source)
  const group = textOf(doc.querySelector('.group-name,.chat-name,.chat-title,.room-name,h1,title'))
    .replace(/\s*(?:微信)?(?:群)?聊天记录.*$/, '')
    .slice(0, 80)
  const result: Chat[] = []
  const selector =
    '.message,.msg,.message-item,.chat-item,.record-item,.chat-message,.msg-item,.chat-record,.message-row,.chat-log-item,.msg-box,[data-msgid],dataitem'
  for (const node of Array.from(doc.querySelectorAll(selector))) {
    if (node.querySelector(selector)) continue
    const part = (s: string) => textOf(node.querySelector(s))
    const sender = part(
      '.sender,.sender-name,.nickname,.nick-name,.username,.name,.from,.user-name,.msg-sender,sourcename'
    )
    const sent = parseSent(part('time,.time,.datetime,.timestamp,.date,.msg-time,sourcetime'))
    const raw =
      part('.text,.message-content,.msg-content,.content,.bubble,.chat-content,.msg-text,datadesc,content') ||
      textOf(node)
    if (raw) result.push({ raw, group, sender, sent })
  }
  if (result.length) return result
  return textChats(textOf(doc.body), group)
}
function xmlChats(source: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) return []
  const doc = new DOMParser().parseFromString(source, 'application/xml')
  const group = doc.querySelector('groupname,title,chatname')?.textContent?.split('的聊天记录')[0] || ''
  const out: Chat[] = []
  for (const item of Array.from(doc.querySelectorAll('dataitem,record,message,msg'))) {
    const val = (selector: string) => item.querySelector(selector)?.textContent?.trim() || ''
    const raw = val('datadesc,content,text,msgcontent')
    if (raw)
      out.push({
        raw,
        group,
        sender: val('sourcename,sender,fromname,name'),
        sent: parseSent(val('sourcetime,createtime,time')),
      })
  }
  return out
}
export function readMessages(name: string, text: string): Chat[] {
  if (!text) return []
  if (/\.xml$/i.test(name) || /<recordinfo[\s>]/i.test(text)) {
    const items = xmlChats(text)
    if (items.length) return items
  }
  if (/\.(json|js|jsonl)$/i.test(name) || /^[{[]/.test(text)) {
    try {
      const obj = JSON.parse(text.replace(/^(?:var\s+|const\s+|let\s+)?[\w.$]+\s*=\s*/, '').replace(/;$/, ''))
      return jsonChats(obj)
    } catch {
      if (/\.jsonl$/i.test(name))
        return text.split(/\n/).flatMap((line) => {
          try {
            return jsonChats(JSON.parse(line))
          } catch {
            return []
          }
        })
      if (/\.js$/i.test(name)) return []
    }
  }
  if (/\.html?$/i.test(name) || /<(?:html|body|div|p|article)[\s>]/i.test(text)) return markupChats(text)
  if (/\.csv$/i.test(name)) {
    const [head, ...rows] = text.split(/\r?\n/)
    if (/时间|sender|content/i.test(head))
      return jsonChats(
        rows.map((r) => Object.fromEntries(head.split(',').map((key, i) => [key, r.split(',')[i] || ''])))
      )
  }
  return textChats(text)
}

export function parseDate(input: string, sent: string) {
  const t = chNumber(input).replace(/(?:地址|位置|地点)\s*[:】][^\n]+/g, ''),
    sentDay = sent.slice(0, 10),
    ref = validDay(sentDay) ? sentDay : ''
  const full = t.match(/(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})/)
  const partial = t.match(/(?:^|[^\d])(\d{1,2})月(\d{1,2})[号日]?/)
  const dotted = t.match(/(?:^|[^\d])(\d{1,2})[.\/](\d{1,2})(?:号|日|-\d{1,2}[.\/]\d{1,2}号)/)
  if (!full && !partial && dotted && ref) return parseDate(dotted[1] + '月' + dotted[2] + '日', sent)
  const single = t.match(/(?:^|[^\d.])(\d{1,2})[号日](?!结|薪|常|用|班|工|到|楼|仓|馆|线|门|口|站|路)/)
  if (full) {
    const d = full[1] + '-' + pad(+full[2]) + '-' + pad(+full[3])
    return validDay(d) ? d : ''
  }
  if (!ref) return ''
  const y = +ref.slice(0, 4),
    mn = +ref.slice(5, 7)
  if (partial || single) {
    const m = partial ? +partial[1] : mn,
      d = partial ? +partial[2] : +single![1]
    const day = iso(new Date(y + (mn === 12 && m === 1 ? 1 : 0), m - 1, d, 12))
    if (m < 1 || m > 12 || d < 1 || Number(day.slice(-2)) !== d) return ''
    if (dayDiff(day, ref) < 0 && single && !partial) return ''
    return day
  }
  const rel = t.match(/大后天|后天|明天|明日|明早|明晚|今天|今日|今早|今晚/)
  if (rel) return plus(ref, rel[0] === '大后天' ? 3 : rel[0] === '后天' ? 2 : rel[0].startsWith('明') ? 1 : 0)
  const dow = t.match(/(下|本|这)?(?:周|星期|礼拜)([一二三四五六日天])/)
  if (dow) {
    const delta = weekDayNumber(dow[2]) - weekday(ref)
    return plus(ref, delta + (dow[1] === '下' || (delta < 0 && !dow[1]) ? 7 : 0))
  }
  return ''
}
export function categoryOf(t: string): Job['category'] {
  if (/(?:销售经验|精通收银|促销员|售货)/.test(t)) return '商场导购'
  if (/(?:花店|门店|书店|便利店|店内)(?:招聘|招|兼职|临时)?(?:协助|帮工|店员|收银|营业员)/.test(t))
    return '门店协助'
  if (/仓库|云仓|分拣|上架|拣货|打包|装卸|理货/.test(t)) return '仓库分拣'
  if (/餐厅|服务员|传菜|厨|咖啡|奶茶|洗碗|后厨|餐饮/.test(t)) return '餐饮服务'
  if (/线上|远程|在家|居家|发视频|多账号|评论.*条/.test(t.replace(/线上(?:培训|报名|面试|会议|沟通)/g, '')))
    return '线上兼职'
  if (/老师|家教|助教|辅导/.test(t)) return '家教助教'
  if (/跑腿|配送|外卖|骑手/.test(t)) return '配送跑腿'
  if (/商场|导购|营业员|促销|拉新|推广|地推|传单/.test(t)) return '商场导购'
  if (/展会|活动|协助|展览|礼仪|协管|安保|引导|检票|签到|会展|展台|充场/.test(t)) return '展会活动'
  return '其他'
}
const locationLine =
  /(?:工作(?:地址|地点|位置)|地址|上班地点|工作场地|工作地|上班地址|集合地点|地点|位置|场地)\s*[】\]:：\s]+([^\n【;；]{2,72})/
const titleLine = /(?:工作岗位|招聘岗位|岗位名称|岗位|职位|工种)[】:\s]+([^\n【;；]{2,30})/
const titleRex =
  /(?:湘湖)?山姆云仓|仓库分拣员|(?:午场|晚场|展会|会场|活动|餐厅|酒店|奶茶店|超市|大型超市)?(?:检票员|签到员|引导员|服务员|收银员|礼仪|安保|协助|分拣员|营业员|促销员|传菜员|理货员|店员|兼职老师|家教|助教|配送员|导购员|地推员|保安|客服|收银|摄影师|志愿者|发传单|打包员|分拣|拣货|打包|拉新)/
function jobTitle(t: string) {
  const explicit = t.match(titleLine)?.[1]
  if (explicit) return explicit.split(/[,，。(【]/)[0].trim()
  if (/理货|理理货/.test(t) && /收银|销售/.test(t)) return '销售理货员'
  const named = t.match(/(?:花店|酒店|展会|门店|卖场|会场|商场)(?:协助|店员|促销|签到员|引导员)/)?.[0]
  if (named) return named
  if (/电商/.test(t) && /打包/.test(t) && !/山姆云仓/.test(t)) return '电商打包员'
  const title = t.match(titleRex)?.[0]
  if (title) return title
  const line =
    t
      .split('\n')
      .find(
        (l) =>
          l.length > 1 && !/^[【\[]?(?:工资|时间|地址|薪资|工作时间|年龄|地点|岗位要求|报名|待遇)/.test(l)
      ) || ''
  const cleanTitle = line
    .replace(
      /(?:20\d\d年)?\d{1,2}月\d{1,2}[号日]?|\d{1,2}[号日]|需要\s*\d+\s*个?|明天|急招|兼职|招聘|招募|日结|招/g,
      ''
    )
    .replace(/^[\s,，:]+|[\s,，:]+$/g, '')
    .split(/\s*\d{1,2}[:.点]/)[0]
    .trim()
    .slice(0, 20)
  return /^(女生|男生|女|男|人员|兼职|)$/.test(cleanTitle)
    ? (t.match(locationLine)?.[1] || '临时兼职').slice(0, 20)
    : cleanTitle
}
function settle(t: string): Settlement {
  if (
    /(?:次日|第二天|隔天|翌日)\s*(?:结|发|付|到[账帐]|打款|转[账帐]|到账)|(?:结算|工资|日结|薪资)(?:时间)?[:\s(]*次日/.test(
      t
    )
  )
    return '次日到账'
  if (/当天(?:结|发|到)|下班(?:结|发)|现结|当日(?:结|到)/.test(t)) return '当天到账'
  if (/日结|一日一结|每日结/.test(t)) return '日结'
  if (/周结|每周结|星期结/.test(t)) return '周结'
  if (/月结|月薪/.test(t)) return '月结'
  if (/完工结|做完结|结束结/.test(t)) return '完工结'
  return '未注明'
}
function splitPosts(text: string) {
  const pieces: string[] = []
  let piece = ''
  for (const line of text.replace(/\r/g, '').split(/\n/)) {
    const head =
      /^\s*(?:[①②③④⑤⑥⑦⑧⑨]|[一二三四五六七八九1-9][、.．]\s*[\u4e00-\u9fa5]|[-=━]{3,}|[【\[]?(?:岗位|招聘岗位)[一二三四五六1-6:：】]|招聘|急招|另招|再招|明天.+招|\d{1,2}月\d{1,2}[号日].*招|招\d{1,2}月)/.test(
        line
      )
    const isBreak = /^\s*[-=━]{3,}\s*$/.test(line)
    if (
      (head || (!piece.trimEnd().endsWith(':') && piece.endsWith('\n\n') && line.trim())) &&
      /工资|薪|日结|\d\s*元|\d\s*\/\s*(时|天)/.test(piece) &&
      parseTimeRange(piece) &&
      (isBreak || head || /招|兼职|工作时间/.test(line))
    ) {
      pieces.push(piece.trim())
      piece = ''
    }
    if (!isBreak) piece += line + '\n'
  }
  if (piece.trim()) pieces.push(piece.trim())
  return pieces
}
function genderRule(t: string): Job['sex'] {
  // An availability update overrides an earlier general description.
  // "女生满18岁" is an age requirement, while "女生已满" closes the slot.
  const clean = t.replace(/不限/g, ' ')
  const onlyMale =
    /(?:只要|只招|只限|仅限|仅招|限招?)\s*男|(?:不要|不收|不招|谢绝)\s*女|女(?:生|工|士)?\s*(?:名额)?(?:已|已经|都)?(?:招)?满(?!\s*(?:\d{1,2}|[一二三四五六七八九十]{1,3})\s*周?岁)/.test(
      clean
    )
  const onlyFemale =
    /(?:只要|只招|只限|仅限|仅招|限招?)\s*女|(?:不要|不收|不招|谢绝)\s*男|男(?:生|工|士)?\s*(?:名额)?(?:已|已经|都)?(?:招)?满(?!\s*(?:\d{1,2}|[一二三四五六七八九十]{1,3})\s*周?岁)/.test(
      clean
    )
  if (onlyMale && onlyFemale) return '未注明'
  if (onlyMale) return '男'
  if (onlyFemale) return '女'
  const preferred = t.match(/([男女])(?:生|士|性|工)?\s*优先|优先(?:考虑|招聘|招|要)?\s*([男女])/)
  if (preferred) return (preferred[1] || preferred[2]) === '女' ? '女生优先' : '男生优先'
  if (/男女|性别不限|不限性别|不限男女/.test(t)) return '不限'
  const female = /女(?:生|孩|士|性|工|的|[ ,，\d])|招女|女$/.test(t)
  const male = /男(?:生|孩|士|性|工|的|[ ,，\d])|招男|男$/.test(t)
  return female && male ? '不限' : female ? '女' : male ? '男' : '未注明'
}
function interpret(chat: Chat, part: string): Job | null {
  const t = chNumber(part)
    .replace(/[ \t]+/g, ' ')
    .replace(/\r/g, '')
    .replace(/(\d):\s*\n\s*(\d)/g, '$1:$2')
  const { times, text: shiftText, slotCount, invalidBreak, gap } = readShift(t)
  const pay = wage(t),
    day = parseDate(t, chat.sent)
  const sign = /招|兼职|薪|工资|工价|上班|日结|元\/|\/时|时薪|待遇|报名|工作时间/.test(t)
  if (
    (!sign && !(times && pay.amount != null)) ||
    (!times && !pay.amount && !/招聘|急招|报名|工作内容|岗位要求/.test(t)) ||
    (/求职|求兼职|有活吗|谁有兼职|求工作/.test(t) && !times)
  )
    return null
  const category = categoryOf(t)
  const rawPlace = (t.match(locationLine)?.[1] || '')
    .split(/\s*(?:报名|工作时间|工资|薪资|联系人|要求[:：]|电话[:：])/)[0]
    .trim()
  const place = /^(如下图|如图|见图|看图|图片|群内|图中|另发|如下|待定|私聊|详聊)/.test(rawPlace)
    ? ''
    : rawPlace
  const age =
    t.match(/(\d{2})\s*[-到]+\s*(\d{2})\s*(?:周)?岁/) ||
    t.match(/年龄(?:要求|限制)?[:】\s]*(\d{2})\s*[-到]+\s*(\d{2})(?!\d)/)
  const low =
      age?.[1] ||
      t.match(/(\d{2})\s*周?岁(?:及)?以上/)?.[1] ||
      t.match(/(?:年满|满|至少|不低于)\s*(\d{2})\s*周?岁/)?.[1],
    high =
      age?.[2] ||
      t.match(/(\d{2})\s*周?岁(?:及)?以[内下]/)?.[1] ||
      t.match(/(?:不超过|至多|不高于)\s*(\d{2})\s*周?岁/)?.[1]
  const deposit = t.match(/(?:押金|压金|押款|[押压鸭鸦]|🦆)\s*[:¥]?\s*(\d+(?:\.\d+)?)/)?.[1]
  const sex = genderRule(t)
  let minDays = +(
    t.match(/(?:最少|至少|连做|连续做?|起做|需要做|做满|做)\s*(\d{1,2})\s*天/)?.[1] ||
    t.match(/(\d{1,2})\s*天起(?:做|步)?/)?.[1] ||
    1
  )
  const review: string[] = [],
    notes: string[] = []
  const series = t.match(/(\d{1,2})[.月/](\d{1,2})[号日]?\s*-+\s*(\d{1,2})[.月/](\d{1,2})[号日]?/)
  const train = t.match(/培训(?:期)?(?:薪资|工资)\s*[:】]?\s*(\d+(?:\.\d+)?)/)
  const trainingPay = train ? +train[1] : undefined
  const firstDays = t.match(/前\s*(\d{1,2})\s*天(?:为|是)?(?:岗前)?培训/)
  let trainingDays = firstDays && train ? +firstDays[1] : undefined
  if (series && day && /必须连做|需要连做|全程|连续|连做|连上/.test(t)) {
    const until = parseDate(series[3] + '月' + series[4] + '日', day)
    const length = until ? dayDiff(until, day) + 1 : 0
    if (length > 1 && length <= 90) minDays = length
    review.push('核对连做日期')
    const span = t.match(
      /\d{1,2}[.月/]\d{1,2}[号日]?\s*-+\s*(\d{1,2})[.月/](\d{1,2})[号日]?(?:为|是)?(?:进场|培训)/
    )
    if (span && train) {
      const last = parseDate(span[1] + '月' + span[2] + '日', day)
      if (last && dayDiff(last, day) >= 0) trainingDays = dayDiff(last, day) + 1
    }
  }
  if (train) {
    review.push('分阶段工资')
    notes.push(
      '培训期 ' +
        (trainingDays ? trainingDays + ' 天，' : '') +
        '每天 ' +
        trainingPay +
        ' 元，请核对常规班次时间和薪资。'
    )
  }
  const insurance = t.match(
    /保险(?:费)?(?:每班)?[扣: ]*(\d+(?:\.\d+)?)\s*(?:元)?(?:\/班|\/天|每班|一天|每日|每天)?/
  )
  const deduction = insurance ? +insurance[1] : undefined
  if (insurance) notes.push('每班保险扣费 ' + deduction + ' 元，请核对。')
  const overtime = t.match(/(?:最晚|加班(?:最晚)?)(?:加班)?\s*(?:[-至到])?\s*(\d{1,2})(?:点|:(\d{2}))/)
  const overtimeEnd =
    overtime && +overtime[1] <= 24 && +(overtime[2] || 0) < 60
      ? pad(+overtime[1] % 24) + ':' + (overtime[2] || '00')
      : undefined
  // Strip the exact same optional break from the regular shift that the
  // overtime switch adds back. Adverbs like “晚上” may precede the break.
  const extra = shiftText.match(
    /加班[^，,。\n；;]{0,8}?(?:休息|餐休|吃饭|用餐|休)\s*(?:扣|另扣)?\s*(半|\d+(?:\.\d+)?)\s*个?\s*(小时|h|分钟|分)/i
  )
  const overtimeRest = extra
    ? Math.round((extra[1] === '半' ? 0.5 : +extra[1]) * (extra[2].startsWith('分') ? 1 : 60))
    : undefined
  if (overtimeEnd) {
    notes.push('可能加班至 ' + overtimeEnd + (extra ? '，另休息 ' + overtimeRest + ' 分钟' : '') + '。')
    review.push('加班时间待确认')
  }
  const pre = t.match(/(\d{1,2})[日号]\s*(\d{1,2})[.:](\d{2})点?.{0,16}培训/)
  if (pre) {
    notes.push(pre[1] + ' 日 ' + pad(+pre[2]) + ':' + pre[3] + ' 另有培训，请在日程中单独安排。')
    review.push('另有岗前培训')
  }
  if (!place && rawPlace) notes.push('地点原文为“' + rawPlace.slice(0, 20) + '”，需要另行补充地址。')
  if (/收押金|交押金/.test(t) && !deposit) notes.push('原文提及押金，金额未注明。')
  if (!day) review.push('日期待确认')
  if (!times) {
    review.push('时间待确认')
    const hours = t.match(
      /(?:工作时间|工作时长|每天工作|每日工作|上班时间|每班|工时)\s*[:】约]?\s*(\d{1,2}(?:\.\d+)?)\s*小时/
    )
    if (hours && +hours[1] > 0 && +hours[1] <= 24)
      notes.push('原文写了工作 ' + hours[1] + ' 小时，请核对起止时间和休息安排。')
  }
  if (!place && category !== '线上兼职') review.push('地点待确认')
  if (place && /(?:大学|学院)(?:校内)?$/.test(place) && !/校区/.test(place)) review.push('未注明具体校区')
  if (pay.amount == null || pay.ambiguous) review.push('薪资待确认')
  if (/不要本校|非本校|非在校|不招学生|不要学生|谢绝学生|限本校/.test(t)) review.push('学生身份要求')
  if (pay.periodOnly) notes.push('原文只给出' + pay.periodOnly + '，请核对当天能拿到的工资。')
  if (invalidBreak) review.push('核对休息时长')
  const rest = breakTime(extra ? shiftText.replace(extra[0], '') : shiftText, times, review, notes, gap)
  if (/(?:\d+[,、]\d+[日号]|\d+号?-+\d+号|早晚班|多个班次|二选一|任选班次)/.test(t))
    review.push('核对日期或班次')
  if (slotCount > 1) {
    review.push('核对多个时段')
    notes.push(
      gap != null
        ? '按两段都上班估算，请核对起止时间和中间不计薪的分钟数。'
        : '原文中有多个时间段，请核对班次。如需分段工作，填写最早上班和最晚下班时间，并核对中间不计薪的分钟数。'
    )
  }
  const sourceId = shortKey([chat.sender, chat.group, chat.sent, part].join('|'))
  const job: Job = {
    ...blankJob(day),
    ...chat,
    sourceId,
    title: jobTitle(t),
    place: blankPlace(place || (category === '线上兼职' ? '线上' : '')),
    desc: part,
    category,
    sex,
    minAge: low ? +low : undefined,
    maxAge: high ? +high : undefined,
    deposit: deposit ? +deposit : /无押金|不收押金|免押/.test(t) ? 0 : undefined,
    meal: /不包(?:吃|餐|饭)|餐自理|不提供餐/.test(t)
      ? '不包餐'
      : /包(?:吃|餐|饭|午餐)|供餐|提供(?:工作餐|餐)/.test(t)
        ? '包餐'
        : '未注明',
    amount: pay.amount,
    amountMax: pay.amountMax,
    minimumPay: pay.minimumPay,
    unit: pay.unit,
    settlement: settle(t),
    start: times?.start || '',
    end: times?.end || '',
    minDays,
    long: /长期工|长期做|长期稳定|长期兼职/.test(t) && !/非长期|无需长期|不要长期/.test(t),
    rest,
    review,
    trainingDays,
    trainingPay,
    deduction,
    overtimeEnd,
    regularEnd: overtimeEnd ? times?.end : undefined,
    overtimeRest,
    notes,
  }
  const err = jobError(job)
  if (err && !review.length) review.push(err)
  return job
}
// Use the same parser, source IDs, limits and ordering for interactive imports
// and for synchronous consumers. A single chat can contain several offers.
function addMessage(jobs: Job[], message: Chat) {
  const before = jobs.length
  if (message.raw.length <= 60000) {
    for (const part of splitPosts(message.raw)) {
      const job = interpret(message, part)
      if (job) jobs.push(job)
      if (jobs.length > 1500) throw new Error('兼职超过 1500 条，请分批导入')
    }
  }
  return jobs.length === before ? 1 : 0
}

export function parseChats(messages: Chat[]) {
  const jobs: Job[] = []
  let skipped = 0
  for (const message of messages) skipped += addMessage(jobs, message)
  return { jobs, skipped }
}

export function parseZip(data: Uint8Array) {
  const messages = extractChat(data).flatMap((e) => readMessages(e.name, e.text))
  return { ...parseChats(messages), count: messages.length }
}

// Timers also work when Android is resuming the activity after sharing a ZIP.
// A frame callback alone can remain pending while the WebView is still hidden.
const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
export async function parseZipAsync(data: Uint8Array, pause = nextTurn) {
  await pause()
  const jobs: Job[] = []
  let skipped = 0,
    count = 0,
    sincePause = 0
  let deadline = performance.now() + 12
  for (const file of extractChat(data)) {
    const messages = readMessages(file.name, file.text)
    for (const message of messages) {
      if (sincePause >= 32 || performance.now() >= deadline) {
        await pause()
        sincePause = 0
        deadline = performance.now() + 12
      }
      skipped += addMessage(jobs, message)
      count++
      sincePause++
    }
  }
  return { jobs, skipped, count }
}
