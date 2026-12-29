import { cardMeta } from './catalog.js'
import { activeLines } from './effects.js'
import { SIDES, keywords, signed } from './replay.js'

function abilityText({ action, step, targets: { origin }, catalog, replay }) {
  if (!origin || !['play', 'act', 'super', 'evolve'].includes(action.kind)) return ''
  const card = (action.amulet ? origin.after : origin.before || origin.after) || { cardId: replay.names.get(action.source) }
  const meta = cardMeta(catalog, card)
  if (action.accelerate) {
    const spell = meta?.accelerate
    return spell?.skill ? `【激奏${spell.cost == null ? '' : ' ' + spell.cost}】${spell.skill}` : action.text
  }
  if (action.detail?.includes('模式 ')) return action.detail
  const lines = activeLines(meta, action, origin, step).filter(Boolean)
  return lines.join(' ') || action.detail || ''
}

const delta = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? b - a : 0

// Report observable changes once, even if several effects share a snapshot.
// A change to the defence limit is not an independent hit or heal.
function cardChange(old, card, seat, zone, index) {
  const hand = zone === 'hand'
  const power = hand ? delta(old.atkMod, card.atkMod) : delta(old.attack, card.attack)
  const limit = hand ? delta(old.defMod, card.defMod) : delta(old.maxDefense, card.maxDefense)
  const health = hand || limit ? 0 : delta(old.defense, card.defense)
  const evolve = (card.isEvolved && !old.isEvolved) || (card.isSuperEvolved && !old.isSuperEvolved)
  const notes = []
  if (power && limit) notes.push(`攻防 ${signed(power)}/${signed(limit)}`)
  else if (power) notes.push('攻击 ' + signed(power))
  else if (limit) notes.push((hand ? '生命 ' : '上限 ') + signed(limit))
  for (const [key, label] of [['cost', '费用'], ['boosts', '增幅'], ['countdown', '倒计数'], ['stackCount', '堆叠']]) {
    const diff = delta(old[key], card[key])
    if (diff) notes.push(label + ' ' + (key === 'boosts' ? signed(diff) : `${old[key]}→${card[key]}`))
  }
  const from = keywords(old), to = keywords(card)
  const barrier = from.includes('屏障') && !to.includes('屏障')
  for (const k of from) if (!to.includes(k) && k !== '屏障') notes.push('失去' + k)
  for (const k of to) if (!from.includes(k)) notes.push('获得' + k)
  if (barrier) notes.push('失去屏障')
  if (!health && !evolve && !notes.length) return
  return { old, card, seat, zone, index, notes, health, evolve, barrier }
}

// Destruction has an id list. Banishment only has a counter. Do not
// attribute a net banishment to an arbitrary member of a mixed exit.
export function exitKinds(step, seat, used, handExits) {
  const { board, destroyed, hand } = step.changes[seat]
  const kinds = new Map()
  const side = SIDES[seat]
  const banished = delta(step.prev[side].banishedCount, step.frame[side].banishedCount)
  const pending = []
  for (const card of board.left) {
    if (used.has(card)) continue
    const copies = board.left.filter(c => c.cardId === card.cardId)
    const count = destroyed.filter(id => id === card.cardId).length
    if (count >= copies.length) kinds.set(card, 'destroy')
    else pending.push(card)
  }
  pending.push(...hand.left.filter(c => !used.has(c) && !handExits.has(c)))
  if (banished && banished === pending.length) {
    for (const c of pending) kinds.set(c, 'banish')
  }
  return kinds
}

export function timeline(view) {
  const { step, action, targets, hidden } = view
  const states = []
  let events = 0
  for (const [seat, side] of SIDES.entries()) {
    const changes = step.changes[seat]
    if (changes.life) events++
    if (changes.lifeLimit) states.push({ seat, zone: 'leader',
      notes: [`生命上限 ${step.prev[side].maxLife}→${step.frame[side].maxLife}`] })
    for (const zone of hidden ? ['board'] : ['board', 'hand']) {
      const diff = changes[zone]
      const row = zone === 'board' ? step.frame[side].board : step.frame[side + 'Hand']
      events += diff.arrived.length + diff.left.length
      for (const [i, old] of diff.previous) {
        const state = cardChange(old, row[i], seat, zone, i)
        if (state) states.push(state)
      }
    }
  }
  const skill = abilityText(view)
  const attack = action.kind === 'attack'
  const directed = view.routes.some(r => r.kind !== 'random')
  const randomMaterial = view.routes.some(r => r.kind === 'random' && r.link.to.exit)
  const random = view.routes.some(r => r.kind === 'random') || targets.highlights.some(p => !hidden || p.zone !== 'hand')
  const material = targets.links.some(l => l.to.exit || l.from.exit) && !hidden
  const cast = action.kind === 'play'
  const ability = cast ? 390 : ['evolve', 'super'].includes(action.kind) ? 400 : 40
  const reading = skill ? Math.min(850, 410 + skill.length * 10) : 0
  const aim = ability + reading
  const triggers = random ? targets.triggers || new Set() : new Set()
  const early = new Set()
  if (cast && targets.origin?.after && !targets.origin.stacked && !step.changes[step.seat].board.left.length) {
    for (const old of step.changes[step.seat].board.previous.values()) early.add(old)
  }
  const select = aim + (directed || randomMaterial ? 265 : 0)
  const resolved = select + (material ? 290 : 0)
  // No per-target sequencing. Move the whole group only when it depends
  // on an entry trigger or an explicitly earlier discard.
  const discardFirst = material && !randomMaterial && /舍弃[^。]*。[^。]*随机/.test(skill)
  const randomAim = triggers.size ? resolved + 390 : discardFirst ? resolved : aim
  const impact = attack ? 370 : Math.max(resolved, random ? randomAim + 265 : 0)
  const sort = impact + 150
  const status = sort + 255
  const notes = states.filter(s => s.notes.length)
  const linger = notes.length ? Math.min(1180, 700 + notes.length * 90) : 0
  const detail = Math.min(400, 50 * (events + states.length + view.routes.length))
  const duration = Math.max(1050, impact + 860 + detail, status + linger + 280)
  return { skill, ability, reading, aim, randomAim, select, impact, sort, status, linger, states, duration, triggers, early }
}
