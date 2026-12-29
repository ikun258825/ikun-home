// Regression checks for the four-field job list, from ZIP import to point-of-use.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { setup } from './uiHelpers.mjs'
const { create, close } = await setup()
const file = 'examples/薪资示例.zip'
const [_, y, m, d] = strFromU8(unzipSync(new Uint8Array(readFileSync(file)))['聊天记录.txt']).match(
  /(\d{4})年(\d+)月(\d+)日/
)
const { page, active, click, text, expectText, screen, back } = await create(393, 852)
try {
  await page.clock.setFixedTime(new Date(Date.UTC(+y, +m - 1, +d, 1)))
  // Finish loading local resources (including Chromium’s asynchronous favicon)
  // before disconnecting the preview server for the import and edit flow.
  const req = []
  const local = new URL(page.url()).origin
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== local) req.push(r.url())
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.top h1').waitFor()
  await page.context().setOffline(true)
  await page.locator('input[aria-label="选择聊天记录 ZIP"]').setInputFiles(file)
  await expectText('导入 6 份兼职')
  const prices = ['¥198', '¥180', '¥162', '¥144–176', '¥121', '¥100']
  assert.deepEqual(await active().locator('.import-pay').allTextContents(), prices)
  await screen('pay-preview')
  await click('导入 6 份兼职')
  const cards = () => active().locator('.tile-hit')
  const values = (kind) =>
    cards()
      .locator('.tile-' + kind)
      .allTextContents()
  await expectText('¥198')
  assert.deepEqual(await values('salary'), prices)
  assert.deepEqual(await values('time'), [
    '08:00–18:00',
    '09:30–17:30',
    '08:00–17:00',
    '09:00–17:00',
    '21:30–次日 03:00',
    '11:30–14:00',
  ])
  assert.deepEqual(await values('duration'), ['10小时', '8小时', '9小时', '8小时', '5小时30分', '2小时30分'])
  assert.equal((await values('distance')).filter((x) => x === '距离待补充').length, 6)
  await screen('pay-no-route')
  const km = ['2.4', '1.1', '4.2', '0.8', '3.5', '1.7']
  for (let i = 0; i < prices.length; i++) {
    await cards().nth(i).click()
    await click('补充路线')
    await active().getByLabel('直线距离（km，选填）', { exact: true }).fill(km[i])
    if (i === 0) {
      await active().getByLabel('去程分钟').fill('25')
      await active().getByLabel('去程车费（元）').fill('2')
      await click('返程与去程相同')
    }
    await click('保存路线')
    await expectText('直线 ' + (km[i] === '0.8' ? '800 m' : km[i] + ' km'))
    if (i === 0) {
      await expectText('¥198')
      await expectText('10小时')
      await expectText('9小时')
      await screen('pay-detail')
      await active().locator('.quote').click()
      await expectText('¥190.5')
      await expectText('17.58')
      await screen('pay-sheet')
      await click('知道了')
    }
    await back()
  }
  assert.deepEqual(await values('salary'), prices)
  assert.deepEqual(await values('distance'), ['2.4 km', '1.1 km', '4.2 km', '800 m', '3.5 km', '1.7 km'])
  assert.doesNotMatch(
    await active().locator('.jobs').innerText(),
    /押金|餐|签到|工资|时薪|报价|补充|核算|通勤|培训|日结/
  )
  for (const [width, height] of [
    [320, 640],
    [360, 760],
    [430, 932],
    [393, 852],
  ]) {
    await page.setViewportSize({ width, height })
    await active()
      .locator('.home .core')
      .evaluate((el) => (el.scrollTop = 0))
    await screen('pay-' + width)
    const failures = await cards().evaluateAll(
      (nodes) =>
        nodes.filter(
          (n) =>
            n.scrollWidth > n.clientWidth + 1 ||
            [...n.querySelectorAll('.tile-salary,.tile-duration,.tile-distance,.tile-time')].some(
              (child) =>
                child.scrollWidth > child.clientWidth + 2 ||
                child.getBoundingClientRect().height > parseFloat(getComputedStyle(child).lineHeight) + 3
            )
        ).length
    )
    assert.equal(failures, 0, width + 'px: truncated or wrapped value')
  }
  await click('筛选')
  await active().getByLabel('最低总薪资').fill('150')
  await click('查看 3 份兼职')
  assert.deepEqual(await values('salary'), prices.slice(0, 3))
  await text('已应用筛选')
  await click('选择排序')
  await text('距离最近')
  await expectText('800 m')
  assert.equal((await values('salary'))[0], '¥144–176')
  await cards().first().click()
  await click('编辑岗位')
  await active().getByLabel('工资下限（元）').fill('19')
  await active().getByLabel('工资上限（元）').fill('23')
  assert.equal(await active().locator('.shift-preview b').innerText(), '¥152–184')
  await click('保存修改')
  await expectText('¥152–184')
  await back()
  assert.equal((await values('salary'))[0], '¥152–184')
  assert.deepEqual(req, [])
  console.log('✓ 工资示例导入、单班总薪资、休息与通勤、筛选与距离、4 种屏宽和区间编辑')
} catch (e) {
  console.error((await active().innerText()).slice(0, 600))
  throw e
} finally {
  await page.close()
  await close()
}
