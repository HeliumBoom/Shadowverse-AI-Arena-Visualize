export const ids = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
]
export const makeCard = (id, name, patch = {}) => ({
  index: 0, name, cardId: id, type: 'follower', cost: 1,
  keywords: '', isEvolved: false, isSuperEvolved: false, attacksThisTurn: 0,
  ...patch,
})
const name = 'テスト兵'
export const soldier = makeCard(11011110, name)
export const spell = makeCard(11011310, 'テストの魔法', { type: 'spell', cost: 3 })
export const enemy = makeCard(11041120, '守備隊', { cost: 2 })
export const token = makeCard(90011110, '小さな壁', { type: 'amulet', cost: 1, countdown: 2 })
export const boardCard = (c, patch) => ({ ...c, attack: 3, defense: 3, maxDefense: 3, ...patch })
const packCard = (card, n, label) => ({
  common: {
    card_id: card.cardId, name: label, cost: card.cost, card_image_hash: String(n).repeat(32),
    atk: 3, life: 3, class: 1, is_token: n === 4,
    type: card.type === 'spell' ? 4 : card.type === 'amulet' ? 2 : 1,
    skill_text: '【<color=Keyword>入场曲</color>】<hr><ev>测试_1</ev>',
  },
  evo: { card_image_hash: String(n + 4).repeat(32), skill_text: '进化后能力' },
})
export const pack = { data: { card_details: {
  [soldier.cardId]: packCard(soldier, 1, '测试士兵'),
  [spell.cardId]: packCard(spell, 2, '测试魔法'),
  [enemy.cardId]: packCard(enemy, 3, '防卫队'),
  [token.cardId]: packCard(token, 4, '小壁垒'),
} } }

function player(i) {
  return {
    agentName: i ? 'Rival' : '<img src=x onerror="window.hacked=true">very_long_name',
    life: 20, maxLife: 20, turnCount: 0, handCount: 4, deckCount: 36, graveyardCount: 0,
    ep: 2, sep: 2, pp: 0, maxPp: 0, availablePp: 0, board: [], combo: 0, rally: 0, showRally: true,
    crests: [{ name: '信仰：テスト兵', faith: 2, stage: 1 }], destroyedFollowerCardIds: [],
  }
}

export function sample(id = ids[0]) {
  const steps = [
    ['mulligan_first', 0, '試合開始・初手ドロー', null, 'start'],
    ['mulligan_second', 0, '先攻がマリガンで 0 枚交換', 0, 'mulligan'],
    ['playing', 0, '後攻がマリガンで 1 枚交換', 1, 'mulligan'],
    ['playing', 0, name + 'をプレイ', 0, 'move'],
    ['playing', 1, '先攻がターン終了', 0, 'end_turn'],
    ['playing', 1, '守備隊をプレイ', 1, 'move'],
    ['playing', 2, '後攻がターン終了', 1, 'end_turn'],
    ['playing', 2, name + '(3/3)を超進化', 0, 'move'],
    ['playing', 2, name + '(6/6)で守備隊を攻撃', 0, 'move'],
    ['finished', 2, name + '(6/6)でリーダーを攻撃', 0, 'move'],
  ]
  const replayFrames = steps.map(([phase, turnCount, description], seq) => {
    const first = player(0), second = player(1)
    if (seq > 1) Object.assign(first, { turnCount: seq < 6 ? 1 : 2, pp: seq > 2 ? 0 : 1, maxPp: seq < 6 ? 1 : 2 })
    if (seq > 3) Object.assign(second, { turnCount: 1, maxPp: 1, canUseExtraPp: seq === 4 })
    if (seq >= 3) first.board = [
      boardCard(soldier, { keywords: '突進 必殺' }),
      boardCard(soldier, { index: 1, keywords: '突進 ドレイン', ...(seq >= 7 && {
        isEvolved: true, isSuperEvolved: true, attack: 6, defense: 6, maxDefense: 6, attacksThisTurn: seq >= 8 ? seq - 7 : 0,
      }) }),
    ]
    if (seq >= 5 && seq < 8) second.board = [boardCard(enemy, { keywords: '守護' }), token]
    if (seq >= 8) {
      second.board = [token]
      second.destroyedFollowerCardIds = [enemy.cardId]
      second.life = seq === 8 ? 6 : 0
    }
    const firstHand = Array.from({ length: seq < 3 ? 4 : 9 }, (_, i) => i % 2 ? soldier : spell)
    const secondHand = seq > 4 ? [spell] : [enemy, spell, enemy, spell]
    first.handCount = firstHand.length
    second.handCount = secondHand.length
    return { seq, turnCount, phase, description, first, second, firstHand, secondHand }
  })
  const logs = steps.slice(1).map(([, , description, seat, actionType], seq) => ({ seq, seat, description, actionType }))
  return {
    gameId: id, status: 'finished', handsRevealed: true, replayFrames,
    current: replayFrames.at(-1), logs, actionCount: logs.length, winnerSeat: 0,
  }
}
