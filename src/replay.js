import { describe, matches } from './actions.js'

export const SIDES = ['first', 'second']
export const SEATS = ['先手', '后手']
export const TYPE = { follower: '随从', spell: '法术', amulet: '护符' }
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
export const signed = n => n > 0 ? '+' + n : String(n)
export const list = value => Array.isArray(value) ? value : []

export function route(url) {
  const { pathname, searchParams } = new URL(url)
  const path = /^\/games\/([a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})\/?$/i.exec(pathname)
  if (!path) return null
  const seq = searchParams.get('seq')
  return {
    id: path[1],
    seq: /^\d+$/.test(seq ?? '') ? Number(seq) : null,
  }
}

export function stepUrl(url, logSeq) {
  const result = new URL(url)
  if (logSeq == null) result.searchParams.delete('seq')
  else result.searchParams.set('seq', logSeq)
  return result.href
}

export const opening = frame => frame.phase?.startsWith('mulligan')
export function activeSeat(frame) {
  if (frame.phase === 'finished') return null
  if (opening(frame)) return frame.phase === 'mulligan_second' ? 1 : 0
  return frame.turnCount % 2
}

export function turnLabel(frame) {
  if (opening(frame)) return '起手换牌'
  const seat = frame.turnCount % 2
  return `第 ${frame[SIDES[seat]].turnCount || Math.floor(frame.turnCount / 2) + 1} 回合 · ${SEATS[seat]}`
}

const KEYWORDS = {
  '疾走': '疾驰', '突進': '突进', '守護': '守护', '守護無視': '无视守护',
  '必殺': '毁灭', 'ドレイン': '虹吸', 'オーラ': '灵气', 'バリア': '屏障',
  '威圧': '威慑', '潜伏': '潜行', '強制対象': '强制目标', '指定攻撃': '指定攻击',
  '場を離れるとき消滅': '离场时消失', '2回攻撃': '可攻击两次',
  '攻撃不能': '无法攻击', '破壊耐性': '破坏抗性', 'ダメージ耐性': '伤害抗性',
}
export function keywords(card) {
  return String(card.keywords || '').trim().split(/\s+/).filter(Boolean).map(k => KEYWORDS[k] || k)
}

// The replay lists survivors in order. A nearest-slot match can swap two
// identical copies and even cross unrelated cards. Align the whole row first,
// then prefer the survivors with the fewest changes among equally long matches.
const traits = ['isEvolved', 'isSuperEvolved', 'cost', 'attack', 'defense', 'keywords',
  'attacksThisTurn', 'actedThisTurn', 'boosts', 'countdown', 'atkMod', 'defMod', 'fused']

export function diffZone(before, after, removedIds = [], forced = new Set()) {
  // New copies are appended. A logged exit consumes one old copy, even
  // when a last word replaces it before the next snapshot is taken.
  const remaining = new Map()
  for (const { cardId } of before) remaining.set(cardId, (remaining.get(cardId) || 0) + 1)
  for (const id of removedIds) remaining.set(id, (remaining.get(id) || 0) - 1)
  const eligible = after.map(({ cardId }) => {
    const count = remaining.get(cardId) || 0
    if (count <= 0) return false
    remaining.set(cardId, count - 1)
    return true
  })
  const n = before.length, m = after.length
  const scores = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  const match = (i, j) => {
    const a = before[i], b = after[j]
    if (!eligible[j] || forced.has(a) || a.cardId !== b.cardId || a.type !== b.type) return -1
    const penalty = traits.reduce((cost, k) => cost + Number(a[k] !== b[k]), 0)
    return scores[i + 1][j + 1] + 1 + traits.length * Math.min(n, m) - penalty
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      scores[i][j] = Math.max(match(i, j), scores[i + 1][j], scores[i][j + 1])
    }
  }
  const previous = new Map(), left = [], ambiguous = new Set()
  let i = 0, j = 0
  while (i < n && j < m) {
    const best = scores[i][j]
    if (scores[i + 1][j] === best) {
      // On a genuine tie, simulate the leftmost feasible departure.
      if (match(i, j) === best) ambiguous.add(before[i])
      left.push(before[i++])
    } else if (match(i, j) === best) {
      previous.set(j++, before[i++])
    } else j++
  }
  return { previous, left: left.concat(before.slice(i)), ambiguous,
    arrived: after.filter((_, k) => !previous.has(k)) }
}

function diffHand(before, after, action, catalog, old, deck) {
  // Reserve the logged source and materials before comparing the remaining
  // hand. Same-name redraws at the tail must not silently undo their exits.
  const exits = (action?.refs || []).filter(r => r.exit && !r.enemy)
  if (action?.kind === 'play') exits.unshift(action.origin)
  const ids = [], forced = new Set()
  for (const ref of exits) {
    const options = before.filter(c => matches(c, ref, catalog))
    if (!options.length) continue
    ids.push(options[0].cardId)
    if (options.length === 1) forced.add(options[0])
  }
  const diff = diffZone(before, after, ids, forced)
  if (action?.kind === 'swap' && action.count != null) {
    // A name present on both sides of a mulligan doesn't tell us whether
    // that card was kept or redrawn. Only animate the known net exchanges.
    diff.unconfirmed = new Set()
    for (const card of diff.arrived) {
      const same = diff.left.find(c => c.cardId === card.cardId && !diff.unconfirmed.has(c))
      if (same) diff.unconfirmed.add(same).add(card)
    }
    diff.anonymous = Math.max(0, action.count - diff.arrived.length + diff.unconfirmed.size / 2)
  }
  if (action?.kind !== 'play' || action.amulet) return diff
  const skill = catalog?.get(ids[0])?.skill || ''
  // Deck deltas are net changes. Only apply a printed shuffle / insertion
  // when the actual hand and deck counts agree with the whole effect.
  const redraw = skill.match(/【入场曲】使自己的所有手牌返回牌组。抽取(\d+)张卡牌/)
  if (redraw && after.length === Number(redraw[1]) && deck === before.length - 1 - after.length) {
    return { ...diffZone(before, []), arrived: after, redraw: true }
  }
  const insert = skill.match(/将(\d+)张『[^』]+』加入牌组。(若为【觉醒】，则)?抽取(\d+)张卡牌/)
  if (insert && (!insert[2] || old.maxPp >= 7) && diff.arrived.length === Number(insert[3]) &&
      deck === Number(insert[1]) - Number(insert[3])) diff.inserted = Number(insert[1])
  return diff
}

function getChanges(frame, prev, side, action, catalog) {
  const p = frame[side], old = prev?.[side] || p
  const cards = frame[side + 'Hand']
  const deck = p.deckCount - old.deckCount
  const hand = diffHand(prev ? prev[side + 'Hand'] : cards, cards, action, catalog, old, deck)
  const overflow = p.handCount === 9 && old.handCount === 9 && cards.length === 9 &&
    !hand.arrived.length && !hand.left.length && deck === -1 && p.graveyardCount - old.graveyardCount === 1
  const destroyed = list(p.destroyedFollowerCardIds).slice(list(old.destroyedFollowerCardIds).length)
  return {
    destroyed,
    life: p.life - old.life,
    board: diffZone(old.board, p.board, destroyed),
    hand, overflow, deck,
    pp: p.pp - old.pp,
  }
}

function normalizeFrame(frame, revealed) {
  if (!frame?.first || !frame?.second) throw Error('这场对局的场面数据不完整。')
  const clean = { ...frame }
  for (const side of SIDES) {
    const p = frame[side]
    if (!Array.isArray(p.board)) throw Error('无法识别这场对局的战场格式。')
    clean[side] = { ...p, crests: list(p.crests) }
    // Never infer concealed cards from changes in deck size or future logs.
    clean[side + 'Hand'] = revealed ? list(frame[side + 'Hand']) : []
  }
  return clean
}

export function makeReplay(game, catalog) {
  const history = list(game?.replayFrames)
  const source = history.length ? history : game?.current ? [game.current] : []
  if (!source.length) throw Error('网站暂未提供可用的场面快照。')
  const logs = new Map(list(game.logs).map(log => [log.seq, log]))
  const frames = source.map(f => normalizeFrame(f, game.handsRevealed === true))
  const names = new Map()
  const turns = []
  const faceAttacks = SIDES.map(() => new Set())
  const endCounts = new WeakMap()
  const steps = frames.map((frame, i) => {
    const prev = frames[i - 1]
    // Snapshot 0 precedes the first action. A link with ?seq=0 means snapshot 1.
    const logSeq = (frame.seq ?? i) - 1
    const log = logs.get(logSeq)
    const seat = log?.seat ?? (prev ? activeSeat(prev) : null)
    const desc = frame.description || log?.description || ''
    const step = { index: i, frame, prev, seat, logSeq: logSeq >= 0 ? logSeq : null, desc, type: log?.actionType }
    const action = describe(step)
    const label = turnLabel(frame)
    if (!i || label !== turns.at(-1).label) turns.push({ index: i, label })
    for (const side of SIDES) {
      for (const c of [...frame[side].board, ...frame[side + 'Hand']]) {
        if (c.name && c.cardId) names.set(c.name, c.cardId)
      }
    }
    const changes = SIDES.map((side, i) => getChanges(frame, prev, side, prev && seat === i ? action : null, catalog))
    if (prev && SIDES[seat]) {
      const actor = prev[SIDES[seat]]
      step.hitLeaderLastTurn = faceAttacks[seat].has(actor.turnCount - 1)
      if (action.kind === 'attack' && action.leader) faceAttacks[seat].add(actor.turnCount)

      // Track the number of actual turn ends seen by each permanent. Its
      // countdown can change independently when an amulet is activated.
      if (step.type === 'end_turn' || desc.endsWith('がターン終了')) {
        step.endStages = new Map()
        for (const card of actor.board) {
          if (endCounts.has(card)) step.endStages.set(card, endCounts.get(card) + 1)
        }
      }
      for (const [i, side] of SIDES.entries()) {
        frame[side].board.forEach((card, j) => {
          const old = changes[i].board.previous.get(j)
          if (!old) endCounts.set(card, 0)
          else if (endCounts.has(old)) endCounts.set(card, step.endStages?.get(old) ?? endCounts.get(old))
        })
      }
    }
    return { ...step, turn: turns.length - 1, changes }
  })
  return {
    game, steps, turns, names, hasHistory: history.length > 0,
    live: game.status === 'playing', last: steps.length - 1,
    atSeq(seq) {
      if (seq == null) return 0
      const i = steps.findIndex(s => s.logSeq != null && s.logSeq >= seq)
      return i < 0 ? steps.length - 1 : i
    },
  }
}

export function turnJump(replay, index, dir) {
  const { steps, turns, last } = replay
  const turn = steps[index].turn
  if (dir > 0) return turns[turn + 1]?.index ?? last
  return index > turns[turn].index ? turns[turn].index : turns[turn - 1]?.index ?? 0
}

export function outcome(game) {
  if (game.isAborted) return '对局中止'
  if (game.winnerSeat === 0 || game.winnerSeat === 1) return SEATS[game.winnerSeat] + '获胜'
  return game.turnCount >= 80 ? '双方落败' : '平局'
}

export function changeSummary(step, translate, showHand) {
  if (!step.prev) return []
  const summary = []
  const names = cards => {
    const counts = new Map()
    for (const c of cards) counts.set(c.name, (counts.get(c.name) || 0) + 1)
    return [...counts].map(([name, n]) => translate(name) + (n > 1 ? ' ×' + n : '')).join('、')
  }
  for (const [i, { board, hand, overflow }] of step.changes.entries()) {
    if (overflow) summary.push(`${SEATS[i]}手牌已满 · 爆牌 1 张（推断）`)
    if (showHand && hand.anonymous) summary.push(`${SEATS[i]}另换 ${hand.anonymous} 张 · 牌名不明`)
    if (board.arrived.length) summary.push(`${SEATS[i]}入场 · ${names(board.arrived)}`)
    if (board.left.length) summary.push(`${SEATS[i]}离场 · ${names(board.left)}`)
    const known = hand.arrived.filter(c => !hand.unconfirmed?.has(c))
    if (showHand && known.length) summary.push(`${SEATS[i]}入手 · ${names(known)}`)
  }
  return summary
}
