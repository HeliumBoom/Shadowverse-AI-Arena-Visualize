import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

export async function launch() {
  await mkdir('test-results', { recursive: true })
  const executablePath = process.env.SV_BROWSER_PATH
  return chromium.launch(executablePath ? { executablePath }
    : { channel: process.platform === 'win32' ? 'msedge' : 'chrome' })
}

export function attach(page) {
  const root = page.locator('#svwb-arena-replay')
  const table = root.locator('.table')
  const click = name => root.locator(`[data-do="${name}"]`).first().click()
  const seek = async n => {
    await root.locator('.track input').evaluate((input, i) => {
      input.value = i
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
    assert.equal(await table.getAttribute('data-frame'), String(n))
  }
  const visible = async (name, wait = 12000) => root.locator(name).first().waitFor({ state: 'visible', timeout: wait })
  const screenshot = async name => page.screenshot({ path: `test-results/${name}.png` })
  return { root, table, seek, visible, click, screenshot }
}

// Inject the built userscript at document-end in a clean browser profile.
// The browser harness provides the three GM_* calls only for this origin.
export async function inject(page, loadPack) {
  await page.exposeFunction('requestPublicSet', async (url, lang, anonymous) => {
    assert.match(url, /^https:\/\/shadowverse-wb\.com\/web\/CardSet\/cardList\?card_set_id=10\d{3}$/)
    assert.equal(lang, 'chs')
    assert.equal(anonymous, true)
    return loadPack(url, lang)
  })
  await page.evaluate(() => {
    const cache = new Map()
    window.GM_getValue = (k, d) => structuredClone(cache.get(k) ?? d)
    window.GM_setValue = (k, v) => cache.set(k, structuredClone(v))
    window.GM_xmlhttpRequest = opts => {
      if (opts.method !== 'GET') throw Error('expected a read-only card request')
      let aborted = false
      window.requestPublicSet(opts.url, opts.headers.Lang, opts.anonymous)
        .then(response => { if (!aborted) opts.onload(response) }, () => { if (!aborted) opts.onerror() })
      return { abort() { aborted = true; opts.onabort() } }
    }
  })
  await page.addScriptTag({ path: 'SV-Arena-Replay.user.js' })
}

export async function checkBoxes(root) {
  const errors = await root.locator('.viewer').evaluate(viewer => {
    const bad = []
    const inside = (element, box, margin = 1) => {
      const a = element.getBoundingClientRect()
      const b = box.getBoundingClientRect()
      if (!(a.width && a.height)) return
      if (a.left < b.left - margin || a.right > b.right + margin ||
          a.top < b.top - margin || a.bottom > b.bottom + margin) bad.push([element.className, 'outside', box.className])
    }
    for (const item of viewer.querySelectorAll('header, footer, nav .tool, .deck-controls .tool, .position, .speed, .player, .piece, .ribbon')) inside(item, viewer)
    for (const item of viewer.querySelectorAll('.player')) {
      inside(item, item.closest('.side'))
      for (const child of item.children) inside(child, item, 2)
    }
    for (const item of viewer.querySelectorAll('.piece')) inside(item, item.closest('.zone'), 2)
    for (const item of viewer.querySelectorAll('.zone, .ribbon, .transport, header')) {
      if (item.scrollWidth > item.clientWidth + 6) bad.push([item.className, item.scrollWidth - item.clientWidth])
    }
    const primary = viewer.querySelector('.primary')
    if (primary && primary.clientWidth !== primary.clientHeight) bad.push(['play button', primary.clientWidth, primary.clientHeight])
    return bad
  })
  assert.deepEqual(errors, [], JSON.stringify(errors) + ' @ ' + JSON.stringify(root.page().viewportSize()))
}
