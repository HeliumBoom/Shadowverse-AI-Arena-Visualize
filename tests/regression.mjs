// Regression against the immutable, locally saved matchup audit. No network
// access is needed. All game, index and image requests are intercepted.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import assert from 'node:assert/strict'
import { launch, inject, attach } from './browser-util.mjs'
import { inspect } from './inspect.mjs'
import { SIDES, makeReplay } from '../src/replay.js'
import { describe } from '../src/actions.js'
import { compareTargets } from '../src/compare.js'
import { compactSet, cardMeta, packId } from '../src/catalog.js'
import { playerDetail } from '../src/board.js'

const archive = resolve(process.argv[2] || '.work/matchup-audit-20261229')
const read = name => readFileSync(join(archive, name + '.json'), 'utf8').replace(/^\uFEFF/, '')
const ids = JSON.parse(read('queue'))
const audit = JSON.parse(read('audit'))
assert.equal(new Set(ids).size, 56)
assert.deepEqual(ids, audit.samples.map(s => s.id))
const cases = new Map(audit.events.map(e => [e.key, e.category]))
const output = resolve(process.argv[3] || 'test-results/regression')
mkdirSync(output, { recursive: true })
const summary = { games: [], cases: {}, failures: [] }
const browser = await launch()
const origin = 'https://sv-ai-arena.dev'
const art = '<svg xmlns="http://www.w3.org/2000/svg" width="530" height="687"><rect width="530" height="687" fill="#455869"/></svg>'
const sizes = [[1440, 900], [390, 844], [844, 390]]
const fail = (key, reason) => summary.failures.push({ key, reason })
const settle = viewer => viewer.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))

async function openGame(page, game, errors) {
  const { root, visible } = attach(page)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
    if (url.origin === 'https://api.sv-ai-arena.dev' && url.pathname === '/api/games/' + game.gameId + '/spectate') {
      return route.fulfill({ headers: { 'access-control-allow-origin': origin }, json: game })
    }
    if (url.origin === 'https://shadowverse-wb.com' && url.pathname.startsWith('/uploads/card_image/')) {
      return route.fulfill({ contentType: 'image/svg+xml', body: art })
    }
    errors.push('unexpected request to ' + url.origin)
    return route.abort()
  })
  await page.goto(origin + '/games/' + game.gameId)
  await inject(page, url => ({ status: 200, responseText: read('catalog/' + new URL(url).searchParams.get('card_set_id')) }))
  await visible('.table[data-frame="0"]')
  await root.locator('.status[hidden],.status:enabled').first().waitFor({ state: 'attached' })
  const viewer = root.locator('.viewer')
  await settle(viewer)
  return viewer
}

function expected(frame) {
  return SIDES.map(side => {
    const p = frame[side]
    return {
      counters: [p.life, p.pp, p.ep, p.sep, p.handCount, p.deckCount, p.graveyardCount],
      hand: frame[side + 'Hand'].map(c => [c.cardId, c.cost]),
      board: p.board.map(c => [c.cardId, c.attack == null ? null : String(c.attack), c.defense == null ? null : String(c.defense),
        c.type === 'amulet', !!c.isEvolved && !c.isSuperEvolved, !!c.isSuperEvolved]),
    }
  })
}

function checkEndpoints(key, step, targets, layout, before) {
  const slot = (p, previous) => {
    if (p.zone === 'leader') return p.seat + ':leader'
    const card = previous ? p.before : p.after
    if (!card) {
      if (previous || p.action) return null
      return 'out:' + slot(p, true)
    }
    const side = SIDES[p.seat]
    const frame = previous ? step.prev : step.frame
    const zone = !previous && p.action ? 'board' : p.zone
    const cards = zone === 'hand' ? frame[side + 'Hand'] : frame[side].board
    return [p.seat, zone, cards.indexOf(card)].join(':')
  }
  const lines = targets.links.filter(l => !before || l.from.before || l.from.action)
  if (!equal(layout.lines, lines.map(l => l.kind))) fail(key, 'wrong number or type of arrows')
  for (const { from, to } of lines) {
    const start = slot(from, before)
    if (start && !layout.from.includes(start)) fail(key, 'wrong source ' + start)
    if (!layout.to.includes(slot(to, before))) fail(key, 'wrong target ' + slot(to, before))
  }
  for (const p of targets.highlights) {
    const id = slot(p, before)
    if (!layout.to.includes(id)) fail(key, 'missing group highlight ' + id)
  }
}

function checkStep(key, replay, step, catalog, row, stats, targets) {
  const { seat, prev, frame, changes } = step
  if (!equal(row.actual, expected(frame)) || row.frame !== frame.seq) fail(key, 'snapshot')
  else delete row.actual
  if (!prev) return
  const action = describe(step)
  const { origin, links, highlights } = targets
  const count = id => row.moves.filter(m => m[0] === id).length
  const lineCount = kind => row.after.lines.filter(x => x === kind).length
  const check = (ok, message) => { if (!ok) fail(key, message) }
  const own = SIDES[seat]
  const hand = prev[own + 'Hand']
  const sourceSlot = seat + ':hand:' + hand.indexOf(origin?.before)
  const swapIns = row.moves.filter(([id, , end]) => id === 'swap-in' || id === 'draw' && end.startsWith(seat + ':hand:'))
  const exits = links.flatMap(link => [link.from, link.to]).filter(p => p.before && !p.after && p.zone === 'board')
  if (links.some(l => l.inferred) || origin?.inferred) check(row.caption.includes('推断'), 'missing inference label')
  if (highlights.length) {
    check(row.highlights >= highlights.length && row.caption.includes('来源不明'), 'ambiguous group')
    stats.groups++
  }
  if (action.kind === 'attack') {
    stats.attacks++
    check(lineCount('attack') === 1, 'attack')
  } else if (action.kind === 'play') {
    stats.plays++
    const enters = !action.accelerate && (origin?.stacked || changes[seat].board.arrived.some(c => c.name === action.source))
    check(count('play') + count('cast') === 1 && hand.includes(origin?.before) &&
      row.moves.some(([id, start]) => id === (enters ? 'play' : 'cast') && start === sourceSlot), 'play origin')
    if (enters && changes[seat].board.arrived.filter(c => c.name === action.source).length > 1) {
      check(count('summon') >= 1 && row.caption.includes('推断'), 'duplicate summon')
    }
  } else if (action.kind === 'swap') {
    check(swapIns.length === action.count && count('shuffle') + count('swap-out') === action.count, 'mulligan count')
  }
  if (action.kind !== 'attack') {
    stats.explicit += action.refs?.length || 0
    check(lineCount('effect') >= (action.refs?.length || 0), 'named targets')
  }
  stats.effects += lineCount('effect')
  stats.random += lineCount('random')
  stats.swaps += count('swap-in')
  stats.overflow += count('overflow')
  check(count('overflow') === changes.filter(c => c.overflow).length, 'overflow evidence')
  check(!/[ぁ-んァ-ヶ]/.test(row.record), 'untranslated annotation')
  for (const [i, side] of SIDES.entries()) {
    for (const zone of ['board', 'hand']) {
      const before = zone === 'hand' ? prev[side + 'Hand'] : prev[side].board
      const order = [...changes[i][zone].previous.values()].map(c => before.indexOf(c))
      check(order.every((n, j) => n >= 0 && (!j || order[j - 1] < n)), 'crossed ' + zone)
    }
    for (const c of changes[i].board.arrived) {
      const slot = i + ':board:' + frame[side].board.indexOf(c)
      check(row.fresh.includes(slot), 'missing entry ' + slot)
    }
  }

  // Replay every flagged occurrence. These checks use the old audit only as
  // an index. Corrected outcomes are checked against logs and snapshots.
  for (const code of cases.get(key) || []) {
    summary.cases[code] = (summary.cases[code] || 0) + 1
    const ids = cards => cards.map(c => c.cardId)
    const sameHand = equal(ids(hand.filter(c => c !== origin?.before)), ids(frame[own + 'Hand']))
    const departure = p => frame[SIDES[p.seat]].board.some(c => c.cardId === p.before.cardId)
    const sameOrder = SIDES.map(s => equal(ids(prev[s].board), ids(frame[s].board)))
    const ok = {
      A1: exits.some(departure) && [...row.after.from, ...row.after.to].some(k => k.startsWith('out:')),
      A2: lineCount('attack') === 1 && exits.length > 0,
      A3: exits.some(p => {
        const side = SIDES[p.seat]
        return equal(ids(prev[side].board.filter(c => c !== p.before)), ids(frame[side].board))
      }),
      A4: sameHand && row.moves.some(([id, start]) => ['play', 'cast'].includes(id) && start === sourceSlot),
      A5: sameOrder.some(Boolean) && !row.moves.some(([id, start, end]) =>
        id === 'shift' && start?.includes(':board:') && sameOrder[Number(start[0])] && start !== end),
      B1: !count('return') && (count('destroy') || count('leave')) && (count('draw') || count('generate')),
      B2: count('cast') && count('draw'),
      B3: count('swap-in') > 0 && count('swap-in') === count('swap-out') && swapIns.length === action.count,
      B4: row.caption.includes('保留全部手牌'),
      B5: count('overflow') === 1 && row.caption.includes('爆牌·推断'),
      B6: count('discard') && count('summon') && count('play') === 1,
      B7: count('shuffle') === hand.length - 1 && count('draw') === 6,
      B8: count('draw') === 1 && !count('generate'),
      B9: count('shuffle') && count('draw'),
      C1: row.thumb && origin?.before?.cost === action.origin?.cost,
      C2: count('cast') === 1,
      C3: links.some(l => l.to.before?.cost === action.refs?.[0]?.cost && l.to.zone === 'hand'),
      C4: count('fuse') === 1 && row.thumb && links.some(l => l.to.after?.fusedThisTurn && !l.from.after),
      C5: action.amulet && row.thumb && cardMeta(catalog, origin?.after)?.type === 'amulet' &&
        row.details === 'meta:' + cardMeta(catalog, origin.after).id,
      C6: count('summon') && changes.some(c => c.board.left.some(a =>
        c.board.arrived.some(b => b.cardId === a.cardId && b.type !== a.type))),
      C7: lineCount('effect') >= action.refs?.length,
      C8: row.after.to.includes('out:0:hand:1') && links.some(l => l.to.before === hand[1] && !l.to.after),
      D1: lineCount('random') === 1,
      D2: lineCount('random') === 2 && step.hitLeaderLastTurn,
      D3: lineCount('random') === 1,
      D4: lineCount('random') === 1 && action.kind === 'end',
      D5: lineCount('random') === 2,
      E2: row.limits > 0 || exits.some(departure) || changes.some(c =>
        c.board.left.some(a => c.board.arrived.some(b => a.cardId === b.cardId))),
      E3: !/[ぁ-んァ-ヶ]/.test(row.record),
      E4: !/[ぁ-んァ-ヶ]/.test(row.caption),
    }
    if (code === 'E1') {
      const view = { replay, displayFrame: frame, catalog, translate: String }
      check(SIDES.some((s, i) => changes[i].destroyed.length &&
        String(playerDetail(view, i)).includes('被破坏的卡牌')), code)
    } else check(ok[code], code)
  }
}

async function scan(id, n) {
  const game = JSON.parse(read('games/' + id))
  const packs = new Set([...makeReplay(game).names.values()].map(packId).filter(Boolean))
  const catalog = new Map([...packs].flatMap(p => compactSet(JSON.parse(read('catalog/' + p))).map(c => [c.id, c])))
  const replay = makeReplay(game, catalog)
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 },
    locale: 'zh-CN', reducedMotion: 'no-preference' })
  const errors = []
  const viewer = await openGame(page, game, errors)
  const indexes = replay.steps.map(s => s.index)
  const targets = replay.steps.map(s => compareTargets(s, describe(s), catalog))
  const stats = { n, id, frames: indexes.length, attacks: 0, plays: 0, explicit: 0, effects: 0, random: 0,
    groups: 0, swaps: 0, overflow: 0, layouts: 0 }
  const run = async (width, play) => {
    const rows = []
    for (let k = 0; k < indexes.length; k += 16) {
      const batch = await viewer.evaluate(inspect, { indexes: indexes.slice(k, k + 16), play })
      for (const row of batch) {
        const step = replay.steps[rows.length]
        const key = n + '#' + step.logSeq
        if (play) checkStep(key, replay, step, catalog, row, stats, targets[step.index])
        for (const side of ['after', 'before']) {
          if (!row[side]) continue
          stats.layouts++
          checkEndpoints(key, step, targets[step.index], row[side], side === 'before')
          for (const issue of row[side].issues) fail(key, [width, side, issue].join(' '))
        }
        rows.push(row)
      }
    }
    return rows
  }
  const states = await run(1440, true)
  const sizesChecked = {}
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await settle(viewer)
    const rows = await run(width, false)
    sizesChecked[width] = rows.filter((row, i) => {
      if (!equal(row.after.lines, states[i].after.lines)) fail(n + '#' + (i - 1), 'seek arrows ' + width)
      return row.after.lines.length || row.before?.lines.length || row.after.to.length
    })
  }
  await page.close()
  for (const msg of errors) fail(n, msg)
  writeFileSync(join(output, id + '.json'), JSON.stringify({ stats, states, sizesChecked }))
  summary.games.push(stats)
  writeFileSync(join(output, 'summary.json'), JSON.stringify(summary, null, 2))
  console.log(`${n}/${ids.length} · ${stats.frames} frames · ${summary.failures.length} failures so far`)
}

try {
  for (const [i, id] of ids.entries()) await scan(id, i + 1)
  const totals = {}
  for (const game of summary.games) {
    for (const [k, v] of Object.entries(game)) if (k !== 'n' && k !== 'id') totals[k] = (totals[k] || 0) + v
  }
  console.log(totals)
  for (const [code, data] of Object.entries(audit.total.kinds)) assert.equal(summary.cases[code], data.count, code)
  assert.equal(totals.frames, 4887)
  assert.equal(totals.attacks, 1243)
  assert.equal(totals.explicit, 435)
  assert.equal(summary.failures.length, 0, JSON.stringify(summary.failures.slice(0, 12)))
} finally {
  await browser.close()
}
