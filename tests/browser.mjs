import { strToU8, zipSync } from 'fflate'
import { setup } from './uiHelpers.mjs'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
const { create, close } = await setup()
async function check(title, fn) {
  const h = await create()
  try {
    await fn(h)
    console.log('✓', title)
  } catch (e) {
    console.error((await h.active().innerText()).slice(0, 620))
    throw e
  } finally {
    await h.page.close()
  }
}
const chat = resolve('examples/微信格式示例.zip'),
  timetable = resolve('examples/课表模板.xlsx')
const upload = (page, path) => page.locator('input[aria-label="选择聊天记录 ZIP"]').setInputFiles(path)
const reload = async (page) => {
  await page.waitForTimeout(150)
  await page.reload()
  await page.locator('.top h1').waitFor()
}
try {
  await check(
    '报价切换、原文、时薪、确认上班及释放占用',
    async ({ page, click, text, expectText, screen, back, active }) => {
      await screen('01-start')
      await click('体验示例')
      await expectText('¥250')
      const tiles = active().locator('.tile-hit')
      assert.deepEqual(await tiles.locator('.tile-salary').allTextContents(), ['¥250', '¥130'])
      assert.deepEqual(await tiles.locator('.tile-duration').allTextContents(), ['13小时30分', '8小时'])
      assert.deepEqual(await tiles.locator('.tile-time').allTextContents(), ['08:00–21:30', '09:30–17:30'])
      assert.deepEqual(await tiles.locator('.tile-distance').allTextContents(), ['4.2 km', '1.3 km'])
      assert.doesNotMatch(
        await active().locator('.jobs').innerText(),
        /分拣|签到员|云仓|餐|押金|时薪|核算|待补充|报价|次日到账|日结/
      )
      await screen('02-list')
      await tiles.first().click()
      await screen('03-detail')
      await active().locator('.quote').click()
      await expectText('15.96')
      await expectText('15 小时 10 分钟')
      await screen('04-pay')
      await click('知道了')
      await click('这家已满')
      await expectText('小周')
      await screen('05-alternative')
      await click('标记并切换')
      await expectText('¥237.5')
      await active().locator('.quote').click()
      await expectText('15.13')
      await click('知道了')
      await text('招聘原文')
      await expectText('小周')
      await expectText('19 元/时')
      await back()
      await click('确认上班')
      await screen('18-booking')
      await click('加入日程')
      await expectText('已确认')
      await text('湘湖山姆云仓')
      await click('取消占用')
      await click('确认释放')
      await active().locator('nav').getByText('找兼职').click()
      await expectText('¥237.5')
      await click('退出示例')
      await expectText('体验示例')
      await reload(page)
      await expectText('体验示例')
    }
  )
  await check('筛选、冲突分段和课程调整', async ({ click, text, expectText, screen, active, back }) => {
    await click('体验示例')
    await click('筛选')
    await screen('06-filters')
    await click('3 km')
    await click('日结')
    await click('查看 1 份兼职')
    await active()
      .getByRole('button', { name: /展会签到员/ })
      .waitFor()
    assert.equal(await active().locator('.job-tile').count(), 1)
    await text('已应用筛选')
    await click('有兼职的日期')
    await active().locator('.row').nth(1).click()
    await active().getByRole('button', { name: '与大学英语重叠 30 分钟' }).waitFor()
    await screen('07-conflict-list')
    await click('与大学英语重叠 30 分钟')
    await expectText('去程占用 20 分钟')
    await expectText('上班占用 10 分钟')
    await screen('08-conflict')
    await click('查看日程')
    await expectText('学院讲座')
    await screen('09-agenda')
    await text('大学英语')
    await expectText('只改这次')
    await screen('10-course')
    await back()
    await click('偏好')
    await screen('11-preferences')
    await text('年龄和性别')
    await active().getByLabel('年龄（选填）').fill('18')
    await click('男')
    await click('保存')
    await expectText('18 岁')
  })
  await check(
    '没有路线时，默认按总薪资筛选，切换招聘或实际时薪后可重置',
    async ({ page, active, click, expectText, screen, text }) => {
      await upload(page, chat)
      await click('导入 2 份兼职')
      await click('筛选')
      await active().getByLabel('最低总薪资').fill('200')
      await expectText('查看 1 份兼职')
      await click('切换薪资类型，当前为总薪资')
      await click('实际时薪', false)
      await active().getByLabel('最低时薪').fill('20')
      await expectText('查看 0 份兼职')
      await click('切换薪资类型，当前为实际时薪')
      await screen('19-salary-options')
      await click('招聘时薪', false)
      assert.equal(await active().getByLabel('最低时薪').inputValue(), '')
      await active().getByLabel('最低时薪').fill('20')
      await click('查看 1 份兼职')
      assert.equal(await active().locator('.job-tile').count(), 1)
      await expectText('08:00')
      await click('筛选')
      await click('切换薪资类型，当前为招聘时薪')
      await click('总薪资', false)
      await active().getByLabel('最高总薪资').fill('150')
      await click('查看 1 份兼职')
      await active()
        .getByRole('button', { name: /展会签到员/ })
        .waitFor()
      assert.equal(await active().locator('.job-tile').count(), 1)
      await text('已应用筛选')
      await expectText('08:00')
      assert.equal(await active().locator('.job-tile').count(), 2)
    }
  )
  await check(
    '微信 ZIP、合并报价、核对、手工路线和重新导入',
    async ({ page, active, click, text, expectText, screen, back }) => {
      await upload(page, chat)
      await expectText('本机解析完成')
      await expectText('共读取 5 条消息')
      await screen('12-import')
      assert.equal(await active().locator('.check-outer').count(), 2)
      await text('选择文字交给 AI')
      assert.equal(await active().locator('button.primary').last().isDisabled(), true)
      await back()
      await click('导入 2 份兼职')
      await expectText('1 条招聘待确认')
      await active().locator('.tile-hit').filter({ hasText: '08:00' }).click()
      await click('补充路线')
      await active().getByLabel('去程分钟').fill('50')
      await active().getByLabel('去程车费（元）').fill('4')
      await click('返程与去程相同')
      await screen('13-route')
      await click('保存路线')
      await active().locator('.quote').click()
      await expectText('15.96')
      await click('知道了')
      await back()
      await upload(page, chat)
      await expectText('本机解析完成')
      assert.equal(await active().locator('.check-outer').count(), 0)
      await back()
      await reload(page)
      await expectText('1 条招聘待确认')
      await click('有兼职的日期')
      await active().locator('.row').first().click()
      await expectText('¥250')
      await active().locator('.tile-hit').first().click()
      await active().locator('.quote').click()
      await expectText('15.96')
      await click('知道了')
      await back()
      await text('1 条招聘待确认')
      await active().locator('.item-edit').first().click()
      await active().getByLabel('工作地址').fill('示例花卉市场')
      await click('确认信息无误')
      await click('导入 1 份兼职')
      await expectText('¥160')
      await active().locator('.tile-hit').filter({ hasText: '¥160' }).click()
      await expectText('押金')
      await expectText('¥20')
      await back()
      assert.equal(await active().locator('.job-tile').count(), 3)
    }
  )
  await check(
    '浙工大课表模板、学期替换和临时活动',
    async ({ page, active, click, text, expectText, screen, back }) => {
      await click('日程')
      await click('活动')
      await active().getByLabel('活动名称').fill('临时答辩')
      await text('不可占用')
      await click('保存活动')
      await expectText('临时答辩')
      await click('导入课表')
      await expectText('浙江工业大学')
      await screen('14-school')
      await active().locator('input[type=file]').setInputFiles(timetable)
      await expectText('大学英语')
      await screen('15-timetable')
      await click('确认导入 4 项')
      await expectText('本学期课程')
      await reload(page)
      await click('日程')
      await expectText('临时答辩')
      await click('导入课表')
      await active().locator('input[type=file]').setInputFiles(timetable)
      await click('确认导入 4 项')
      await click('替换课表')
      await expectText('本学期课程')
      await click('本学期课程')
      await expectText('程序设计')
      await back()
    }
  )
  await check('文件损坏时保留已有数据', async ({ page, click, expectText, back }) => {
    await upload(page, { name: 'bad.zip', mimeType: 'application/zip', buffer: Buffer.from('bad-data') })
    await expectText('没有识别到可用的岗位')
    await back()
    await click('体验示例')
    await expectText('¥250')
  })
  await check(
    '手动坐标、距离筛选和同地点的备选报价',
    async ({ page, click, active, expectText, text, back, screen }) => {
      await upload(page, chat)
      await click('导入 2 份兼职')
      await text('2 个工作地点待定位')
      await text('从哪里出发')
      await text('其他地点')
      const point = async (lon, lat) => {
        await text('手动填写坐标')
        await active().getByLabel('经度（高德坐标）').fill(lon)
        await active().getByLabel('纬度').fill(lat)
        await click('确认地点')
      }
      await active().getByLabel('详细地址或地标').fill('示例出发点')
      await point('120.0', '30.0')
      await expectText('示例出发点')
      await click('手动定位')
      await point('120.0', '30.01')
      await expectText('直线 1.1 km')
      await screen('16-locations')
      await click('保存 1 个地点')
      await expectText('1.1 km')
      await click('筛选')
      await click('3 km')
      await click('查看 1 份兼职')
      await active().locator('.tile-hit').click()
      await click('这家已满')
      await click('标记并切换')
      await expectText('¥19/时')
      await expectText('直线 1.1 km')
      await back()
    }
  )
  await check('关键词持续生效、重置筛选和个人资料', async ({ page, active, click, text, expectText }) => {
    await upload(page, chat)
    await click('导入 2 份兼职')
    await click('偏好')
    await text('屏蔽关键词')
    await active().getByLabel('关键词', { exact: true }).fill('分拣')
    await click('保存偏好')
    await reload(page)
    await click('有兼职的日期')
    await active().locator('.row').first().click()
    await active()
      .getByRole('button', { name: /展会签到员/ })
      .waitFor()
    assert.equal(await active().locator('.job-tile').count(), 1)
    await click('筛选')
    await click('月结')
    await click('查看 0 份兼职')
    await click('重置筛选')
    assert.equal(await active().locator('.job-tile').count(), 1)
  })
  await check(
    '本地模拟安卓接口，核对分享、AI 发送范围和批量地点',
    async ({ page, click, active, text, expectText, back, screen }) => {
      // These fixtures exercise the JS bridge only. They never contact external servers.
      await page.addInitScript(() => {
        window.calls = []
        window.LocalAndroid = {
          submit(key, op, json) {
            const v = JSON.parse(json)
            window.calls.push({ op, v })
            let value = true
            if (op === 'secrets') value = { ai: true, map: false }
            if (op === 'geocode')
              value = [
                { name: '测试园区西门', address: '示例路 1 号', lon: 120.001, lat: 30.001 },
                { name: '测试园区东门', address: '示例路 3 号', lon: 120.02, lat: 30.002 },
              ]
            if (op === 'locate') value = { lon: 120, lat: 30, accuracy: 22 }
            if (op === 'ai')
              value = {
                choices: [
                  {
                    message: {
                      content: JSON.stringify([
                        { title: '调整后的测试岗位', start: '99:00', amount: 200, sender: '不可更改' },
                      ]),
                    },
                  },
                ],
              }
            if (op === 'portal')
              value =
                '<table><tr><th>节次</th><th>周一</th><th>周二</th></tr><tr><td>1-2节</td><td>模拟课程<br/>(1-2节)1-16周<br/>教室：阶梯教室</td><td></td></tr></table>'
            queueMicrotask(() => window.nativeAnswer({ key, value }))
          },
        }
      })
      await page.route('**/inbox/fixture', (r) => r.fulfill({ path: chat, contentType: 'application/zip' }))
      await reload(page)
      await page.evaluate(() => window.receiveAndroidFiles([{ name: '文件.zip', bytes: 0, id: 'fixture' }]))
      await expectText('本机解析完成')
      const calls = async (op) =>
        page.evaluate((op) => window.calls.filter((c) => c.op === op).map((c) => c.v), op)
      assert.deepEqual(await calls('geocode'), [])
      assert.deepEqual(await calls('ai'), [])
      await text('选择文字交给 AI')
      await click('编辑片段')
      await active().getByLabel('发送文字').fill('只提交这段示例')
      await active().locator('.snippet').first().locator('button').first().click()
      assert.deepEqual(await calls('ai'), [])
      await click('发送给 AI（1）')
      await expectText('调整后的测试岗位')
      const payload = await calls('ai')
      assert.equal(payload.length, 1)
      assert.deepEqual(JSON.parse(payload[0].body.messages[1].content), ['只提交这段示例'])
      assert.ok(!JSON.stringify(payload).includes('示例甲'))
      await click('取消')
      await click('导入 2 份兼职')
      await text('核对距离')
      await text('从哪里出发')
      await text('使用当前位置')
      await click('设为出发点')
      await click('全选')
      assert.deepEqual(await calls('geocode'), [])
      await click('查找 2 个地址')
      await expectText('测试园区西门')
      await active().getByText('测试园区东门', { exact: false }).nth(1).waitFor()
      const geo = await calls('geocode')
      assert.deepEqual(
        geo.map((x) => x.place),
        ['杭州示例仓储园A区', '杭州示例会展中心']
      )
      assert.ok(geo.every((x) => Object.keys(x).length === 1))
      assert.equal(await active().locator('.btn.primary').isDisabled(), true)
      await text('测试园区西门')
      await screen('17-find')
      await click('保存 1 个地点')
      await expectText('1 个工作地点待定位')
      await click('日程')
      await click('导入课表')
      await click('打开学校官网')
      await expectText('模拟课程')
      assert.equal((await calls('portal')).length, 1)
      await click('确认导入 1 项')
      await click('本学期课程')
      await expectText('模拟课程')
      await back()
    }
  )

  await check(
    '部分修改跨重启保存，重复导入不覆盖草稿，加班来回切换',
    async ({ page, active, click, expectText, text, back }) => {
      const data =
        '·[聊天记录]\n\n    ·示例\n    2026年12月20日 12:34\n    明日招聘分拣员 09:00-18:00，休息1小时，最晚加班至21:00，加班另休息0.5小时\n    工资20元/时，地点：见图'
      const file = {
        name: '草稿测试.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from(zipSync({ 'chat.txt': strToU8(data) })),
      }
      await upload(page, file)
      await active().locator('.item-edit').first().click()
      await active().getByLabel('岗位名称').fill('临时班次')
      await text('按加班至')
      const input = (label) => active().getByLabel(label, { exact: true })
      assert.equal(await input('下班').inputValue(), '21:00')
      assert.equal(await input('不计薪休息（分钟）').inputValue(), '90')
      await click('稍后再核对')
      await click('先保存待确认项')
      await reload(page)
      await expectText('1 条招聘待确认')
      await upload(page, file)
      await text('临时班次')
      await text('按加班至')
      assert.equal(await input('下班').inputValue(), '18:00')
      assert.equal(await input('不计薪休息（分钟）').inputValue(), '60')
      await text('按加班至')
      assert.equal(await input('不计薪休息（分钟）').inputValue(), '90')
      await input('工作地址').fill('示例装配园')
      await click('确认信息无误')
      await click('导入 1 份兼职')
      await active()
        .getByRole('button', { name: /临时班次/ })
        .click()
      await expectText('10小时30分')
      await back()
      assert.equal(await active().locator('.pending-link:not(.addresses)').count(), 0)
    }
  )
  await check(
    '小屏跨年导入，优先看未来岗位，可以回看往期',
    async ({ page, active, click, expectText, screen }) => {
      await page.setViewportSize({ width: 320, height: 670 })
      await page.clock.setFixedTime(new Date('2026-12-26T14:00:00+08:00'))
      const data =
        '·[聊天记录]\n\n    ·样例甲\n    2026年12月20日 12:00\n    明天招仓库分拣员 09:00-17:00\n    工资20元/时\n    地址：示例街区\n\n    ·样例乙\n    2026年12月25日 12:00\n    1月12日招展会签到员 10:00-18:00\n    工资160元/天\n    地址：示例展馆'
      await upload(page, {
        name: '跨年记录.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from(zipSync({ 'chat.txt': strToU8(data) })),
      })
      await expectText('2027年1月12日')
      await expectText('早于今天')
      await screen('20-cross-year-import')
      await click('导入 2 份兼职')
      await expectText('2027年1月')
      await expectText('10:00')
      await screen('21-cross-year-list')
      await click('有兼职的日期')
      const rows = active().locator('.row')
      assert.match(await rows.first().innerText(), /2027年1月12日/)
      assert.match(await rows.nth(1).innerText(), /往期/)
      await rows.nth(1).click()
      await expectText('09:00')
    }
  )
  await check(
    '连做岗位按整段平均时薪排序，日程显示当天对应报价',
    async ({ page, active, click, expectText, screen }) => {
      await page.setViewportSize({ width: 320, height: 670 })
      const data =
        '·[聊天记录]\n\n    ·示例发布人\n    2026年12月20日 12:00\n    招聘促销员 1.03-1.10号必须连做\n    1.03-1.04为培训，培训工资90元/天，正常工资185元/天\n    时间 9:00-18:00\n    地点：示例商场\n    保险每班扣3.5元，押金30元'
      await upload(page, {
        name: '连做样例.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from(zipSync({ 'chat.txt': strToU8(data) })),
      })
      await active().locator('.item-edit').first().click()
      await click('确认信息无误')
      await click('导入 1 份兼职')
      await active().locator('.tile-hit').first().click()
      await expectText('¥1290')
      await click('补充路线')
      await active().getByLabel('去程分钟').fill('30')
      await active().getByLabel('去程车费（元）').fill('4')
      await click('返程与去程相同')
      await click('保存路线')
      await screen('22-series-detail')
      await active().locator('.quote').click()
      await expectText('14.98')
      await expectText('¥1198')
      await expectText('80 小时')
      await screen('23-series-quote')
      await click('知道了')
      await click('确认上班')
      await expectText('将连续加入 8 天')
      await click('加入日程')
      await expectText('已确认')
      await active().getByText('09:00–18:00 上班').first().click()
      await expectText('当天报价')
      await expectText('¥90/天')
    }
  )
  await check(
    '分页只限制显示，翻页保留勾选，筛选覆盖最后一页的岗位',
    async ({ page, active, click, expectText, screen }) => {
      await page.setViewportSize({ width: 320, height: 670 })
      const posts = Array.from({ length: 83 }, (_, i) =>
        [
          '    ·匿名样例' + i,
          '    2026年12月25日 18:33',
          '    明天招聘仓库分拣员日结',
          '    工作时间 09:00-17:00',
          '    工资' + (i === 82 ? 35 : 19) + '元/时',
          '    工作地点：示例园区第' + (i + 1) + '号楼',
        ].join('\n')
      )
      const data = ['·[聊天记录]', ...posts].join('\n\n')
      await upload(page, {
        name: '大量岗位.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from(zipSync({ 'chat.txt': strToU8(data) })),
      })
      await expectText('全部页面已选 83 份')
      await screen('24-bulk-preview')
      await click('取消全选')
      await expectText('全部页面已选 0 份')
      await click('全选所有页')
      const rows = () => active().locator('.check-outer')
      assert.equal(await rows().count(), 40)
      await rows().first().click()
      await click('下一页')
      await expectText('第 2 / 3 页')
      await click('上一页')
      assert.equal(await rows().first().getAttribute('aria-pressed'), 'false')
      await active().getByLabel('跳到第几页').first().selectOption('2')
      assert.equal(await rows().count(), 3)
      await expectText('¥280')
      await click('导入 82 份兼职')
      await expectText('¥280')
      assert.doesNotMatch(await active().innerText(), /待核算|补充通勤/)
      await screen('25-bulk-home')
      assert.equal(await active().locator('.job-tile').count(), 40)
      await click('筛选')
      await click('切换薪资类型，当前为总薪资')
      await click('招聘时薪', false)
      await active().getByLabel('最低时薪').fill('30')
      await click('查看 1 份兼职')
      await expectText('¥280')
      assert.equal(await active().locator('.job-tile').count(), 1)
    }
  )
  await check('窄屏收起日历仍能更改筛选，向上滑动恢复', async ({ page, active, click, expectText }) => {
    await page.setViewportSize({ width: 320, height: 590 })
    // Compact cards fit two shifts on this screen. Exercise scrolling with a longer list.
    const rows = Array.from(
      { length: 8 },
      (_, i) =>
        '    ·样例' +
        i +
        '\n    2026年12月25日 18:33\n    明天招店员 09:00-17:00\n    日薪' +
        (120 + i) +
        '元\n    地址：示例门店' +
        i
    )
    await upload(page, {
      name: '窄屏.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync({ 'chat.txt': strToU8('·[聊天记录]\n\n' + rows.join('\n\n')) })),
    })
    await click('导入 8 份兼职')
    const scroller = active().locator('.home .core')
    await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await active().locator('.home.compact').waitFor()
    const calendar = await active().locator('.calendar-wrap').boundingBox()
    const filters = await active().locator('.results-bar').boundingBox()
    assert.ok(calendar.y >= 0 && filters.y >= calendar.y + calendar.height - 1)
    await click('筛选')
    await expectText('筛选条件')
    await click('关闭')
    await scroller.evaluate((el) => {
      el.scrollTop = 0
    })
    await expectText('可用时段')
  })
} finally {
  await close()
}
