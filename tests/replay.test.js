import test from 'node:test'
import assert from 'node:assert/strict'
import { makeReplay, diffZone, activeSeat, route, stepUrl, turnJump, outcome } from '../src/replay.js'
import { describe, translator } from '../src/actions.js'
import { compareTargets } from '../src/compare.js'
import { packId, compactSet, imageUrl, loadCatalog } from '../src/catalog.js'
import { battle } from '../src/board.js'
import { html } from '../src/html.js'
import { history } from '../src/shell.js'
import { sample, ids, soldier, boardCard, token, pack, enemy } from './fixtures.js'

const url = 'https://sv-ai-arena.dev/games/' + ids[0]
const replay = makeReplay(sample())
const catalog = new Map(compactSet(pack).map(c => [c.id, c]))
const translate = translator(replay.names, catalog)

test('route scope, query parameters and links use the site’s zero-based action numbers', () => {
  assert.deepEqual(route(url + '/?lang=ja&seq=0'), { id: ids[0], seq: 0 })
  assert.equal(route(url + '?seq=-2').seq, null)
  assert.equal(route(url + '/elsewhere'), null)
  assert.equal(route('https://sv-ai-arena.dev/games/'), null)
  assert.equal(stepUrl(url + '?lang=en&seq=8', null), url + '?lang=en')
  assert.equal(stepUrl(url, 0), url + '?seq=0')
  assert.equal(replay.atSeq(null), 0)
  assert.equal(replay.atSeq(0), 1)
  assert.equal(replay.atSeq(99), 9)
  assert.equal(replay.steps[8].logSeq, 7)
  assert.equal(replay.steps[8].seat, 0)
})

test('the timeline shows the post-action turn while the log groups the ending action with its actor', () => {
  assert.deepEqual(replay.turns.map(t => t.index), [0, 2, 4, 6])
  assert.deepEqual(replay.steps.map(s => activeSeat(s.frame)), [0, 1, 0, 0, 1, 1, 0, 0, 0, null])
  assert.equal(turnJump(replay, 7, -1), 6)
  assert.equal(turnJump(replay, 6, -1), 4)
  assert.equal(turnJump(replay, 6, 1), 9)
  assert.equal(turnJump(replay, 0, -1), 0)
  const log = String(history({ replay, translate, hidden: false }))
  assert.ok(log.indexOf('data-step="2"') < log.indexOf('第 1 回合 · 先手'))
  assert.ok(log.indexOf('data-step="4"') < log.indexOf('第 1 回合 · 后手'))
  assert.equal(outcome(sample()), '先手获胜')
  assert.equal(outcome({ isAborted: true, winnerSeat: 0 }), '对局中止')
})

test('board and hand changes preserve duplicate copies and do not re-add shifted survivors', () => {
  const a = boardCard(soldier, { keywords: '突進 必殺' })
  const b = boardCard(soldier, { keywords: '突進 ドレイン' })
  const d = diffZone([a, b, token], [{ ...b, index: 0 }, { ...token, index: 1 }])
  assert.deepEqual(d.arrived, [])
  assert.deepEqual(d.left, [a])
  assert.equal(d.previous.get(0), b)
  assert.deepEqual(diffZone([a, a], [a, a, a]).arrived, [a])
  const step = replay.steps[8]
  assert.equal(step.changes[1].board.left[0].cardId, enemy.cardId)
  assert.equal(step.changes[1].board.arrived.length, 0)
  assert.equal(replay.steps[9].changes[1].life, -6)
})

test('playing a unique card and receiving a second copy marks both hand transitions', () => {
  const game = sample()
  game.replayFrames[2].firstHand = [soldier, enemy]
  game.replayFrames[3].firstHand = [enemy, { ...soldier, index: 1 }]
  game.replayFrames[3].description = 'テスト兵をエンハンスでプレイ（対象：敵『守備隊(2/2)』）'
  const step = makeReplay(game).steps[3]
  assert.equal(step.changes[0].hand.left[0], soldier)
  assert.equal(step.changes[0].hand.arrived[0].index, 1)
  assert.equal(step.changes[0].hand.previous.get(0), enemy)
  assert.equal(describe(step).target, '守備隊')
})

test('comparison resolves the attacker among copies, a departed defender and a leader', () => {
  const step = replay.steps[8], action = describe(step, translate)
  assert.equal(action.text, '测试士兵 → 防卫队')
  const targets = compareTargets(step, action)
  assert.equal(targets.source, step.prev.first.board[1])
  assert.equal(targets.target, step.prev.second.board[0])
  const end = replay.steps[9]
  assert.equal(compareTargets(end, describe(end)).leader, 1)
  assert.equal(describe(replay.steps[7], translate).text, '超进化 测试士兵')
  assert.equal(describe(replay.steps[1], translate).text, '保留全部手牌')
})

test('ambiguous copies use a labelled leftmost simulation, unrecognized actions preserve original text', () => {
  const step = structuredClone(replay.steps[8])
  step.desc = 'テスト兵でリーダーを攻撃'
  step.changes[0].board.previous.clear()
  step.changes[0].board.left = []
  const targets = compareTargets(step, describe(step))
  assert.equal(targets.source, step.prev.first.board[0])
  assert.equal(targets.links[0].inferred, true)
  assert.equal(describe({ ...step, desc: '将来のアクション' }).text, '将来のアクション')
  const tr = translator(new Map([['a.+(a)', 1], ['a.', 2]]), new Map([[1, { name: '$1' }], [2, { name: 'b' }]]))
  assert.equal(tr('a.+(a) a.'), '$1 b')
})

test('mapped card sets and exact normal/evolved URL format include tokens and ability text', () => {
  assert.equal(packId(10021110), 10000)
  assert.equal(packId(11124110), 10011)
  assert.equal(packId(90011110), null)
  assert.equal(catalog.get(token.cardId).token, true)
  const c = catalog.get(soldier.cardId)
  assert.equal(c.skill, '【入场曲】\n测试 1')
  assert.equal(c.evoSkill, '进化后能力')
  assert.equal(imageUrl(c, true), 'https://shadowverse-wb.com/uploads/card_image/chs/card/' + '5'.repeat(32) + '.png')
  assert.equal(imageUrl({ ...c, evo: '' }, true), imageUrl(c, false))
  assert.equal(imageUrl({ image: 'https://example.org/' }), '')
  assert.throws(() => compactSet({ error: true }))
})

test('public card set requests are deduplicated, anonymous and cached; stale cache survives a failed refresh', async t => {
  let calls = 0, good = true, saved
  globalThis.GM_getValue = () => saved
  globalThis.GM_setValue = (_, v) => { saved = v }
  globalThis.GM_xmlhttpRequest = opts => {
    calls++
    assert.equal(opts.method, 'GET')
    assert.equal(opts.headers.Lang, 'chs')
    assert.equal(opts.anonymous, true)
    assert.equal(opts.url, 'https://shadowverse-wb.com/web/CardSet/cardList?card_set_id=10010')
    if (good) opts.onload({ status: 200, responseText: JSON.stringify(pack) })
    else opts.onerror()
  }
  t.after(() => {
    delete globalThis.GM_getValue
    delete globalThis.GM_setValue
    delete globalThis.GM_xmlhttpRequest
  })
  const load = async () => {
    const catalog = new Map()
    let ready = false
    await loadCatalog(replay, catalog, v => { ready = v }, new AbortController().signal)
    assert.equal(ready, true)
    assert.equal(catalog.get(soldier.cardId).name, '测试士兵')
  }
  await load()
  await load()
  assert.equal(calls, 1)
  saved.time = 1
  good = false
  await load()
  assert.equal(calls, 2)
})

test('single live snapshot does not inspect hands if they are hidden, even with data present', () => {
  const g = sample()
  g.status = 'playing'
  g.handsRevealed = false
  g.current = g.replayFrames[4]
  g.current.secondHand[0] = { cardId: 10999999, name: 'UNREVEALED' }
  g.replayFrames = null
  const live = makeReplay(g)
  assert.equal(live.last, 0)
  assert.equal(live.hasHistory, false)
  assert.equal(live.steps[0].logSeq, 3)
  assert.deepEqual(live.steps[0].frame.secondHand, [])
  assert.equal(live.names.has('UNREVEALED'), false)
  const step = live.steps[0]
  const dom = String(battle({ replay: live, step, displayFrame: step.frame, action: describe(step), catalog, translate }))
  assert.doesNotMatch(dom, /UNREVEALED/)
  assert.equal([...dom.matchAll(/class="back"/g)].length, 13)
  assert.doesNotMatch(dom, /onerror="window\.hacked/)
})

test('bad data shows an error rather than inventing board state or unescaped markup', () => {
  assert.throws(() => makeReplay(null))
  assert.throws(() => makeReplay({ replayFrames: [{}] }))
  assert.throws(() => makeReplay({ current: { first: {}, second: {} } }))
  assert.equal(String(html`<p>${['<x>', '"', html`<b>${'&'}</b>`]}</p>`), '<p>&lt;x&gt;&quot;<b>&amp;</b></p>')
})
