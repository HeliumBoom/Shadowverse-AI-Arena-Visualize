// Opt-in integration test for the public reference game. No account, local
// cookies or user browser profile are used. Browser screenshots stay local.
import assert from 'node:assert/strict'
import { request } from 'playwright-core'
import { launch, inject, attach, checkBoxes } from './browser-util.mjs'
import { makeReplay, SIDES } from '../src/replay.js'
import { compactSet, imageUrl } from '../src/catalog.js'
import { translator, describe } from '../src/actions.js'

const gameId = '757b451a-c48f-4174-8db4-d9488856d194'
const api = `https://api.sv-ai-arena.dev/api/games/${gameId}/spectate`
const pageUrl = `https://sv-ai-arena.dev/games/${gameId}`
const browser = await launch()
const http = await request.newContext()
const page = await browser.newPage({ viewport: { width: 1500, height: 945 }, locale: 'zh-CN' })
const { root, table, click, seek, visible, screenshot } = attach(page)
const images = new Map(), packs = [], catalog = new Map(), failures = []
let game
page.on('response', async r => {
  if (r.url() === api && r.ok()) game = await r.json()
  if (r.url().includes('shadowverse-wb.com/uploads/card_image/')) images.set(r.url(), r.status())
})
page.on('pageerror', error => { if (error.stack?.includes('SV-Arena-Replay')) failures.push(error.message) })
async function waitCards() {
  await page.waitForFunction(() => {
    const shadow = document.querySelector('#svwb-arena-replay')?.shadowRoot
    return shadow?.querySelector('.status[hidden]') &&
      [...shadow.querySelectorAll('.table img')].every(img => img.complete && img.naturalWidth && img.parentElement.classList.contains('loaded'))
  }, null, { timeout: 90000 })
  const count = await table.locator('.piece').count()
  assert.equal(await table.locator('.piece img').count(), count)
  await table.evaluate(t => Promise.all([...t.querySelectorAll('img')].map(i => i.decode())))
}
async function verifyReplay(replay, translate) {
  const seen = new Set()
  let attacks = 0, effects = 0, random = 0, copies = 0
  for (const step of replay.steps) {
    await seek(step.index)
    const expected = SIDES.map(side => {
      const p = step.frame[side]
      const card = c => {
        const src = imageUrl(catalog.get(c.cardId), c.isEvolved || c.isSuperEvolved)
        seen.add(src)
        copies++
        return { id: c.cardId, src }
      }
      return {
        life: p.life, pp: p.pp, ep: p.ep, sep: p.sep,
        hand: step.frame[side + 'Hand'].map(c => ({ ...card(c), cost: c.cost })),
        board: p.board.map(c => ({ ...card(c), attack: c.attack, defense: c.defense })),
      }
    })
    const actual = await table.evaluate(t => [0, 1].map(seat => {
      const side = t.querySelector('[data-seat="' + seat + '"]')
      const value = (root, sel) => {
        const node = root.querySelector(sel)
        return node ? Number(node.textContent) : null
      }
      const cards = selector => [...side.querySelectorAll(selector)].map(c => ({
        id: Number(c.dataset.id), src: c.querySelector('img')?.src,
        ...(selector === '.in-hand' ? { cost: value(c, '.cost') } : { attack: value(c, '.atk'), defense: value(c, '.def') }),
      }))
      return {
        life: value(side, '.life b'), pp: value(side, '.pp b'), ep: value(side, '.ep b'), sep: value(side, '.sep b'),
        hand: cards('.in-hand'), board: cards('.on-field'),
      }
    }))
    assert.deepEqual(actual, expected, 'Incorrect state at step ' + step.index)
    if (step.index === 14) {
      assert.match(await table.locator('.seat-0 .in-hand.fresh').allTextContents().then(a => a.join('')), /武具鉴定/)
    }
    const links = await table.locator('.arrows g').evaluateAll(paths => paths.map(g => g.classList[0]))
    effects += links.filter(k => k === 'effect-path').length
    random += links.filter(k => k === 'random-path').length
    if (describe(step, translate).kind === 'attack') {
      assert.deepEqual(links, ['attack-path'], 'Missing result arrow at ' + step.index)
      await page.keyboard.press('b')
      assert.equal(await table.locator('.attack-path').count(), 1, 'Unresolved attack at ' + step.index)
      if (step.index === 93) {
        await waitCards()
        await screenshot('leader-attack')
      }
      attacks++
    }
  }
  assert.deepEqual([attacks, effects, random], [29, 21, 5])
  // Wait for each distinct art variant at least once, including evolved followers.
  const urls = [...seen]
  const failed = await page.evaluate(async urls => {
    const failed = []
    async function load() {
      while (urls.length) {
        const img = new Image()
        img.referrerPolicy = 'no-referrer'
        img.src = urls.shift()
        try { await img.decode() } catch { failed.push(img.src) }
      }
    }
    await Promise.all([load(), load(), load()])
    return failed
  }, urls)
  assert.deepEqual(failed, [])
  console.log('Verified all', replay.steps.length, 'frames,', copies, 'card instances,', attacks, 'attacks,', effects, 'selected and', random, 'random targets,', urls.length, 'unique art variants')
}

async function sampleMotion(index, ids) {
  await seek(index - 1)
  await waitCards()
  const moves = await table.evaluate(t => {
    t.closest('.viewer').querySelector('[data-do="next"]').click()
    return t.getAnimations({ subtree: true }).map(a => {
      a.pause()
      a.currentTime = 205
      return [a.id, Number(a.effect.target.dataset.id)]
    })
  })
  for (const [kind, id] of ids) {
    assert.ok(moves.some(([k, card]) => kind === k && (!id || card === id)),
      'Missing animation ' + kind + ' at ' + index)
  }
  await waitCards()
  await screenshot('motion-' + index)
}

async function snap(label, index, width, height) {
  await page.setViewportSize({ width, height })
  await seek(index)
  await waitCards()
  await table.evaluate(t => Promise.allSettled(t.getAnimations({ subtree: true }).map(a => a.finished)))
  await checkBoxes(root)
  await screenshot(label)
  console.log(label, index, width + 'x' + height, (await table.locator('.ribbon').innerText()).split('\n').join(' '))
}
try {
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await inject(page, async (url, lang) => {
    const res = await http.get(url, { headers: { Lang: lang, Accept: 'application/json' }, timeout: 20000 })
    const data = await res.text()
    if (res.ok()) {
      const cards = compactSet(JSON.parse(data))
      cards.forEach(c => catalog.set(c.id, c))
      packs.push(new URL(url).searchParams.get('card_set_id'))
    }
    return { status: res.status(), responseText: data }
  })
  await visible('.table', 25000)
  await waitCards()
  const replay = makeReplay(game)
  assert.equal(replay.last, 104)
  assert.equal(replay.names.size, 36)
  assert.equal(packs.length, 7)
  const translate = translator(replay.names, catalog)
  const unknown = [...replay.names.values()].filter(id => !imageUrl(catalog.get(id), false))
  assert.deepEqual(unknown, [])
  assert.equal(replay.steps.filter(step => describe(step, translate).kind === 'other').length, 0)
  console.log('catalog', packs.sort().join(', '), 'mapped', replay.names.size, 'snapshots', replay.steps.length)
  await snap('opening', 0, 1500, 945)
  await snap('board', 41, 1500, 945)
  assert.equal(await table.locator('.on-field').count(), 8)
  assert.equal(await table.locator('.amulet').count(), 2)
  await sampleMotion(14, [['draw', 11121310], ['generate', 90021310], ['cast']])
  await sampleMotion(41, [['play', 11144120], ['summon', 11144122]])
  await snap('phone', 41, 390, 844)
  await snap('super', 51, 1366, 768)
  assert.equal(await table.locator('.super .atk').textContent(), '6')
  await seek(52)
  await click('compare')
  await visible('.attack-path')
  assert.equal(await table.locator('.focus-source .atk').textContent(), '6')
  assert.equal(await table.locator('.focus-target .def').textContent(), '4')
  await waitCards()
  await screenshot('compare')
  await page.keyboard.press('b')
  assert.equal(await table.getAttribute('data-frame'), '52')
  await snap('attack', 52, 1366, 768)
  await visible('.departed.attack-target')
  await snap('random', 7, 1366, 768)
  await visible('.random-path.inferred')
  assert.match(await table.locator('.random-target').textContent(), /冰雪雪人/)
  await snap('target', 24, 1366, 768)
  await visible('.piece.effect-target')
  await snap('mixed', 18, 1366, 768)
  await visible('.hand .departed.effect-target')
  await visible('.field .departed.random-target')
  await snap('spell', 55, 1366, 768)
  await snap('both-left', 44, 1366, 768)
  await snap('mobile-effect', 81, 390, 844)
  await snap('mobile-attack', 93, 375, 667)
  await snap('full-field', 59, 1440, 850)
  await snap('last', 104, 1440, 850)
  assert.match(await table.locator('.result').textContent(), /先手获胜/)
  assert.equal(await table.locator('.seat-1 .life b').textContent(), '0')
  await seek(41)
  await click('original')
  assert.equal(await page.locator('#root').getAttribute('inert'), null)
  const native = page.locator('#root input[type=range]')
  await native.waitFor({ state: 'attached' })
  await page.waitForFunction(() => document.querySelector('#root input[type=range]')?.getAttribute('aria-valuenow') === '41', null, { timeout: 3500 })
  await native.focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('#root input[type=range]')?.value === '42', null, { timeout: 3500 })
  await root.locator('.launch').click()
  await visible('.table[data-frame="42"]')
  await verifyReplay(replay, translate)
  assert.deepEqual(failures, [])
  console.log('official image responses', images.size, 'failed', [...images.values()].filter(x => x >= 400).length)
} catch (error) {
  console.error('Packs loaded:', packs, 'status:', await root.locator('.status, .boot-panel').allTextContents())
  await screenshot('live-failure')
  throw error
} finally {
  await http.dispose()
  await browser.close()
}
