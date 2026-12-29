import { setup } from './uiHelpers.mjs'
const { create, issues, close } = await setup()
try {
  for (const [w, h] of [
    [393, 852],
    [320, 670],
    [360, 735],
    [430, 932],
  ]) {
    const { page, active, click, text, screen, back } = await create(w, h)
    try {
      await screen(w + '-empty')
      await click('体验示例')
      await screen(w + '-home')
      await click('筛选')
      await screen(w + '-filter')
      await back()
      await active().locator('.tile-hit').first().click()
      await screen(w + '-detail')
      await click('查看路线')
      await screen(w + '-route')
      await back()
      await click('确认上班')
      await screen(w + '-confirm')
      await back()
      await back()
      await click('日程')
      await active().getByLabel('下一周').waitFor()
      if (await active().locator('.day.active+button').count())
        await active().locator('.day.active+button').click()
      else {
        await click('下一周')
        await active().locator('.day').first().click()
      }
      await screen(w + '-schedule')
      await click('偏好')
      await screen(w + '-prefs')
      console.log('Checked', w, h)
    } catch (e) {
      console.log((await active().innerText()).slice(0, 440))
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await close()
}
