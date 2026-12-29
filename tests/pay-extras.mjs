// Synthetic input only. Use the normal file chooser and the same offline app as on Android.
import { strict as assert } from 'node:assert'
import { strToU8, zipSync } from 'fflate'
import { setup } from './uiHelpers.mjs'

const toZip = (entries) => {
  const data = entries.map(([time, rate], i) => ({
    group: '虚构示例群',
    time: '2026-12-26 09:45:00',
    sender: '示例' + i,
    content: ['明天招门店理货员', '工作时间 ' + time, rate, '地址：示例商业街' + (i + 1) + '号'].join('\n'),
  }))
  return {
    name: '模拟报价.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync({ '聊天记录.json': strToU8(JSON.stringify(data)) })),
  }
}
const { create, close } = await setup()
const prepare = async () => {
  const ui = await create(320, 710)
  const { page } = ui
  await page.clock.setFixedTime(new Date('2026-12-27T08:00:00+08:00'))
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.top h1').waitFor()
  await page.context().setOffline(true)
  const ingest = (list) => page.locator('input[aria-label="选择聊天记录 ZIP"]').setInputFiles(toZip(list))
  return { ...ui, ingest }
}
try {
  const { page, ingest, active, expectText, click, screen } = await prepare()
  await ingest([
    ['09:00–18:00，吃饭扣一个半小时', '工资20/小时'],
    ['08:00–21:30，吃饭休息扣1小时', '20/时（次日到账）'],
    ['08:00–18:00，午休12点到13点，带薪休息', '时薪20元'],
    ['09:30–19:00', '工资130元 押金20元'],
    ['19:15–次日05:35', '时薪18.55-21.85元/时'],
    ['09:00–17:00', '连做3天共450元'],
    ['07:00–17:00', '周薪1500元'],
  ])
  await expectText('导入 5 份兼职')
  assert.deepEqual(await active().locator('.stats b').allTextContents(), ['5', '0', '2'])
  const preview = await active().locator('.import-pay').allTextContents()
  assert(preview.includes('¥130') && preview.includes('¥250'))
  assert(!preview.some((x) => x.includes('450') || x.includes('1500')))
  await expectText('押金 ¥20')
  await screen('mixed-offers')
  assert.equal(
    await active()
      .locator('.import-time')
      .evaluateAll((nodes) => nodes.filter((n) => n.getClientRects().length > 1).length),
    0
  )
  await click('导入 5 份兼职')
  await expectText('¥250')
  const cards = active().locator('.tile-hit')
  const incomes = ['¥250', '¥200', '¥191.68–225.78', '¥150', '¥130']
  assert.deepEqual(await cards.locator('.tile-salary').allTextContents(), incomes)
  assert.deepEqual(await cards.locator('.tile-duration').allTextContents(), [
    '13小时30分',
    '10小时',
    '10小时20分',
    '9小时',
    '9小时30分',
  ])
  for (const width of [320, 360, 393, 430]) {
    await page.setViewportSize({ width, height: 800 })
    await screen('mixed-' + width)
    const errors = await cards.evaluateAll((nodes) =>
      nodes.flatMap((node) => {
        const spans = [...node.querySelectorAll('.tile-time,.tile-duration,.tile-distance,.tile-salary')]
        return spans.flatMap((el, i) => {
          const rect = el.getBoundingClientRect()
          const line = parseFloat(getComputedStyle(el).lineHeight)
          const collision = spans.slice(i + 1).some((other) => {
            const r = other.getBoundingClientRect()
            return (
              rect.left < r.right - 1 &&
              rect.right > r.left + 1 &&
              rect.top < r.bottom - 1 &&
              rect.bottom > r.top + 1
            )
          })
          return collision || rect.height > line + 3 || el.scrollWidth > el.clientWidth + 2
            ? [el.textContent]
            : []
        })
      })
    )
    assert.deepEqual(errors, [], width + 'px 字段应完整且无重叠')
  }
  await page.close()
  console.log('✓ 小数工资区间、带薪午休和未计薪时段、押金、跨夜与整段报价')
  // A batch at the supported limit must still let the loading indicator paint.
  const large = await prepare()
  large.page.setDefaultTimeout(45000)
  await large.page.evaluate(() => {
    window.progressFrames = 0
    const frame = () => {
      if (document.querySelector('.veil.progress')) window.progressFrames++
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  await large.ingest(
    Array.from({ length: 1500 }, (_, i) => [
      '09:00-18:00，午休扣一小时',
      i % 2 ? '时薪20元' : '日薪150元 押金20元',
    ])
  )
  await large.expectText('导入 1500 份兼职')
  const frames = await large.page.evaluate(() => window.progressFrames)
  assert(frames >= 2, '导入中应能继续绘制界面')
  assert.deepEqual(await large.active().locator('.stats b').allTextContents(), ['1500', '0', '0'])
  await large.click('导入 1500 份兼职')
  await large.expectText('¥160')
  assert.equal(await large.active().locator('.tile-hit').count(), 40)
  assert.equal(await large.active().locator('.tile-salary').first().innerText(), '¥160')
  console.log('✓ 离线分批解析 1500 条模拟岗位，处理期间已渲染 ' + frames + ' 帧，排序和分页正确')
  await large.page.close()
} finally {
  await close()
}
