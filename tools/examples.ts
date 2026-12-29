import { strToU8, zipSync } from 'fflate'
import { utils, write } from '@e965/xlsx'
import { writeFileSync, mkdirSync } from 'node:fs'
import { today } from '../src/domain'
import './wage-examples'
mkdirSync('examples', { recursive: true })
const d = today()
const post = (name: string, msg: string) =>
  '    ·' + name + '\n    ' + d.replace('-', '年').replace('-', '月') + '日 12:30\n    ' + msg + '\n'
const warehouse = (n: number) =>
  '明天招聘仓库分拣员日结\n    工作时间：08:00-21:30，休息扣1小时\n    薪资待遇：' +
  n +
  '元/时 次日到账\n    地点：示例仓储园A区'
const messages = [
  post('示例甲', warehouse(20)),
  post('示例乙', warehouse(19)),
  post(
    '示例丙',
    '明天招展会签到员\n    时间：09:30-17:30\n    日薪：130元/天 包餐 当天到账\n    地址：示例会展中心'
  ),
  post('示例丁', '明天招聘花店协助 9.00-21.00 工资160/天 地点：如下图 报名🦆20'),
  post('示例乙', '收到，谢谢'),
]
writeFileSync(
  'examples/微信格式示例.zip',
  zipSync({ '聊天记录.txt': strToU8('·[聊天记录]\n\n' + messages.join('\n')) })
)
const book = utils.book_new()
const rows = [
  ['课程名称', '星期', '节次', '周次', '教室'],
  ['高等数学', '星期一', '1-2', '1-16周', '教学楼 A201'],
  ['大学英语', '星期一', '3-4', '1-16周(双)', '教学楼 B302'],
  ['大学体育', '星期三', '5-6', '1-16周(单)', '田径场'],
  ['程序设计', '星期四', '1-2', '3-14周', '实验楼 C102'],
]
utils.book_append_sheet(book, utils.aoa_to_sheet(rows), '示例学期')
writeFileSync('examples/课表模板.xlsx', write(book, { type: 'buffer', bookType: 'xlsx' }))
