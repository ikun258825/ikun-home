import { strToU8, zipSync } from 'fflate'
import { writeFileSync, mkdirSync } from 'node:fs'
import { today } from '../src/domain'
mkdirSync('examples', { recursive: true })
const date = today().replace('-', '年').replace('-', '月') + '日'
const rows = [
  ['仓库拣货员', '08:00-18:00，午休扣1小时', '时薪💰22，押金20元，保险扣3.5元/天', '示例配送站'],
  ['展会引导员', '09:30-17:30', '工资180包餐，下班发放', '示例会展馆'],
  ['门店理货员', '早八晚五', '工价18块钱一小时', '示例商场'],
  ['图书整理员', '09:00-17:00', '时薪18～22元，另有餐补15元', '示例图书馆'],
  ['通宵盘点员', '21:30-次日03:00', '22r/h，次日到账', '示例便利店'],
  ['午场检票员', '11:30-14:00', '100元/场', '示例剧院'],
]
const messages = rows.map(([title, when, fee, where], i) =>
  [
    '    ·示例发布人' + (i + 1),
    '    ' + date + ' 07:10',
    '    今天招' + title,
    '    工作时间：' + when,
    '    ' + fee,
    '    工作地点：' + where,
  ].join('\n')
)
const text = ['·[聊天记录]', ...messages].join('\n\n')
writeFileSync('examples/薪资示例.zip', zipSync({ '聊天记录.txt': strToU8(text) }))
