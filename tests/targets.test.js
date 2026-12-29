import test from 'node:test'
import assert from 'node:assert/strict'
import { makeReplay } from '../src/replay.js'
import { describe } from '../src/actions.js'
import { compareTargets } from '../src/compare.js'
import { drawnCards } from '../src/motion.js'
import { sample, boardCard, spell, soldier, enemy, token } from './fixtures.js'

test('draw and token generation in one step do not depend on arrival order', () => {
  const catalog = new Map([[token.cardId, { token: true }], [soldier.cardId, { token: false }]])
  for (const hand of [[token, soldier], [soldier, token]]) {
    assert.deepEqual([...drawnCards(hand, 1, catalog)], [soldier])
    assert.equal(drawnCards(hand, 1, new Map()), null)
    assert.equal(drawnCards(hand, 0, catalog).size, 0)
    assert.equal(drawnCards(hand, 2, catalog).size, 2)
  }
})

// Two snapshots suffice to exercise a transition without network data.
function transition(desc, before, after, skill = '', source = spell) {
  const game = sample()
  game.replayFrames = [before, after].map(({ own = [], other = [], hand = [] }, seq) => {
    const frame = game.replayFrames[seq + 2]
    frame.seq = seq
    frame.description = seq ? desc : ''
    frame.firstHand = hand
    frame.first.board = own
    frame.second.board = other
    return frame
  })
  game.logs = [{ seq: 0, actionType: 'move', seat: 0, description: desc }]
  const step = makeReplay(game).steps[1]
  const catalog = new Map([[source.cardId, { skill, type: source.type }]])
  return compareTargets(step, describe(step), catalog)
}

test('an attack retains both endpoints after a trade and after reordering', () => {
  const a = boardCard(soldier), b = boardCard(enemy)
  const { links } = transition('テスト兵(3/3)で守備隊(3/3)を攻撃',
    { own: [token, a], other: [b, token] }, { own: [token], other: [token] })
  assert.equal(links.length, 1)
  assert.equal(links[0].kind, 'attack')
  assert.equal(links[0].from.before, a)
  assert.equal(links[0].from.after, undefined)
  assert.equal(links[0].to.before, b)
  assert.equal(links[0].to.after, undefined)
  const remain = boardCard(enemy, { defense: 1 })
  const hit = transition('テスト兵で守備隊を攻撃', { own: [a], other: [token, b] },
    { own: [a], other: [remain] })
  assert.equal(hit.links[0].to.after, remain)
})

test('multiple allied and enemy references preserve countdown and individual stats', () => {
  const other = boardCard(enemy, { defense: 2 })
  const ally1 = { ...token }, ally2 = { ...token }, untouched = { ...token, countdown: 1 }
  const a = boardCard(soldier)
  const { links } = transition('テスト兵をプレイ（自陣『小さな壁(カウント2)』、自陣『小さな壁(カウント2)』、敵『守備隊(3/2)』を破壊）',
    { own: [untouched, ally1, ally2], other: [other, boardCard(enemy)], hand: [soldier] },
    { own: [untouched, a], other: [boardCard(enemy)] })
  assert.deepEqual(links.map(l => l.to.before), [ally1, ally2, other])
  assert.deepEqual(links.map(l => l.to.seat), [0, 0, 1])
  assert.ok(links.every(l => l.kind === 'effect' && l.from.before === soldier && l.from.after === a && !l.inferred))
})

test('spell choices can target a leader, the player’s own hand, or a particular copy', () => {
  const a = boardCard(enemy), b = boardCard(enemy, { attack: 5 })
  const before = { hand: [spell, soldier], other: [a, b] }
  const after = { other: [a] }
  const roles = desc => transition(`テストの魔法をプレイ（${desc}）`, before, after).links.map(l => l.to)
  const targets = roles('『テスト兵』を捨てる、対象：敵『守備隊(5/3)』')
  assert.equal(targets.find(t => t.zone === 'hand').before, soldier)
  assert.equal(targets.find(t => t.zone === 'board').before, b)
  assert.deepEqual(roles('対象：相手リーダー'), [{ seat: 1, zone: 'leader' }])
  assert.deepEqual(roles('対象：自分のリーダー'), [{ seat: 0, zone: 'leader' }])
  assert.deepEqual(roles('対象：敵『守備隊(1/1)』'), [])
})

const random = '对对手的战场上的随机1个随从造成3点伤害。'
const play = 'テストの魔法をプレイ'

test('random effects use positive targeting evidence and a visible affected candidate', () => {
  const a = boardCard(enemy), b = boardCard(enemy, { attack: 2 })
  const before = { hand: [spell], other: [a, b] }
  const after = { other: [a] }
  const fromLog = transition(play + '（モード1：相手の場のフォロワーからランダム1枚に3ダメージ）', before, after)
  const fromCard = transition(play, before, after, random)
  for (const { links } of [fromLog, fromCard]) {
    assert.equal(links.length, 1)
    assert.equal(links[0].to.before, b)
    assert.equal(links[0].kind, 'random')
    assert.equal(links[0].inferred, true)
  }
  const shield = boardCard(enemy, { keywords: 'バリア' })
  const blocked = transition(play, { hand: [spell], other: [shield] }, after, random)
  assert.equal(blocked.links[0].to.before, shield)
})

test('never draw a random link for a board wipe, unrelated trigger, unused mode or ambiguous hit', () => {
  const a = boardCard(enemy), b = boardCard(soldier)
  const before = { hand: [spell], other: [a, b] }
  const after = { other: [b] }
  for (const skill of ['', '对对手的战场上的所有随从造成3点伤害。', '召唤随机1个随从。', '【谢幕曲】' + random]) {
    assert.deepEqual(transition(play, before, after, skill).links, [])
  }
  assert.deepEqual(transition(play + '（モード2：回復）', before, after, '（1）' + random + '\n（2）回复生命值。').links, [])
  assert.deepEqual(transition(play, before, {}, random).links, [])
  assert.deepEqual(transition(play, before, before, random).links, [])
  const [choice] = transition(play + '（対象：敵『守備隊』）',
    { hand: [spell], other: [a, { ...a }] }, {}).links
  assert.equal(choice.to.before, a)
  assert.equal(choice.inferred, true)
})

test('a discard choice and a random damage event can coexist without claiming collateral damage', () => {
  const a = boardCard(enemy), b = boardCard(soldier)
  const { links } = transition('テスト兵をプレイ（エクストラPP使用、『小さな壁』を捨てる）',
    { hand: [soldier, token], other: [a] }, { own: [b] },
    '【入场曲】选择自己的1张手牌，舍弃该手牌。' + random, soldier)
  assert.deepEqual(links.map(l => [l.kind, l.to.before]), [['effect', token], ['random', a]])
  assert.ok(links.every(l => l.from.after === b))
})

test('the source of an amulet trigger is the reacting follower and not the activated amulet', () => {
  const a = boardCard(enemy), actor = boardCard(soldier)
  const { links } = transition('小さな壁をアクト', { own: [actor, token], other: [a] }, { own: [actor] },
    '自己【启动】护符时，' + random, soldier)
  assert.equal(links.length, 1)
  assert.equal(links[0].from.before, actor)
  assert.equal(links[0].to.before, a)
})

test('an unqualified name and a qualified copy in the same action both resolve', () => {
  const first = boardCard(enemy), other = boardCard(enemy, { attack: 4 })
  const { links } = transition('テストの魔法をプレイ（敵『守備隊』、敵『守備隊(4/3)』を破壊）',
    { hand: [spell], other: [first, other] }, {})
  assert.deepEqual(new Set(links.map(l => l.to.before)), new Set([first, other]))
})
