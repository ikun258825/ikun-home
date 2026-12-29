// Exercise v1.0.0 -> v1.1.x with the real packaged UIs, one local IndexedDB
// and a synthetic, intentionally incomplete import. No server or phone needed.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { chromium } from 'playwright-core'
const [oldApk, newApk = 'android/build/PartTime.apk'] = process.argv.slice(2)
assert(oldApk, 'Pass the v1.0.0 APK path as the first argument.')
const archive = (path) =>
  unzipSync(new Uint8Array(readFileSync(path)), {
    filter: (file) => file.name.startsWith('assets/'),
  })
let assets = archive(oldApk)
const origin = 'https://appassets.androidplatform.net'
const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
}
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage', '--disable-gpu'],
})
const messages = ['时薪💰22', '工价21/钟', '一小时19', '日薪170', '时薪💰20'].map(
  (pay, i) =>
    '    ·测试员' +
    i +
    '\n    2026年12月26日 12:30\n    明天招聘店员\n    工作时间 09:00-17:00\n    ' +
    pay +
    '\n    地址：示例小店' +
    i
)
const fixture = {
  name: '升级测试.zip',
  mimeType: 'application/zip',
  buffer: Buffer.from(
    zipSync({
      '聊天记录.txt': strToU8('·[聊天记录]\n\n' + messages.join('\n\n')),
    })
  ),
}
const problems = []
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 790 },
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    offline: true,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(10000)
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00+08:00'))
  page.on('pageerror', (e) => problems.push(e.message))
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    const data = assets['assets' + u.pathname]
    if (!data || u.origin !== origin) {
      problems.push(u.pathname)
      return r.abort()
    }
    return r.fulfill({ status: 200, body: Buffer.from(data), contentType: mime[extname(u.pathname)] })
  })
  const active = () => page.locator('.layer:not([inert]),.base:not([inert])').last()
  const click = (name) => active().getByRole('button', { name, exact: true }).first().click()
  const see = (s) => active().getByText(s, { exact: false }).first().waitFor()
  const text = (s) => active().getByText(s, { exact: false }).first().click()
  const share = () => page.locator('input[aria-label="选择聊天记录 ZIP"]').setInputFiles(fixture)
  const saved = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('kongdang-local-v1')
          open.onsuccess = () => {
            const r = open.result.transaction('data').objectStore('data').get('personal')
            r.onsuccess = () => {
              open.result.close()
              resolve(r.result)
            }
            r.onerror = () => reject(r.error)
          }
        })
    )
  try {
    await page.goto(origin + '/index.html')
    await share()
    await see('本机解析完成')
    assert.equal(await active().locator('.review-reason').count(), 3)
    await active().locator('.item-edit').filter({ hasText: '测试员0' }).click()
    await click('确认信息无误')
    await active().locator('.item-edit').filter({ hasText: '测试员1' }).click()
    await active().getByLabel('工资（元）', { exact: true }).fill('24')
    await active().getByLabel('计薪单位').selectOption('时')
    await click('确认信息无误')
    await click('导入 4 份兼职')
    await see('1 条招聘待确认')
    await page.waitForTimeout(300)
    const original = await saved()
    assert.equal(original.jobs.length, 4)
    assert.equal(original.jobs.find((x) => x.sender === '测试员2').amount, 0)
    assert.equal(original.jobs.find((x) => x.sender === '测试员0').amount, undefined)
    assert.equal(original.pending.length, 1)
    assert(!original.pending[0].amount)
    assets = archive(newApk)
    await page.reload()
    await see('¥176')
    const tiles = () => active().locator('.tile-hit')
    assert.deepEqual(await tiles().locator('.tile-salary').allTextContents(), [
      '¥192',
      '¥176',
      '¥170',
      '¥152',
    ])
    await text('1 条招聘待确认')
    await see('¥160')
    await click('导入 1 份兼职')
    await see('¥160')
    await page.waitForTimeout(250)
    const updated = await saved()
    assert.equal(updated.jobs.length, 5)
    assert.equal(updated.pending.length, 0)
    for (const j of [...original.jobs, ...original.pending]) {
      const v = updated.jobs.find((x) => x.id === j.id)
      assert(v)
      for (const k of ['raw', 'sourceId', 'desc', 'sender', 'group', 'start', 'end', 'day', 'place'])
        assert.deepEqual(v[k], j[k])
    }
    await share()
    await see('本机解析完成')
    assert.equal(await active().locator('.check-outer,.review-reason').count(), 0)
    await page.keyboard.press('Escape')
    await page.reload()
    await see('¥176')
    assert.equal(await tiles().count(), 5)
    // An intentional edit that empties a field must not be silently reverted.
    await tiles().filter({ hasText: '¥176' }).click()
    await click('编辑岗位')
    await active().getByLabel('工资（元）', { exact: true }).fill('')
    await click('保存修改')
    await page.waitForTimeout(350)
    await page.reload()
    await see('¥192')
    assert.deepEqual(await tiles().locator('.tile-salary').allTextContents(), [
      '¥192',
      '¥170',
      '¥160',
      '¥152',
      '待确认',
    ])
    assert.deepEqual(problems, [])
    console.log(
      '✓ 同一浏览器离线切换两个 APK 的界面 · 旧记录补工资、手改保留、待确认项、重复导入、主动清空与重开'
    )
  } catch (e) {
    console.error((await active().innerText()).slice(0, 420), problems)
    throw e
  }
} finally {
  await browser.close()
}
