import { Job, blankStore, blankJob, blankPlace, id, monday, plus, weekNo, weekday } from './domain'
import { originKey, makeBookings } from './engine'

export function exampleData(day: string) {
  const s = blankStore(day),
    p = s.prefs,
    next = plus(day, 1)
  p.origin = p.school = blankPlace('示例学校')
  p.firstMonday = plus(monday(next), -13 * 7)
  p.campus = '示例学校'
  p.term = '演示学期'
  p.keywords = ['拉新', '电话销售']
  const w = weekNo(next, p),
    from = originKey(p)
  function example(
    title: string,
    site: string,
    start: string,
    end: string,
    amount: number,
    km: number,
    trip: number,
    fee: number,
    extra: Partial<Job> = {}
  ): Job {
    const j: Job = {
      ...blankJob(day),
      title,
      place: blankPlace(site),
      start,
      end,
      amount,
      unit: '天',
      category: '展会活动',
      sex: '不限',
      sender: '小林',
      group: '杭州兼职群 · 示例',
      sent: plus(day, -1) + ' 18:30',
      settlement: '当天到账',
      route: {
        km,
        mode: p.mode,
        out: trip,
        back: trip,
        outFee: fee,
        backFee: fee,
        origin: from,
        source: '示例',
        outLine: fee ? '地铁＋步行' : '步行',
        backLine: fee ? '地铁＋步行' : '步行',
      },
      ...extra,
    }
    j.raw = [
      j.day + ' 招' + title,
      j.desc,
      '工作时间 ' + start + '–' + end,
      amount + ' 元/' + j.unit + '，' + j.settlement,
      '地址 ' + site,
    ]
      .filter(Boolean)
      .join('\n')
    return j
  }
  const warehouse = (amount: number, sender: string) =>
    example('湘湖山姆云仓', '萧山区湘湖电商园', '08:00', '21:30', amount, 4.2, 50, 4, {
      category: '仓库分拣',
      unit: '时',
      minAge: 20,
      maxAge: 45,
      sex: '女',
      settlement: '次日到账',
      meal: '不包餐',
      sender,
      desc: '日用品打包、拣货、补货上架。女生 20–45 岁，休息 1 小时不计薪，不包吃。',
      rest: 60,
    })
  s.jobs = [
    warehouse(20, '小林'),
    warehouse(19, '小周'),
    example('展会签到员', '杭州国际博览中心', '09:30', '17:30', 130, 1.3, 20, 0, {
      meal: '包餐',
      sender: '小陈',
      desc: '负责入口签到、核对名单、引导参展人员。包午餐，需提前联系。',
    }),
    example('午场检票员', '文化剧场', '11:30', '14:30', 90, 1.3, 20, 0, {
      day: next,
      desc: '午场检票，协助观众入场。',
    }),
    example('餐厅服务员', '大学城餐厅', '12:00', '15:00', 70, 0.8, 15, 0, {
      day: next,
      category: '餐饮服务',
      meal: '包餐',
      desc: '午餐高峰服务，包餐。',
    }),
    example('晚场引导员', '文化剧场', '18:00', '21:00', 90, 1.3, 20, 0, {
      day: next,
      desc: '晚场剧场服务。',
    }),
  ]
  s.bookings = makeBookings(s.jobs[5], p)
  s.courses = [
    ['高等数学', '08:00', '09:40', '教学楼 A201'],
    ['大学英语', '10:00', '11:40', '教学楼 B302'],
  ].map(([title, start, end, room], i) => ({
    id: id(),
    title,
    start,
    end,
    room,
    day: plus(p.firstMonday, weekday(next) - 1),
    weeks: Array.from({ length: 16 }, (_, k) => k + 1).filter((k) => !i || k % 2 === w % 2),
    overrides: {},
  }))
  s.activities = [
    { id: id(), title: '学院讲座', room: '报告厅', day: next, start: '15:40', end: '17:20', hard: true },
  ]
  return s
}
