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
  'attacksThisTurn', 'actedThisTurn', 'boosts', 'countdown', 'atkMod', 'defMod', 'fused',
  'maxDefense', 'cantAttack', 'playedThisTurn']

export function diffZone(before, after, removedIds = [], forced = new Set(), later) {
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
    // The counter may be missing in an intermediate frame. A later
    // confirmed use gives an upper bound, never a reason to change
    // the recorded board or assign an action to an identical sibling.
    const proof = later?.get(b)
    const mismatch = traits.reduce((cost, k) => {
      const value = b[k] == null && proof?.named?.[k] != null ? proof.named[k] : b[k]
      return cost + Number(a[k] !== value)
    }, 0)
    const turn = b.playedThisTurn ?? proof?.playedThisTurn
    const conflict = a.boosts > (b.boosts ?? proof?.boosts) ||
      a.isEvolved && (b.isEvolved ?? proof?.isEvolved) === false ||
      later && (a.attacksThisTurn > (b.attacksThisTurn ?? proof?.attacksThisTurn) ||
        turn != null && a.playedThisTurn != null && a.playedThisTurn !== turn)
    const penalty = mismatch + (conflict ? traits.length : 0)
    return scores[i + 1][j + 1] + 1 + 2 * traits.length * Math.min(n, m) - penalty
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

// Only carry constraints backwards through a known survivor. A later
// activation describes that instance, not every copy bearing the same id.
// Never carry mutable stats (damage, cost, keywords) across other actions.
function traceActions(step, action, later, catalog) {
  const earlier = new Map()
  const { prev, frame, seat, changes } = step
  if (!prev || prev.turnCount !== frame.turnCount || opening(prev)) return earlier
  const references = [...(action.refs || [])]
  if (action.origin) references.push({ ...action.origin, zone: ['play', 'fuse'].includes(action.kind) ? 'hand' : 'board', actor: true })
  for (const [owner, side] of SIDES.entries()) {
    for (const zone of ['hand', 'board']) {
      const diff = changes[owner][zone]
      const oldRow = zone === 'hand' ? prev[side + 'Hand'] : prev[side].board
      const row = zone === 'hand' ? frame[side + 'Hand'] : frame[side].board
      const unclear = new Set([...diff.ambiguous].map(c => c.cardId))
      const survivors = new Map([...diff.previous].map(([j, old]) => [old, row[j]]))
      const exact = new Map()
      for (const ref of references) {
        if (ref.zone !== zone || owner !== (ref.enemy ? 1 - seat : seat)) continue
        let candidates = oldRow.filter(c => matches(c, ref, catalog))
        if (ref.actor && candidates.length > 1) {
          const marked = candidates.filter(c => {
            const after = survivors.get(c)
            if (!after) return false
            if (action.kind === 'attack') return after.attacksThisTurn > c.attacksThisTurn
            if (['evolve', 'super'].includes(action.kind)) return after.isEvolved && !c.isEvolved
            return false
          })
          if (marked.length === 1) candidates = marked
        }
        if (candidates.length === 1) exact.set(candidates[0], ref)
      }
      for (const old of oldRow) {
        const card = survivors.get(old), ref = exact.get(old)
        if (!card || unclear.has(old.cardId)) {
          // Even a departing card can be qualified by this log. Never
          // transfer facts from a new copy or an uncertain continuation.
          if (ref) earlier.set(old, { named: ref })
          continue
        }
        const next = later.get(card)
        if (!ref && !next) continue
        const result = {
          // A named stat line applies only to the immediately preceding
          // snapshot. Do not forward the next log's mutable qualifiers.
          named: ref,
          playedThisTurn: old.playedThisTurn ?? card.playedThisTurn ?? next?.playedThisTurn,
          isEvolved: old.isEvolved ?? card.isEvolved ?? next?.isEvolved,
          attacksThisTurn: old.attacksThisTurn ?? card.attacksThisTurn ?? next?.attacksThisTurn,
          boosts: old.boosts ?? card.boosts ?? next?.boosts,
        }
        if (ref?.actor && action.kind === 'attack' && old.attacksThisTurn == null && result.attacksThisTurn > 0) {
          result.attacksThisTurn--
        }
        if (ref?.actor && ['evolve', 'super'].includes(action.kind) && card.isEvolved) result.isEvolved = false
        earlier.set(old, result)
      }
    }
  }
  return earlier
}

function diffHand(before, after, action, catalog, old, deck, later) {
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
  const diff = diffZone(before, after, ids, forced, later)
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
  if (action?.kind !== 'play' || action.amulet || action.accelerate) return diff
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

// When several countdown amulets tick together, equality of the old
// and new numbers can be misleading (e.g. 1,1,2 → 1). Require a known
// trigger, the full ordered remainder and the exact destruction count.
function expiredAmulets(old, player, destroyed, action, hand, catalog) {
  const expired = new Set()
  for (const id of new Set(destroyed)) {
    const copies = old.board.filter(c => c.cardId === id && c.countdown > 0)
    if (copies.length < 2) continue
    if (player.turnCount === old.turnCount) {
      const spell = action?.kind === 'play' && !action.amulet &&
        (action.accelerate || hand.left.some(c => c.name === action.source && c.type === 'spell'))
      if (!spell || !catalog?.get(id)?.skill?.includes('自己使用法术时，本护符的倒计数-1。')) continue
    }
    const remaining = copies.filter(c => c.countdown > 1)
    const actual = player.board.filter(c => c.cardId === id)
    if (actual.length !== remaining.length || destroyed.filter(x => x === id).length !== copies.length - remaining.length ||
        remaining.some((c, i) => c.countdown - 1 !== actual[i].countdown)) continue
    for (const c of copies) if (c.countdown === 1) expired.add(c)
  }
  return expired
}

function getChanges(frame, prev, side, action, catalog, later) {
  const p = frame[side], old = prev?.[side] || p
  const cards = frame[side + 'Hand']
  const deck = p.deckCount - old.deckCount
  const hand = diffHand(prev ? prev[side + 'Hand'] : cards, cards, action, catalog, old, deck, later)
  const overflow = p.handCount === 9 && old.handCount === 9 && cards.length === 9 &&
    !hand.arrived.length && !hand.left.length && deck === -1 && p.graveyardCount - old.graveyardCount === 1
  const destroyed = list(p.destroyedFollowerCardIds).slice(list(old.destroyedFollowerCardIds).length)
  const expired = expiredAmulets(old, p, destroyed, action, hand, catalog)
  return {
    destroyed,
    life: p.life - old.life,
    lifeLimit: Number.isFinite(p.maxLife) && Number.isFinite(old.maxLife) ? p.maxLife - old.maxLife : 0,
    board: diffZone(old.board, p.board, destroyed, expired, later),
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
  const actions = []
  const steps = frames.map((frame, i) => {
    const prev = frames[i - 1]
    // Snapshot 0 precedes the first action. A link with ?seq=0 means snapshot 1.
    const logSeq = (frame.seq ?? i) - 1
    const log = logs.get(logSeq)
    const seat = log?.seat ?? (prev ? activeSeat(prev) : null)
    const desc = frame.description || log?.description || ''
    const step = { index: i, frame, prev, seat, logSeq: logSeq >= 0 ? logSeq : null, desc, type: log?.actionType }
    actions.push(describe(step))
    const label = turnLabel(frame)
    if (!i || label !== turns.at(-1).label) turns.push({ index: i, label })
    for (const side of SIDES) {
      for (const c of [...frame[side].board, ...frame[side + 'Hand']]) {
        if (c.name && c.cardId) names.set(c.name, c.cardId)
      }
    }
    return { ...step, turn: turns.length - 1 }
  })
  let later = new Map()
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i], { frame, prev, seat } = step
    const sameTurn = prev && frame.turnCount === prev.turnCount && !opening(prev)
    step.changes = SIDES.map((side, j) => getChanges(frame, prev, side,
      prev && seat === j ? actions[i] : null, catalog, sameTurn ? later : null))
    if (game.status !== 'playing') later = traceActions(step, actions[i], later, catalog)
  }
  for (const step of steps) {
    const { frame, prev, seat, desc, changes } = step
    const action = actions[step.index]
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
  }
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
