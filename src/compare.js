import { SIDES } from './replay.js'
import { matches } from './actions.js'
import { effectRules } from './effects.js'

const zoneCards = (frame, seat, zone) => zone === 'hand'
  ? frame[SIDES[seat] + 'Hand'] : frame[SIDES[seat]].board

// A link stores both ends of a card's lifetime in this step. This keeps links
// attached across reordering, and preserves the identity of a departed target.
function positions(step, seat, zone) {
  const { previous, ambiguous } = step.changes[seat][zone]
  const survivors = new Map()
  for (const [i, old] of previous) survivors.set(old, zoneCards(step.frame, seat, zone)[i])
  return zoneCards(step.prev, seat, zone).map(before =>
    ({ seat, zone, before, after: survivors.get(before), inferred: ambiguous.has(before) }))
}

function findSource(step, action, cards, catalog) {
  const fromHand = action.kind === 'play'
  const fusion = action.kind === 'fuse'
  const zone = fromHand || fusion ? 'hand' : 'board'
  const candidates = cards[step.seat][zone].filter(p => matches(p.before, action.origin || { name: action.source }, catalog))
  const changed = candidates.filter(({ before: a, after: b }) => {
    if (fromHand) return !b
    if (fusion) return b?.fusedThisTurn && !a.fusedThisTurn
    if (!b) return false
    if (action.kind === 'attack') return b.attacksThisTurn > a.attacksThisTurn
    if (action.kind === 'act') return b.actedThisTurn && !a.actedThisTurn
    return b.isEvolved !== a.isEvolved || b.isSuperEvolved !== a.isSuperEvolved
  })
  const gone = candidates.filter(p => !p.after)
  const fallback = fusion ? candidates.filter(p => p.after) : gone
  let viable = changed.length ? changed : fallback.length ? fallback : candidates
  if (fromHand && viable.length > 1) {
    // A named discard can be more specific than the play itself. Keep the
    // only copy satisfying its cost or stats available for that material.
    const materials = action.refs.filter(r => r.exit && !r.enemy && (r.cost != null || r.attack != null))
    const spent = cards[step.seat].hand.filter(p => !p.after)
    const allowed = viable.filter(p => materials.every(ref =>
      spent.some(other => other !== p && matches(other.before, ref, catalog))))
    if (allowed.length) viable = allowed
  }
  const source = viable[0]
  if (viable.length > 1) source.inferred = true
  if (!fromHand) return source
  const board = step.changes[step.seat].board
  const fresh = action.accelerate ? [] : board.arrived.filter(c => c.name === action.source)
  const stacks = !action.accelerate && !fresh.length ? cards[step.seat].board.filter(p =>
    p.before.type === 'amulet' && p.before.name === action.source && p.before.stackCount != null &&
    p.after?.stackCount > p.before.stackCount) : []
  const marked = fresh.filter(c => c.playedThisTurn)
  const arrivals = marked.length ? marked : fresh
  // The hand is unavailable in some records. A publicly played spell can
  // still originate from its action icon, never from a guessed hand slot.
  return { seat: step.seat, zone, before: source?.before, after: arrivals[0] || stacks[0]?.after, action: true,
    stacked: !!stacks.length, inferred: source?.inferred || arrivals.length > 1 || stacks.length > 1 }
}

function changed({ before, after }) {
  return !after || ['attack', 'defense', 'maxDefense', 'keywords', 'countdown', 'stackCount',
    'cost', 'atkMod', 'defMod', 'boosts', 'type', 'isEvolved', 'isSuperEvolved']
    .some(k => after[k] !== before[k])
}

function namedTargets(refs, seat, cards, origin, catalog) {
  const groups = new Map()
  for (const ref of refs) {
    const key = JSON.stringify(ref)
    if (!groups.has(key)) groups.set(key, { ref, count: 0 })
    groups.get(key).count++
  }
  const result = []
  // Resolve qualified copies first, so an unqualified second reference
  // cannot consume the only matching stat line or countdown.
  const specificity = group => Number(group.ref.attack != null || group.ref.countdown != null || group.ref.cost != null)
  for (const { ref, count } of [...groups.values()].sort((a, b) => specificity(b) - specificity(a))) {
    const owner = ref.enemy ? 1 - seat : seat
    if (ref.zone === 'leader') {
      result.push({ seat: owner, zone: 'leader' })
      continue
    }
    const all = cards[owner][ref.zone].filter(p => p.before !== origin?.before &&
      matches(p.before, ref, catalog) && !result.includes(p) && (!ref.exit || !p.after))
    const affected = all.filter(changed)
    const candidates = affected.length >= count ? affected : all
    for (const p of candidates.slice(0, count)) {
      if (candidates.length > count) p.inferred = true
      if (ref.exit) p.exit = ref.exit
      result.push(p)
    }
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

function addEffects(step, action, catalog, origin, cards, links, highlights) {
  const groups = []
  for (const rule of effectRules(step, action, catalog, origin, cards)) {
    const { from, seat, zone, kind, count } = rule
    if (kind === 'effect' && action.refs?.some(ref =>
      ref.zone === zone && (ref.enemy ? 1 - step.seat : step.seat) === seat)) continue
    const options = cards[seat][zone].filter(p => p.before !== from.before &&
      !(origin?.action && p.before === origin.before) && affected(p, rule))
    if (!options.length) continue
    // The same selection can occur in both the log and the printed skill.
    // Only independent sources add capacity for the same set of victims.
    let group = groups.find(g => g.kind === kind && g.options.length === options.length &&
      options.every((p, i) => g.options[i] === p))
    if (!group) {
      group = { kind, options, sources: new Map(), discard: rule.discard }
      groups.push(group)
    } else if (!rule.discard) group.discard = false
    group.sources.set(from, Math.max(count, group.sources.get(from) || 0))
  }
  const pending = new Map(), triggers = new Set()
  for (const { kind, options, sources, discard } of groups) {
    const capacity = [...sources.values()].reduce((n, count) => n + count, 0)
    if (options.length > capacity) continue
    const [from] = sources.keys()
    // A group of newly arrived sources can be known without assigning
    // individual victims to them. They must be visible before targeting.
    if (kind === 'random' && [...sources.keys()].every(p => !p.before && p.after && !p.action)) {
      for (const p of sources.keys()) triggers.add(p.after)
    }
    // A random hand loss may be a discard or a banishment. Require
    // explicit wording, the full set of exits and matching pile changes.
    const side = SIDES[options[0].seat]
    const spent = discard && sources.size === 1 && options.length === capacity &&
      step.frame[side].graveyardCount - step.prev[side].graveyardCount >= capacity &&
      step.frame[side].banishedCount - step.prev[side].banishedCount === 0
    for (const to of options) {
      if (links.some(link => link.to === to)) continue
      if (spent && !to.after) Object.assign(to, { exit: 'discard', inferred: true })
      const other = pending.get(to)
      if (sources.size > 1 || other === null || other && other.from !== from) pending.set(to, null)
      else pending.set(to, { from, to, kind, inferred: true })
    }
  }
  for (const [to, link] of pending) {
    if (link) links.push(link)
    else highlights.push(to)
  }
  return triggers
}

export function compareTargets(step, action, catalog = new Map()) {
  const { prev, seat } = step
  const links = [], highlights = []
  if (!prev || ![0, 1].includes(seat) || !action.source && !step.endStages) return { links, highlights }
  const cards = SIDES.map((_, i) => ({ board: positions(step, i, 'board'), hand: positions(step, i, 'hand') }))
  const origin = action.source ? findSource(step, action, cards, catalog) : undefined
  const targets = namedTargets(action.refs || [], seat, cards, origin, catalog)
  if (origin) {
    if (action.discardCount && !action.refs.some(r => r.exit === 'discard')) {
      const spent = cards[seat].hand.filter(p => !p.after && p.before !== origin.before && !targets.includes(p))
      // The count is explicit. The identities are inferred only if the
      // complete set of unaccounted hand exits matches it.
      if (spent.length === action.discardCount) {
        for (const p of spent) targets.push(Object.assign(p, { exit: 'discard', inferred: true }))
      }
    }
    const kind = action.kind === 'attack' ? 'attack' : 'effect'
    for (const to of targets) {
      const link = action.kind === 'fuse' ? { from: to, to: origin, kind } : { from: origin, to, kind }
      if (origin.inferred || to.inferred) link.inferred = true
      links.push(link)
    }
  }
  const triggers = (origin || step.endStages) && action.kind !== 'attack'
    ? addEffects(step, action, catalog, origin, cards, links, highlights) : new Set()
  return {
    origin, links, highlights, triggers, source: origin?.before,
    target: targets.find(t => t.zone === 'board')?.before,
    leader: targets.find(t => t.zone === 'leader')?.seat,
  }
}
