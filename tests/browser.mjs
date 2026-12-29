import assert from 'node:assert/strict'
import { sample, pack, ids, boardCard, soldier } from './fixtures.js'
import { launch, inject, attach, checkBoxes } from './browser-util.mjs'
import { movementGame, checkMovement } from './movement.mjs'

const browser = await launch()
const origin = 'https://sv-ai-arena.dev'
const routes = ids.map(id => origin + '/games/' + id)
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
const page = await context.newPage()
const { root, table, seek, visible, click, screenshot } = attach(page)
const errors = [], games = []
let packs = 0, failPacks = false, missingImage = false, failGames = false
const offline = sample()
offline.replayFrames[5].first.board = Array.from({ length: 5 }, (_, i) =>
  boardCard(soldier, { index: i, keywords: '守護 疾走 突進 必殺', attack: 12, defense: 13, maxDefense: 15 }))
const live = sample(ids[1])
live.replayFrames = null
live.current = sample().replayFrames[6]
live.status = 'playing'
live.handsRevealed = false
live.current.firstHand = null
live.current.secondHand = null
live.actionCount = live.current.seq
live.logs = live.logs.slice(0, live.current.seq)
page.on('pageerror', e => errors.push(e.message))
page.setDefaultTimeout(5000)
await page.route('**/*', async route => {
  const url = new URL(route.request().url())
  if (url.hostname === 'sv-ai-arena.dev') {
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"><a id="native" href="/">原版内容</a></div>' })
  }
  if (url.hostname === 'api.sv-ai-arena.dev') {
    const match = url.pathname.match(/^\/api\/games\/(.+)\/spectate$/)
    assert.ok(match)
    games.push(match[1])
    const payload = { ...offline, gameId: match[1] }
    return route.fulfill({
      status: failGames ? 403 : 200,
      headers: { 'access-control-allow-origin': origin },
      json: failGames ? { error: 'restricted' } : match[1] === ids[1] ? live : payload,
    })
  }
  if (url.hostname === 'shadowverse-wb.com') {
    assert.match(url.pathname, /^\/uploads\/card_image\/chs\/card\/[0-9a-f]{32}\.png$/)
    if (missingImage && url.pathname.includes('aaaaaa')) return route.abort()
    return route.fulfill({ contentType: 'image/svg+xml', body:
      '<svg xmlns="http://www.w3.org/2000/svg" width="530" height="687"><rect width="530" height="687" fill="#536472"/></svg>' })
  }
  errors.push('Unexpected request ' + url)
  return route.abort()
})
const navigate = url => page.evaluate(x => history.pushState(null, '', x), url)
const frame = async n => visible(`.table[data-frame="${n}"]`)
const key = k => page.keyboard.press(k)
const text = sel => root.locator(sel).first().innerText()

try {
  await page.goto(origin + '/')
  await inject(page, async () => {
    packs++
    const data = structuredClone(pack)
    if (missingImage) data.data.card_details[soldier.cardId].common.card_image_hash = 'a'.repeat(32)
    return { status: failPacks ? 503 : 200, responseText: JSON.stringify(data) }
  })
  assert.equal(await root.count(), 0)
  assert.equal(games.length, 0)
  await navigate(routes[0])
  await frame(0)
  await visible('.opening .art.loaded')
  assert.equal(packs, 1)
  assert.equal(await table.locator('.in-hand').count(), 8)
  assert.equal(await page.locator('#root').getAttribute('inert'), '')
  assert.equal(await table.locator('.identity img').count(), 0)
  assert.equal(await page.evaluate(() => window.hacked), undefined)
  await key('ArrowRight')
  await frame(1)
  await key('ArrowDown')
  await frame(2)
  await click('forward')
  await frame(4)
  await click('prev')
  await frame(3)
  await click('next')
  await frame(4)
  await click('back')
  await frame(2)
  await root.locator('.jump select').selectOption('6')
  await frame(6)
  await root.locator('[data-step="7"]').click()
  await frame(7)
  assert.equal(await table.locator('.super').count(), 1)
  assert.equal(await text('.super .atk'), '6')
  assert.equal(await table.locator('.super .art:not(.motion-fx) img').getAttribute('src'), 'https://shadowverse-wb.com/uploads/card_image/chs/card/' + '5'.repeat(32) + '.png')
  await key('f')
  assert.equal(await table.locator('.top').getAttribute('data-seat'), '0')
  await click('hands')
  assert.equal(await table.locator('.back').count(), 10)
  assert.equal(await table.locator('.in-hand').count(), 0)
  await key('h')
  assert.equal(await table.locator('.in-hand').count(), 10)
  await key('f')
  await click('log')
  assert.equal(await root.locator('aside').isVisible(), false)
  await key('l')
  await visible('aside')
  console.log('PASS navigation, shortcut keys, hand visibility, seat flip, log and turn jumps')

  await table.locator('.super').hover()
  await visible('.peek .card-detail')
  await table.locator('.super').click()
  await visible('dialog[open] .card-detail')
  assert.match(await text('dialog .ability'), /进化后能力/)
  await key('ArrowRight')
  await frame(7)
  await key('Escape')
  await root.locator('dialog').waitFor({ state: 'hidden' })
  await table.locator('.player').first().click()
  await visible('dialog .profile')
  assert.match(await text('dialog .profile'), /信仰 2/)
  await click('close')
  await key('?')
  await visible('.help')
  await key('Escape')
  await seek(8)
  await key('b')
  await frame(7)
  await visible('.attack-path')
  assert.equal(await table.locator('.focus-source .atk').textContent(), '6')
  assert.equal(await table.locator('.leaving .def').textContent(), '3')
  await click('compare')
  await frame(8)
  await key('End')
  await frame(9)
  await visible('.result')
  await click('compare')
  await frame(8)
  await visible('.player.focus-target')
  await key('ArrowLeft')
  await frame(8)
  assert.equal(await table.locator('.attack-path').count(), 1)
  assert.equal(await table.locator('.player.focus-target').count(), 0)
  assert.match(await text('.departed.focus-target'), /防卫队/)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: text => { window.copied = text } } })
  })
  await click('share')
  assert.equal(await page.evaluate(() => window.copied), routes[0] + '?seq=7')
  await click('original')
  await visible('.launch')
  assert.equal(await page.locator('#root').getAttribute('inert'), null)
  await root.locator('.launch').click()
  await frame(8)
  await root.locator('.speed select').selectOption('4')
  await key('Space')
  await frame(9)
  await page.waitForTimeout(480)
  await frame(9)
  await click('play')
  await frame(0)
  await click('play')
  await page.waitForTimeout(500)
  await frame(0)
  console.log('PASS card and player detail, before/after, sharing, original view and playback')

  await seek(5)
  await page.mouse.move(0, 0)
  for (const [w, h] of [[1920,1080],[1536,864],[1366,768],[1280,720],[1152,700],[1080,650],[1024,768],
    [980,660],[854,480],[812,375],[768,1024],[740,550],[600,810],[430,920],[390,844],[375,667],[360,640],[320,568]]) {
    await page.setViewportSize({ width: w, height: h })
    await checkBoxes(root)
  }
  await click('log')
  await visible('aside')
  await root.locator('[data-step="1"]').click()
  await frame(1)
  assert.equal(await root.locator('aside').isVisible(), false)
  await page.setViewportSize({ width: 1440, height: 900 })
  console.log('PASS dense board, nine-card hand and controls at 18 viewport sizes')

  await navigate(routes[0] + '?seq=0')
  await frame(1)
  assert.equal(packs, 1)
  await navigate(routes[1])
  await visible('.snapshot-label')
  assert.equal(await table.locator('.back').count(), 10)
  assert.equal(await root.locator('[data-do=hands]').isDisabled(), true)
  await key('h')
  assert.equal(await table.locator('.in-hand').count(), 0)
  const prior = games.length
  await click('reload')
  await visible('.snapshot-label')
  assert.equal(games.length, prior + 1)
  await navigate(origin + '/leaderboard')
  await root.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => document.documentElement.style.overflow), '')
  assert.equal(await page.locator('#root').getAttribute('inert'), null)
  console.log('PASS deep link, cached card index, live snapshot, refresh and SPA cleanup')

  failGames = true
  await navigate(routes[2])
  await visible('.boot-panel .retry')
  assert.match(await text('.boot-panel'), /未开放公开观战/)
  await root.locator('.exit').click()
  await visible('.launch')
  await root.locator('.launch').click()
  failGames = false
  await root.locator('.retry').click()
  await frame(0)
  await visible('.opening .art.loaded')
  await seek(5)
  missingImage = true
  await click('help')
  await root.locator('.refresh-cards').click()
  await visible('.status:enabled')
  assert.match(await text('.seat-0 .on-field'), /测试士兵/)
  assert.equal(await table.locator('.seat-0 .on-field .art.loaded').count(), 0)
  missingImage = false
  await click('retry-cards')
  await visible('.seat-0 .on-field .art.loaded')
  failPacks = true
  await click('help')
  await root.locator('.refresh-cards').click()
  await visible('.seat-0 .on-field .art.loaded')
  await key('Escape')
  await visible('.launch')
  assert.deepEqual(errors, [])
  console.log('PASS unavailable game, retry, broken image, cached fallback, no uncaught errors')

  failPacks = false
  Object.assign(offline, movementGame())
  await navigate(routes[0])
  await checkMovement(page)
  assert.deepEqual(errors, [])
} catch (error) {
  await screenshot('offline-failure')
  console.error('browser errors:', errors)
  throw error
} finally {
  await browser.close()
}
