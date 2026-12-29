import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'

export async function setup() {
  const server = await preview({ preview: { port: 4388, host: '127.0.0.1', open: false } })
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    args: ['--disable-dev-shm-usage', '--disable-gpu'],
  })
  const issues = []
  const url = server.resolvedUrls.local[0]
  const create = async (width = 393, height = 852) => {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      deviceScaleFactor: Number(process.env.PIXEL_RATIO || 1),
      timezoneId: 'Asia/Shanghai',
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(7000)
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') issues.push(m.text().slice(0, 110))
    })
    await page.goto(url)
    await page.locator('.top h1').waitFor()
    const active = () => page.locator('.layer:not([inert]),.base:not([inert])').last()
    const click = async (name, exact = true) =>
      active().getByRole('button', { name, exact }).first().click()
    const text = async (value) => active().getByText(value, { exact: false }).first().click()
    const back = async () => {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(60)
    }
    const screen = async (name) => {
      await page.waitForTimeout(130)
      const overshoot = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            '.layer:not([inert]) .scroll,.base:not([inert]) .scroll,.layer:not([inert]) .actions'
          )
        )
          .filter((n) => n.scrollWidth > n.clientWidth + 3)
          .map((n) => [n.className, n.scrollWidth, n.clientWidth])
      )
      if (overshoot.length) issues.push([name, overshoot])
      if (process.env.CAPTURE) {
        await page.addStyleTag({ content: '.toast{visibility:hidden!important}' })
        mkdirSync(process.env.CAPTURE, { recursive: true })
        await page.screenshot({ path: resolve(process.env.CAPTURE, name + '.png'), animations: 'disabled' })
      }
    }
    const expectText = async (t) =>
      active().getByText(t, { exact: false }).first().waitFor({ state: 'visible' })
    return { page, active, click, text, screen, back, expectText }
  }
  return {
    create,
    issues,
    close: async () => {
      await browser.close()
      await server.close()
      assert.deepEqual(issues, [])
    },
  }
}
