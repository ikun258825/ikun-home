// Replay the native location reply in the *packaged* UI. No dev server or map key is used.
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { chromium } from 'playwright-core'

const apk = process.argv[2] || 'android/build/PartTime.apk'
const files = unzipSync(new Uint8Array(readFileSync(apk)), { filter: (f) => f.name.startsWith('assets/') })
assert(files['assets/index.html'])
const example = resolve('examples/微信格式示例.zip')
const chat = strFromU8(unzipSync(new Uint8Array(readFileSync(example)))['聊天记录.txt'])
const [, year, month, day] = chat.match(/(\d{4})年(\d+)月(\d+)日/)
const origin = 'https://appassets.androidplatform.net'
const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.svg': 'image/svg+xml',
}
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage', '--disable-gpu'],
})
const problems = []
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 790 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    offline: true,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(5500)
  page.on('pageerror', (e) => problems.push(e.message))
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    const file = files['assets' + u.pathname]
    if (u.origin !== origin || !file) {
      problems.push(u.href)
      return route.abort()
    }
    return route.fulfill({ status: 200, body: Buffer.from(file), contentType: mime[extname(u.pathname)] })
  })
  await page.addInitScript(() => {
    window.ops = []
    window.LocalAndroid = {
      submit(key, op) {
        window.ops.push(op)
        const value =
          op === 'locate'
            ? { lon: 120.15, lat: 30.269998, accuracy: 5 }
            : op === 'secrets'
              ? { map: false, ai: false }
              : true
        queueMicrotask(() => window.nativeAnswer({ key, value }))
      },
    }
  })
  // The example says “tomorrow”. Keep the test independent of today's date.
  await page.clock.setFixedTime(new Date(Date.UTC(+year, +month - 1, +day + 1, 0)))
  const active = () => page.locator('.layer:not([inert]),.base:not([inert])').last()
  const click = (name) => active().getByRole('button', { name, exact: true }).first().click()
  const match = (s) => active().getByText(s, { exact: false }).first()
  const see = (s) => match(s).waitFor({ state: 'visible' })
  const text = (s) => match(s).click()
  const point = async (lat) => {
    await text('手动填写坐标')
    const lonInput = active().getByLabel('经度（高德坐标）', { exact: true })
    const latInput = active().getByLabel('纬度', { exact: true })
    await lonInput.fill('120.15471')
    await latInput.fill(lat)
    assert.equal(await lonInput.inputValue(), '120.15471')
    assert.equal(await latInput.inputValue(), lat)
    await click('确认地点')
  }
  const capture = async (name) => {
    if (!process.env.CAPTURE) return
    mkdirSync(process.env.CAPTURE, { recursive: true })
    await page.addStyleTag({ content: '.toast{visibility:hidden!important}' })
    await page.screenshot({ path: resolve(process.env.CAPTURE, name + '.png'), animations: 'disabled' })
  }
  const tiles = () => active().locator('.tile-hit')
  try {
    await page.goto(origin + '/index.html')
    await page.locator('.top h1').waitFor()
    await page.locator('input[aria-label="选择聊天记录 ZIP"]').setInputFiles(example)
    await click('导入 2 份兼职')
    await text('2 个工作地点待定位')
    await text('从哪里出发')
    await text('使用当前位置')
    await see('120.15471, 30.26768')
    await see('定位精度约 5 米')
    await click('设为出发点')
    assert.equal(await page.evaluate(() => window.ops.filter((s) => s === 'locate').length), 1)
    // About 111 km per degree of latitude. At this latitude 0.018° is about 2 km.
    for (const [place, lat, km] of [
      ['示例仓储园A区', '30.28568', 2],
      ['示例会展中心', '30.30368', 4],
    ]) {
      await active().locator('.card.stack').filter({ hasText: place }).getByText('手动定位').click()
      await point(lat)
      await see('直线 ' + km + ' km')
    }
    await capture('核对工作地点')
    await click('保存 2 个地点')
    await click('选择排序')
    await text('距离最近')
    await see('4 km')
    const sorted = await tiles().allTextContents()
    assert.equal(sorted.length, 2)
    assert.match(sorted[0], /08:00.*2 km.*¥250/)
    assert.match(sorted[1], /09:30.*4 km.*¥130/)
    await capture('按距离排序')
    await click('筛选')
    await click('自定义')
    const limit = active().getByLabel('最大距离（km）')
    for (const [radius, count] of [
      ['1.9', 0],
      ['2.1', 1],
      ['4.1', 2],
    ]) {
      await limit.fill(radius)
      await see('查看 ' + count + ' 份兼职')
    }
    await click('3 km')
    await see('查看 1 份兼职')
    await capture('设置三公里范围')
    await click('查看 1 份兼职')
    await see('已应用筛选')
    assert.equal(await tiles().count(), 1)
    assert.match(await tiles().innerText(), /08:00[\s\S]*2 km[\s\S]*¥250/)
    await capture('距离筛选')
    await text('已应用筛选')
    await see('4 km')
    await page.waitForTimeout(250)
    await page.reload()
    await page.locator('.top h1').waitFor()
    await see('2 km')
    await see('4 km')
    assert.equal(await page.evaluate(() => window.ops.includes('locate')), false)
    // Move the origin to the exhibition centre. The warehouse must move to second place.
    await active().locator('.location').click()
    await text('其他地点')
    await active().getByLabel('详细地址或地标').fill('示例会展中心')
    await point('30.30368')
    await click('选择排序')
    await text('距离最近')
    await see('0 km')
    const reversed = await tiles().allTextContents()
    assert.equal(reversed.length, 2)
    assert.match(reversed[0], /09:30.*0 km.*¥130/)
    assert.match(reversed[1], /08:00.*2 km.*¥250/)
    assert.equal(await page.evaluate(() => window.ops.includes('locate')), false)
    await capture('更换出发点后')
    assert.deepEqual(problems, [])
    console.log(
      '✓ APK 内界面断网复测通过 · 一次定位、坐标转换、2/4 km 排序、四种半径、重开保留距离且未自动定位、更换出发点后重新排序'
    )
  } catch (e) {
    console.error((await active().innerText()).slice(0, 500), problems)
    throw e
  }
} finally {
  await browser.close()
}
