import { chromium } from 'playwright-core'
import { resolve } from 'node:path'

import { strict as assert } from 'node:assert'
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage', '--disable-gpu'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    offline: true,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
  })
  page.setDefaultTimeout(9000)
  const documentUrl = 'http://127.0.0.1:4511/preview.html'
  const errors = [],
    network = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 120))
  })
  page.on('request', (r) => {
    if (r.url() !== documentUrl && /^https?:/i.test(r.url())) network.push(r.url())
  })
  const label = (t) => page.getByText(t, { exact: true }).first()
  const btn = (t) => page.getByRole('button', { name: t, exact: true }).last()
  // Supply exactly one document from disk and keep Chromium offline.
  await page.route(documentUrl, (r) =>
    r.fulfill({ path: resolve('offline/兼职助手-离线体验.html'), contentType: 'text/html; charset=utf-8' })
  )
  await page.goto(documentUrl)
  try {
    await btn('体验示例').click()
    await label('¥250').click()
    await btn('确认上班').click()
    await btn('加入日程').click()
    await btn('退出示例').click()
    await page.getByLabel('选择聊天记录 ZIP').setInputFiles('examples/微信格式示例.zip')
    await btn('导入 2 份兼职').click()
    await label('1 条招聘待确认').waitFor()
    await page.waitForTimeout(250)
    await page.reload()
    await label('1 条招聘待确认').waitFor()
    await btn('日程').click()
    await btn('导入课表').click()
    await page.locator('.layer input[type=file]').setInputFiles('examples/课表模板.xlsx')
    await btn('确认导入 4 项').click()
    await label('本学期课程').waitFor()
  } catch (e) {
    console.error(
      errors,
      await page
        .locator('body')
        .innerText()
        .then((t) => t.slice(0, 230))
    )
    throw e
  }
  assert.deepEqual(network, [])
  assert.deepEqual(errors, [])
  console.log('✓ 单页包断网验证示例、ZIP 导入、重启保存与 Excel 预览，未请求外部资源')
} finally {
  await browser.close()
}
