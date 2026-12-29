import test from 'node:test'
import assert from 'node:assert/strict'
import { diffZone, makeReplay } from '../src/replay.js'
import { compactSet } from '../src/catalog.js'
import { cardDetail, battle, playerDetail } from '../src/board.js'
import { describe } from '../src/actions.js'
import { compareTargets } from '../src/compare.js'
import { boardCard, soldier, enemy, token, spell, sample } from './fixtures.js'

function move(desc, setup, catalog) {
  const g = sample()
  const frames = g.replayFrames.slice(2, 4)
  for (const [seq, f] of frames.entries()) {
    Object.assign(f, { seq, firstHand: [], secondHand: [], description: seq ? desc : '' })
    f.first.board = []
    f.second.board = []
  }
  setup(...frames)
  g.replayFrames = frames
  g.logs = [{ seq: 0, seat: 0, actionType: 'move', description: desc }]
  return makeReplay(g, catalog).steps[1]
}

test('surviving copies retain their relative positions across ticking countdowns and a play', () => {
  const flags = [3, 4, 6].map(countdown => ({ ...token, countdown }))
  const diff = diffZone(flags, flags.map(c => ({ ...c, countdown: c.countdown - 1 })))
  for (const [i, old] of flags.entries()) assert.equal(diff.previous.get(i), old)
  const step = move('テスト兵をプレイ', (a, b) => {
    a.firstHand = [{ ...soldier }, spell, { ...soldier }]
    b.firstHand = [spell, { ...soldier }]
    b.first.board = [boardCard(soldier)]
  })
  assert.equal(compareTargets(step, describe(step)).source, step.prev.firstHand[0])
})

test('destruction ends a lifetime even if the same name and stats reappear immediately', () => {
  const step = move('テスト兵で守備隊を攻撃', (a, b) => {
    a.first.board = [boardCard(soldier), token]
    b.first.board = [boardCard(soldier), token]
    b.first.destroyedFollowerCardIds.push(soldier.cardId)
    a.second.board = [boardCard(enemy)]
  })
  const change = step.changes[0].board
  assert.deepEqual(change.left, [step.prev.first.board[0]])
  assert.deepEqual(change.arrived, [step.frame.first.board[0]])
  const { links } = compareTargets(step, describe(step))
  assert.equal(links[0].from.after, undefined)
  assert.equal(links[0].inferred, undefined)
})

test('cost belongs to a hand reference, while the plain name still resolves its artwork', () => {
  const step = move('テストの魔法(コスト0)をプレイ（『テスト兵(コスト5)』を捨てる）', (a, b) => {
    a.firstHand = [{ ...spell, cost: 0 }, { ...soldier, cost: 5 }, spell, soldier]
    b.firstHand = [spell, soldier]
  })
  const action = describe(step)
  assert.equal(action.source, spell.name)
  assert.equal(action.origin.cost, 0)
  assert.equal(action.refs[0].cost, 5)
  assert.equal(action.refs[0].exit, 'discard')
  const result = compareTargets(step, action)
  assert.equal(result.source.cost, 0)
  assert.equal(result.links[0].to.before.cost, 5)
})

test('a logged use or deck return is a real exit even if another copy arrives at the tail', () => {
  const play = move('テストの魔法をプレイ', (a, b) => {
    a.firstHand = [{ ...spell }, { ...spell }]
    b.firstHand = [spell, { ...spell }]
  })
  assert.equal(play.changes[0].hand.arrived[0], play.frame.firstHand[1])
  assert.equal(play.changes[0].hand.left[0], play.prev.firstHand[0])
  assert.ok(play.changes[0].hand.ambiguous.has(play.prev.firstHand[0]))
  const swap = move('テストの魔法をプレイ（『テスト兵』をデッキに戻す）', (a, b) => {
    a.firstHand = [enemy, soldier, spell]
    b.firstHand = [enemy, { ...soldier }]
  })
  const target = compareTargets(swap, describe(swap)).links[0].to
  assert.equal(target.before, soldier)
  assert.equal(target.after, undefined)
  assert.deepEqual(swap.changes[0].hand.arrived, [swap.frame.firstHand[1]])
})

test('only a real ambiguity uses the leftmost eligible copy and labels its link as inferred', () => {
  const zombie = () => boardCard(soldier)
  const attack = move('テスト兵(3/3)でリーダーを攻撃', (a, b) => {
    a.first.board = [zombie(), zombie(), zombie()]
    b.first.board = [zombie(), zombie(), zombie()]
    b.first.destroyedFollowerCardIds = [soldier.cardId]
  })
  const [link] = compareTargets(attack, describe(attack)).links
  assert.equal(link.from.before, attack.prev.first.board[0])
  assert.equal(link.from.after, undefined)
  assert.equal(link.inferred, true)
  const cast = move('テストの魔法をプレイ（『テストの魔法』を捨てる）', a => {
    a.firstHand = [{ ...spell }, { ...spell }]
  })
  const result = compareTargets(cast, describe(cast))
  assert.equal(result.source, cast.prev.firstHand[0])
  assert.equal(result.links[0].to.before, cast.prev.firstHand[1])
  assert.equal(result.links[0].inferred, true)
  const select = move('テストの魔法をプレイ（対象：敵『テスト兵(3/3)』）', (a, b) => {
    a.firstHand = [spell]
    a.second.board = [zombie(), zombie()]
    b.second.board = [zombie(), zombie()]
  })
  const [choice] = compareTargets(select, describe(select)).links
  assert.equal(choice.to.before, select.prev.second.board[0])
  assert.equal(choice.inferred, true)
})

test('resolve base hand stats plus modifiers, even when the same card is immediately drawn', () => {
  const step = move('テストの魔法をプレイ（『テスト兵(4/4)』をデッキに戻す）', (a, b) => {
    a.firstHand = [soldier, spell, { ...soldier, atkMod: 2, defMod: 2 }]
    b.firstHand = [{ ...soldier }, { ...soldier }]
  })
  const catalog = new Map([[soldier.cardId, { atk: 2, life: 2 }]])
  const { links } = compareTargets(step, describe(step), catalog)
  assert.equal(links[0].to.before, step.prev.firstHand[2])
  assert.equal(links[0].to.exit, 'deck')
})

test('a fusion consumes the material, even if the recipient has the same name', () => {
  const step = move('テスト兵にテスト兵を融合', (a, b) => {
    a.firstHand = [{ ...soldier, fused: true }, soldier]
    b.firstHand = [{ ...soldier, fused: true, fusedThisTurn: true }]
  })
  const action = describe(step)
  assert.equal(action.source, soldier.name)
  assert.equal(action.refs[0].exit, 'fuse')
  const { origin, links } = compareTargets(step, action)
  assert.equal(origin.after, step.frame.firstHand[0])
  assert.equal(links[0].from.before, step.prev.firstHand[1])
  assert.equal(links[0].to.before, step.prev.firstHand[0])
  assert.equal(links[0].to.after, origin.after)
})

test('mulligan counts distinguish total keep, visible swaps and anonymous differences', () => {
  const keep = move('先攻が全キープ', () => {})
  assert.equal(describe(keep).text, '保留全部手牌')
  const swap = move('先攻がマリガンで 2 枚交換', (a, b) => {
    a.firstHand = [soldier, spell]
    b.firstHand = [{ ...soldier }, enemy]
  })
  assert.equal(describe(swap).count, 2)
  assert.equal(swap.changes[0].hand.anonymous, 1)
  assert.equal(swap.changes[0].hand.arrived.length, 1)
  const reordered = move('先攻がマリガンで 2 枚交換', (a, b) => {
    a.firstHand = [soldier, enemy, spell]
    b.firstHand = [spell, token, { ...soldier }]
  })
  assert.equal(reordered.changes[0].hand.anonymous, 1)
})

test('only a full, unchanged hand with both deck and graveyard evidence signals overflow', () => {
  for (const [n, deck, grave, expected] of [[9, -1, 1, true], [8, -1, 1, false],
    [9, -2, 1, false], [9, -1, 0, false], [9, 0, 1, false]]) {
    const step = move('先攻がターン終了', (a, b) => {
      for (const f of [a, b]) {
        f.first.handCount = n
        f.firstHand = Array.from({ length: n }, () => ({ ...soldier }))
      }
      b.first.deckCount = a.first.deckCount + deck
      b.first.graveyardCount = a.first.graveyardCount + grave
    })
    assert.equal(step.changes[0].overflow, expected)
  }
})

test('a complete redraw resets all hand identities and a deck insertion offsets a draw', () => {
  const catalog = new Map([[soldier.cardId, { skill: '【入场曲】使自己的所有手牌返回牌组。抽取2张卡牌。' }],
    [spell.cardId, { skill: '将1张『测试魔法』加入牌组。若为【觉醒】，则抽取1张卡牌。' }]])
  const redraw = move('テスト兵をプレイ', (a, b) => {
    a.firstHand = [enemy, soldier, spell]
    b.firstHand = [{ ...enemy }, { ...spell }]
    b.first.deckCount = a.first.deckCount
  }, catalog)
  const { hand } = redraw.changes[0]
  assert.equal(hand.previous.size, 0)
  assert.equal(hand.redraw, true)
  assert.equal(hand.arrived.length, 2)
  const insert = move('テストの魔法をプレイ', (a, b) => {
    a.firstHand = [spell]
    a.first.maxPp = 7
    b.firstHand = [enemy]
    b.first.deckCount = a.first.deckCount
  }, catalog)
  assert.equal(insert.changes[0].hand.inserted, 1)
})

test('crystal form uses the official amulet text and stats while retaining the arena id', () => {
  const amulet = { cardId: soldier.cardId, name: soldier.name, type: 'amulet', countdown: 3 }
  const step = move('テスト兵をアミュレットとしてプレイ', (a, b) => {
    a.firstHand = [soldier]
    b.first.board = [amulet]
  })
  const action = describe(step)
  assert.equal(action.source, soldier.name)
  assert.equal(action.amulet, true)
  const cards = compactSet({ data: { card_details: [
    { common: { card_id: soldier.cardId, name: '士兵', cost: 3, atk: 2, life: 1, type: 1, skill_text: '疾驰' } },
    { common: { card_id: soldier.cardId + 2, name: '结晶：士兵', cost: 1, type: 3, skill_text: '【吟唱 3】' } },
  ] } })
  assert.equal(cards[1].type, 'amulet')
  const catalog = new Map(cards.map(c => [c.id, c]))
  const view = { catalog, displayFrame: step.frame, step, action, replay: { names: new Map([[soldier.name, soldier.cardId]]), game: {} },
    translate: String, targets: compareTargets(step, action, catalog) }
  const panel = String(cardDetail(view, '0:board:0'))
  assert.match(panel, /结晶：士兵/)
  assert.match(panel, /原始费用 1/)
  assert.match(panel, /【吟唱 3】/)
  assert.doesNotMatch(panel, /基础攻防|疾驰/)
  const html = String(battle(view))
  assert.match(html, new RegExp(`data-id="${soldier.cardId}"`))
  assert.match(html, new RegExp(`data-show="meta:${soldier.cardId + 2}"`))
  const transform = move('先攻がターン終了', (a, b) => {
    a.first.board = [amulet]
    b.first.board = [boardCard(soldier)]
  })
  assert.equal(transform.changes[0].board.left[0], amulet)
  assert.equal(transform.changes[0].board.arrived.length, 1)
})

test('changes to maximum defense and the destruction ledger use distinct, accurate labels', () => {
  const step = move('テストの魔法をプレイ', (a, b) => {
    a.firstHand = [spell]
    a.second.board = [boardCard(enemy, { defense: 7, maxDefense: 7 }), token]
    b.second.board = [boardCard(enemy)]
    b.second.destroyedFollowerCardIds = [token.cardId]
  })
  const action = describe(step)
  const view = { step, action, translate: String, targets: compareTargets(step, action), displayFrame: step.frame,
    replay: { names: new Map(), game: {} }, catalog: new Map() }
  assert.match(String(battle(view)), /上限\s*−4/)
  assert.doesNotMatch(String(battle(view)), /class="loss"/)
  assert.match(String(playerDetail(view, 1)), /被破坏的卡牌/)
})

test('repeat and mode clauses cap the affected set without ordering hits', () => {
  const victims = [boardCard(enemy), boardCard(soldier)]
  const after = [{ ...victims[0], defense: 1 }]
  const step = move('テストの魔法をプレイ', (a, b) => {
    a.firstHand = [spell]
    a.first.board = b.first.board = [token, { ...token }]
    a.second.board = victims
    b.second.board = after
  })
  const result = skill => compareTargets(step, describe(step), new Map([[spell.cardId, { type: 'spell', skill }]]))
  const one = '对对手的战场上的随机1个随从造成2点伤害'
  assert.equal(result(one).links.length, 0)
  assert.equal(result(`发动2次「${one}」。`).links.length, 2)
  const mode = '【模式】选择1个能力发动。若自己的战场上的卡牌的张数为2张或以上，则改为发动所有能力。\n（1）' + one + '。\n（2）回复生命。'
  assert.equal(result(mode).links.length, 0)
  step.frame.second.board = [boardCard(enemy)]
  step.changes[1].board = diffZone(victims, step.frame.second.board)
  const [link] = result(mode).links
  assert.equal(link.kind, 'random')
  assert.equal(link.inferred, true)
})

test('multiple passive sources highlight a group but never assign a particular victim', () => {
  const step = move('テスト兵をプレイ', (a, b) => {
    a.firstHand = [soldier]
    a.first.board = [boardCard(soldier)]
    b.first.board = [boardCard(soldier), boardCard(soldier), boardCard(enemy)]
    b.first.artifactKindCardIds = [enemy.cardId]
    a.second.board = [boardCard(soldier), boardCard(enemy)]
  })
  const skill = '自己的创造物·随从进入战场时，破坏对手的战场上的随机1个随从。'
  const catalog = new Map([[soldier.cardId, { type: 'follower', skill }]])
  const { links, highlights } = compareTargets(step, describe(step), catalog)
  assert.equal(links.length, 0)
  assert.deepEqual(highlights.map(p => p.before), step.prev.second.board)
})

test('healing on the acting player’s turn and automatic evolution activate the relevant clause', () => {
  const step = move('テスト兵をプレイ', (a, b) => {
    a.firstHand = [soldier]
    a.first.life = 12
    b.first.life = 14
    b.first.board = [boardCard(soldier, { isEvolved: true })]
    a.second.board = [boardCard(enemy, { keywords: 'バリア' }), boardCard(soldier)]
    b.second.board = [boardCard(enemy)]
  })
  const result = skill => compareTargets(step, describe(step), new Map([[soldier.cardId, { type: 'follower', skill }]]))
  const heal = '自己的主战者回复时，若为自己的回合，则破坏对手的战场上的随机1个随从。'
  assert.equal(result(heal).links.length, 1)
  step.changes[0].life = 0
  assert.equal(result(heal).links.length, 0)
  const twice = '本随从进化时，发动2次「对对手的战场上的随机1个随从造成1点伤害」。'
  assert.equal(result(twice).links.length, 2)
})

test('history tracks previous own-turn attacks and successive end-of-turn stages across snapshots', () => {
  const g = sample()
  const records = [
    [0, null, ''], [0, 0, 'テスト兵でリーダーを攻撃'], [1, 0, '先攻がターン終了'],
    [2, 1, '後攻がターン終了'], [2, 0, 'テストの魔法をプレイ'], [2, 0, '小さな壁をプレイ'],
    [3, 0, '先攻がターン終了'], [4, 1, '後攻がターン終了'], [5, 0, '先攻がターン終了'],
  ]
  g.replayFrames = records.map(([turnCount, , description], seq) => {
    const f = structuredClone(g.replayFrames[2])
    Object.assign(f, { turnCount, description, seq })
    f.first.turnCount = Math.floor(turnCount / 2) + 1
    f.firstHand = seq === 3 ? [spell, token] : seq === 4 ? [token] : []
    f.first.board = seq < 5 ? [boardCard(soldier)] : [boardCard(soldier), { ...token }]
    f.second.board = seq === 3 ? [boardCard(enemy), boardCard(soldier)] :
      [5, 7].includes(seq) ? [boardCard(enemy)] : []
    return f
  })
  g.logs = records.slice(1).map(([, seat, description], seq) =>
    ({ seq, seat, description, actionType: description.endsWith('終了') ? 'end_turn' : 'move' }))
  const single = '对对手的战场上的随机1个随从造成2点伤害'
  const catalog = new Map([
    [spell.cardId, { type: 'spell', skill: `发动1次「${single}」。若自己的随从在自己的上一回合中攻击过主战者，则改为发动2次。` }],
    [token.cardId, { type: 'amulet', skill: `自己的回合结束时，按顺序发动以下1个能力。\n（1）${single}。\n（2）回复生命。` }],
  ])
  const run = () => makeReplay(g).steps.map(s => compareTargets(s, describe(s), catalog).links)
  const steps = run()
  assert.equal(steps[4].length, 2)
  assert.equal(steps[6][0].from.before.cardId, token.cardId)
  assert.equal(steps[8].length, 0)
  g.replayFrames[1].description = 'テスト兵で守備隊を攻撃'
  assert.equal(run()[4].length, 0)
})

test('localize compound modes, costs, discards and damage without changing the raw evidence', () => {
  const phrases = [
    'モード2：これは守護を持つ・相手の場のフォロワーすべてに8ダメージ',
    'モード2：【リアニメイト_2】を行う', 'モード1：自分の場の土の印を+4する',
    'モード2：【土の秘術_2】相手の場のフォロワーすべてに2ダメージ',
    'モード1：自分のデッキから1枚を引く、モード2：自分のリーダーを2回復',
    'モード2：『AA』1枚を自分の手札に加える', '2枚の手札を捨てる',
  ]
  for (const raw of phrases) {
    const action = describe({ desc: `テスト兵をプレイ（${raw}）`, logSeq: 0 })
    assert.equal(action.raw, raw)
    assert.doesNotMatch(action.detail, /[ぁ-んァ-ヶ]/)
  }
})

test('hiding hands keeps fusion and discard names out of displayed annotations', () => {
  const fuse = describe({ desc: 'テスト兵に守備隊を融合', logSeq: 1 }, String, true)
  assert.equal(fuse.text, '融合手牌')
  const discard = describe({ desc: 'テスト兵をプレイ（『守備隊』を捨てる、対象：相手リーダー）', logSeq: 1 }, String, true)
  assert.equal(discard.detail, '目标为敌方主战者')
  assert.equal(discard.refs.length, 2)
})

test('a play qualified by modified stats also resolves the original hand slot', () => {
  const catalog = new Map([[soldier.cardId, { atk: 1, life: 1 }]])
  const step = move('テスト兵(2/2)をプレイ', (a, b) => {
    a.firstHand = [soldier, spell, { ...soldier, atkMod: 1, defMod: 1 }]
    b.firstHand = [soldier, spell]
    b.first.board = [boardCard(soldier, { attack: 2, defense: 2 })]
  }, catalog)
  assert.equal(compareTargets(step, describe(step), catalog).source, step.prev.firstHand[2])
})

test('a buffed or evolved survivor keeps its slot when identical fresh copies are appended', () => {
  const step = move('テスト兵を超進化', (a, b) => {
    a.first.board = [boardCard(soldier)]
    b.first.board = [boardCard(soldier, { attack: 6, defense: 6, isSuperEvolved: true }),
      boardCard(soldier), boardCard(soldier)]
  })
  const { board } = step.changes[0]
  assert.equal(board.previous.get(0), step.prev.first.board[0])
  assert.deepEqual(board.arrived, step.frame.first.board.slice(1))
  assert.equal(compareTargets(step, describe(step)).origin.after, step.frame.first.board[0])
})

test('when a play summons an identical copy, use one leftmost play and one summon', () => {
  const step = move('テスト兵をプレイ', (a, b) => {
    a.firstHand = [soldier]
    b.first.board = [boardCard(soldier), boardCard(soldier)].map(c => ({ ...c, playedThisTurn: true }))
  })
  const { origin } = compareTargets(step, describe(step))
  assert.equal(origin.after, step.frame.first.board[0])
  assert.equal(origin.inferred, true)
})

test('a qualified material reserves its only viable slot before an unqualified play', () => {
  const step = move('テスト兵をプレイ（『テスト兵(コスト1)』を捨てる）', a => {
    a.firstHand = [soldier, { ...soldier, cost: 0 }]
  })
  const { origin, links } = compareTargets(step, describe(step))
  assert.equal(origin.before.cost, 0)
  assert.equal(links[0].to.before.cost, 1)
  assert.ok(!links[0].inferred)
})

test('an ambiguous departure without a named target is still labelled as inferred', () => {
  const step = move('先攻がターン終了', (a, b) => {
    a.second.board = [boardCard(enemy), boardCard(enemy)]
    b.second.board = [boardCard(enemy)]
  })
  const action = describe(step)
  const view = { step, action, translate: String, targets: compareTargets(step, action), displayFrame: step.frame,
    replay: { names: new Map(), game: {} }, catalog: new Map() }
  assert.ok(String(battle(view)).includes('位置推断'))
})
