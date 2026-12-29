import { cardMeta } from './catalog.js'
import { SIDES } from './replay.js'

// Only consider clauses with an actual object of a selection. In particular,
// drawing / summoning a random card and damaging *all* enemies are not targets.
function boardRule(line, from) {
  const jp = line.match(/(相手|自分)の場の(フォロワー|アミュレット|カード)(?:から|の中から|の)?ランダム\s*(\d+)\s*枚/)
  const cn = line.match(/(选择)?(对手|自己)的战场上的(随机)?(\d+)[个张]([^，。；]{0,22}?)(随从|护符|卡牌)/)
  if (!jp && !(cn && (cn[1] || cn[3]))) return
  const enemy = jp ? jp[1] === '相手' : cn[2] === '对手'
  const object = jp ? jp[2] : cn[6]
  const kind = jp || cn[3] ? 'random' : 'effect'
  const type = /随从|フォロワー/.test(object) ? 'follower' :
    /护符|アミュレット/.test(object) ? 'amulet' : undefined
  const damage = line.match(/(\d+|X)点伤害|(\d+|X)ダメージ/)
  return {
    from, seat: enemy ? 1 - from.seat : from.seat, zone: 'board', kind, type,
    count: Number(jp ? jp[3] : cn[4]), ward: cn?.[5].includes('【守护】'),
    damage: Boolean(damage), remove: /破坏|破壊|消失|消滅|返回手牌/.test(line),
  }
}

function handRule(line, from) {
  const m = line.match(/选择自己的(?:手牌中的(\d+)张|(\d+)张手牌)|自己的手牌中[^。]*?随机(\d+)张/)
  if (!m) return
  return {
    from, seat: from.seat, zone: 'hand', kind: m[3] ? 'random' : 'effect',
    count: Number(m[1] || m[2] || m[3]), remove: /舍弃|消失|返回牌组/.test(line),
    discard: line.includes('舍弃'),
  }
}

export function activeLines(meta, action, origin, step) {
  const lines = (meta?.skill || '').split('\n')
  const modes = new Set([...action.raw?.matchAll(/モード\s*(\d+)/g) || []].map(m => m[1]))
  const all = meta?.skill?.match(/若自己的战场上的卡牌的张数为(\d+)张或以上，则改为发动所有能力/)
  const allModes = action.kind === 'play' && all && step.prev[SIDES[step.seat]].board.length >= Number(all[1])
  const evolved = action.kind === 'evolve' || action.kind === 'super' ||
    (action.kind === 'play' && (origin.after?.isEvolved || origin.after?.isSuperEvolved))
  const active = lines.filter(line => {
    const option = line.match(/^（(\d+)）/)
    if (option) return allModes || modes.has(option[1])
    if (line.startsWith('【进化时】') || line.startsWith('本随从进化时')) return evolved
    if (line.startsWith('【超进化时】')) return action.kind === 'super'
    if (/^(费用\d+)?【启动】/.test(line)) return action.kind === 'act'
    if (action.kind !== 'play') return false
    if (line.startsWith('【爆能强化')) return step.desc.includes('エンハンス')
    if (/^(【入场曲】|本(?:随从|护符)进入战场时)/.test(line)) return true
    return meta?.type === 'spell' && !/^【(?:谢幕曲|魔力增幅时)】/.test(line)
  })
  if (active.some(line => line.includes('发动与【入场曲】相同的能力'))) {
    active.push(...lines.filter(line => line.startsWith('【入场曲】')))
  }
  return active
}

export function effectRules(step, action, catalog, origin, cards) {
  const rules = []
  const add = (line, from) => {
    const extra = step.hitLeaderLastTurn &&
      line.match(/若自己的随从在自己的上一回合中攻击过主战者，则改为发动(\d+)次/)
    for (const sentence of line.split(/[。；]/)) {
      const board = boardRule(sentence, from)
      const hand = handRule(sentence, from)
      if (board) {
        // Repeats bound the number of distinct candidates, not the actual
        // hit count. The replay does not list intermediate hit order.
        const times = sentence.match(/发动(\d+)次「/)
        if (times && board.kind === 'random') board.count *= Number((extra && extra[1]) || times[1])
        rules.push(board)
      }
      if (hand) rules.push(hand)
    }
  }
  const { seat } = step
  const arrivals = step.changes[seat].board.arrived
  const artifacts = step.frame[SIDES[seat]].artifactKindCardIds
  const newArtifact = arrivals.some(c => artifacts?.includes(c.cardId))
  if (origin) {
    const meta = cardMeta(catalog, action.amulet ? origin.after : origin.before || origin.after)
    const source = action.accelerate ? meta?.accelerate : meta
    if (action.raw) add(action.raw, origin)
    for (const line of activeLines(source, action, origin, step)) add(line, origin)
  }

  // A trigger belongs to the permanent which fired it, not the card used
  // in the log. Require the corresponding event in this same snapshot.
  const entrants = arrivals.map(after => after === origin?.after ? origin : { seat, zone: 'board', after })
  for (const p of [...cards[seat].board, ...entrants]) {
    const meta = cardMeta(catalog, p.before || p.after)
    if (!meta?.skill) continue
    const stage = step.endStages?.get(p.before)
    const sequence = stage && meta.skill.includes('自己的回合结束时，按顺序发动以下1个能力')
    for (const line of meta.skill.split('\n')) {
      if (sequence && line.startsWith(`（${stage}）`)) add(line, p)
      if (line.startsWith('自己的主战者回复时，若为自己的回合') && step.prev.turnCount % 2 === seat &&
          step.changes[seat].life > 0 && !step.endStages) add(line, p)
      if (step.endStages) continue
      if (action.kind === 'act' && origin.before?.type === 'amulet' && line.startsWith('自己【启动】护符时') ||
          newArtifact && line.startsWith('自己的创造物·随从进入战场时') ||
          !p.before && p !== origin && /^本(?:随从|护符)进入战场时/.test(line)) add(line, p)
    }
  }
  return rules
}
