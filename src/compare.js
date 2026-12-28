import { SIDES } from './replay.js'
import { effectRules } from './effects.js'

const unique = cards => cards.length === 1 ? cards[0] : undefined
const zoneCards = (frame, seat, zone) => zone === 'hand'
  ? frame[SIDES[seat] + 'Hand'] : frame[SIDES[seat]].board

function matches(card, ref) {
  return ['name', 'attack', 'defense', 'countdown'].every(k => ref[k] == null || ref[k] === card[k])
}

// A link stores both ends of a card's lifetime in this step. This keeps links
// attached across reordering, and preserves the identity of a departed target.
function positions(step, seat, zone) {
  const { previous } = step.changes[seat][zone]
  const survivors = new Map()
  for (const [i, old] of previous) survivors.set(old, zoneCards(step.frame, seat, zone)[i])
  return zoneCards(step.prev, seat, zone).map(before =>
    ({ seat, zone, before, after: survivors.get(before) }))
}

function findSource(step, action, cards) {
  const fromHand = action.kind === 'play'
  const zone = fromHand ? 'hand' : 'board'
  const candidates = cards[step.seat][zone].filter(p => matches(p.before, action.origin || { name: action.source }))
  const changed = candidates.filter(({ before: a, after: b }) => {
    if (fromHand) return !b
    if (!b) return false
    if (action.kind === 'attack') return b.attacksThisTurn > a.attacksThisTurn
    if (action.kind === 'act') return b.actedThisTurn && !a.actedThisTurn
    return b.isEvolved !== a.isEvolved || b.isSuperEvolved !== a.isSuperEvolved
  })
  const source = unique(candidates) || unique(changed) || unique(candidates.filter(p => !p.after))
  if (!fromHand) return source
  const fresh = step.changes[step.seat].board.arrived.filter(c => c.name === action.source)
  const played = unique(fresh) || unique(fresh.filter(c => c.playedThisTurn))
  // The hand is unavailable in some records. A publicly played spell can
  // still originate from its action icon, never from a guessed hand slot.
  return { seat: step.seat, zone, before: source?.before, after: played, action: true }
}

function changed({ before, after }) {
  return !after || ['attack', 'defense', 'maxDefense', 'keywords', 'countdown', 'stackCount',
    'cost', 'atkMod', 'defMod', 'boosts', 'type', 'isEvolved', 'isSuperEvolved']
    .some(k => after[k] !== before[k])
}

function namedTargets(refs, seat, cards) {
  const groups = new Map()
  for (const ref of refs) {
    const key = JSON.stringify(ref)
    if (!groups.has(key)) groups.set(key, { ref, count: 0 })
    groups.get(key).count++
  }
  const result = []
  // Resolve qualified copies first, so an unqualified second reference
  // cannot consume the only matching stat line or countdown.
  const specificity = group => Number(group.ref.attack != null || group.ref.countdown != null)
  for (const { ref, count } of [...groups.values()].sort((a, b) => specificity(b) - specificity(a))) {
    const owner = ref.enemy ? 1 - seat : seat
    if (ref.zone === 'leader') {
      result.push({ seat: owner, zone: 'leader' })
      continue
    }
    const all = cards[owner][ref.zone].filter(p => matches(p.before, ref) && !result.includes(p))
    const candidates = all.length === count ? all : all.filter(changed)
    if (candidates.length === count) result.push(...candidates)
  }
  return result
}

function affected(p, rule) {
  const { before, after } = p
  if (rule.type && before.type !== rule.type) return false
  if (rule.ward && !before.keywords?.includes('守護')) return false
  if (rule.damage) {
    if (!after) return true
    return after.defense < before.defense ||
      (before.keywords?.includes('バリア') && !after.keywords?.includes('バリア'))
  }
  if (rule.remove) return !after || after.type !== before.type
  return changed(p)
}

function addEffects(step, action, catalog, origin, cards, links) {
  const pending = new Map()
  for (const rule of effectRules(step, action, catalog, origin, cards)) {
    const { from, seat, zone, kind, count } = rule
    // An explicit reference takes precedence even if it was ambiguous.
    if (kind === 'effect' && action.refs.some(ref =>
      ref.zone === zone && (ref.enemy ? 1 - step.seat : step.seat) === seat)) continue
    const options = cards[seat][zone].filter(p => p.before !== from.before &&
      !(origin.action && p.before === origin.before) && affected(p, rule))
    // Damage and departure alone are not evidence of a random choice. First
    // require a relevant targeting clause. Never pick one arbitrary victim of
    // a simultaneous board wipe or assign unrelated collateral damage.
    if (!options.length || options.length > count) continue
    for (const to of options) {
      if (links.some(link => link.to === to)) continue
      const other = pending.get(to)
      if (other === null || other && other.from !== from) pending.set(to, null)
      else pending.set(to, { from, to, kind, inferred: true })
    }
  }
  for (const link of pending.values()) if (link) links.push(link)
}

export function compareTargets(step, action, catalog = new Map()) {
  const { prev, seat } = step
  const links = []
  if (!prev || ![0, 1].includes(seat) || !action.source) return { links }
  const cards = SIDES.map((_, i) => ({ board: positions(step, i, 'board'), hand: positions(step, i, 'hand') }))
  const origin = findSource(step, action, cards)
  const targets = namedTargets(action.refs || [], seat, cards)
  if (origin) {
    const kind = action.kind === 'attack' ? 'attack' : 'effect'
    for (const to of targets) links.push({ from: origin, to, kind })
    if (kind !== 'attack') addEffects(step, action, catalog, origin, cards, links)
  }
  return {
    origin, links, source: origin?.before,
    target: targets.find(t => t.zone === 'board')?.before,
    leader: targets.find(t => t.zone === 'leader')?.seat,
  }
}
