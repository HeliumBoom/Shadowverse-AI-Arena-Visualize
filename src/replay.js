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
  '攻撃不能': '无法攻击', '破壊耐性': '破坏抗性', 'ダメージ耐性': '伤害抗性',
}
export function keywords(card) {
  return String(card.keywords || '').trim().split(/\s+/).filter(Boolean).map(k => KEYWORDS[k] || k)
}

// The server returns positions, not persistent ids. Match the least changed
// copies first so a removal on the left doesn't mark every survivor as new.
export function diffZone(before, after) {
  const pairs = []
  before.forEach((a, i) => after.forEach((b, j) => {
    if (a.cardId !== b.cardId) return
    const different = ['type', 'isEvolved', 'isSuperEvolved', 'cost', 'attack', 'defense',
      'keywords', 'attacksThisTurn', 'actedThisTurn', 'boosts', 'countdown']
      .reduce((n, k) => n + Number(a[k] !== b[k]), 0)
    pairs.push({ i, j, score: different * 20 + Math.abs(i - j) })
  }))
  const used = new Set()
  const previous = new Map()
  for (const { i, j } of pairs.sort((x, y) => x.score - y.score)) {
    if (used.has(i) || previous.has(j)) continue
    used.add(i)
    previous.set(j, before[i])
  }
  return {
    previous,
    arrived: after.filter((_, j) => !previous.has(j)),
    left: before.filter((_, i) => !used.has(i)),
  }
}

function diffHand(before, after, played) {
  // A play may add another copy of the very same card. If the original is
  // identifiable, remove it before matching, even when the net count is zero.
  const candidates = played ? before.filter(c => c.name === played) : []
  if (candidates.length !== 1) return diffZone(before, after)
  const original = candidates[0]
  const diff = diffZone(before.filter(c => c !== original), after)
  diff.left.push(original)
  return diff
}

function getChanges(frame, prev, side, played) {
  const p = frame[side], old = prev?.[side] || p
  const hand = frame[side + 'Hand']
  return {
    life: p.life - old.life,
    board: diffZone(old.board, p.board),
    hand: diffHand(prev ? prev[side + 'Hand'] : hand, hand, played),
    pp: p.pp - old.pp,
    deck: p.deckCount - old.deckCount,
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

export function makeReplay(game) {
  const history = list(game?.replayFrames)
  const source = history.length ? history : game?.current ? [game.current] : []
  if (!source.length) throw Error('网站暂未提供可用的场面快照。')
  const logs = new Map(list(game.logs).map(log => [log.seq, log]))
  const frames = source.map(f => normalizeFrame(f, game.handsRevealed === true))
  const names = new Map()
  const turns = []
  const steps = frames.map((frame, i) => {
    const prev = frames[i - 1]
    // Snapshot 0 precedes the first action. A link with ?seq=0 means snapshot 1.
    const logSeq = (frame.seq ?? i) - 1
    const log = logs.get(logSeq)
    const seat = log?.seat ?? (prev ? activeSeat(prev) : null)
    const desc = frame.description || log?.description || ''
    const played = desc.match(/^(.+?)を(?:(?:エンハンス|アクセラレート|結晶)で)?プレイ(?:（|$)/)?.[1]
    const label = turnLabel(frame)
    if (!i || label !== turns.at(-1).label) turns.push({ index: i, label })
    for (const side of SIDES) {
      for (const c of [...frame[side].board, ...frame[side + 'Hand']]) {
        if (c.name && c.cardId) names.set(c.name, c.cardId)
      }
    }
    return {
      index: i, frame, prev, seat, logSeq: logSeq >= 0 ? logSeq : null, desc,
      type: log?.actionType, turn: turns.length - 1,
      changes: SIDES.map((side, i) => getChanges(frame, prev, side, prev && seat === i ? played : null)),
    }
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
