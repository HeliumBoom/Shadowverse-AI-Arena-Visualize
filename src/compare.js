import { html } from './html.js'
import { SIDES } from './replay.js'

// Resolve the two pieces on the *previous* board. A named target can refer
// to multiple identical followers. Don't label one unless the log or the
// state change disambiguates it.
function choose(step, seat, name, role, kind) {
  const cards = step.prev[SIDES[seat]].board.filter(c => c.name === name)
  const unique = xs => xs.length === 1 ? xs[0] : null
  if (cards.length <= 1) return cards[0]
  const zone = step.changes[seat].board
  const changed = []
  const next = step.frame[SIDES[seat]].board
  for (const [index, old] of zone.previous) {
    if (!cards.includes(old)) continue
    const current = next[index]
    if (role === 'target' ? current.defense !== old.defense || current.keywords !== old.keywords
      : kind === 'attack' ? current.attacksThisTurn > old.attacksThisTurn
      : kind === 'act' ? current.actedThisTurn && !old.actedThisTurn
      : current.isEvolved !== old.isEvolved || current.isSuperEvolved !== old.isSuperEvolved) {
      changed.push(old)
    }
  }
  const left = cards.filter(c => zone.left.includes(c))
  return unique(changed) || unique(left) ||
    unique(cards.filter(c => step.desc.includes(`${name}(${c.attack}/${c.defense})`)))
}

export function compareTargets(step, action) {
  const { prev, seat } = step
  if (!prev || seat == null || !action.source) return {}
  const fromHand = action.kind === 'play'
  const source = fromHand
    ? step.changes[seat].hand.left.find(c => c.name === action.source)
    : choose(step, seat, action.source, 'source', action.kind)
  const target = action.target && !action.leader
    ? choose(step, 1 - seat, action.target, 'target', action.kind) : null
  return { source, target, leader: action.leader ? 1 - seat : null }
}

export function drawAttack(table) {
  table.querySelector('.attack-path')?.remove()
  if (!table.classList.contains('before')) return
  const from = table.querySelector('.on-field.focus-source')
  const to = table.querySelector('.on-field.focus-target, .player.focus-target .life')
  if (!from || !to) return
  const bounds = table.getBoundingClientRect()
  const rect = el => {
    const b = el.getBoundingClientRect()
    return { x: b.x - bounds.x + b.width / 2, y: b.y - bounds.y + b.height / 2, h: b.height }
  }
  const a = rect(from), b = rect(to)
  const direction = Math.sign(b.y - a.y)
  const y1 = a.y + direction * a.h * .47
  const y2 = b.y - direction * b.h * .46
  const mid = (y1 + y2) / 2
  let path = `M ${a.x} ${y1} C ${a.x} ${mid}, ${b.x} ${mid}, ${b.x} ${y2}`
  let arrow = `translate(${b.x} ${y2}) scale(1 ${-direction})`
  if (to.classList.contains('life')) {
    // Route leader attacks down the gap beside the field. A diagonal line
    // would obscure the attack and defense of unrelated followers.
    const plate = to.closest('.player').getBoundingClientRect()
    const edge = plate.right - bounds.left + 5
    const x = to.getBoundingClientRect().right - bounds.left - 5
    const center = bounds.height / 2
    const sign = Math.sign(edge - a.x)
    const r = Math.min(14, Math.abs(edge - a.x) / 3, Math.abs(y1 - center) / 2)
    path = `M ${a.x} ${y1} Q ${a.x} ${center} ${a.x + sign * r} ${center}
      H ${edge - sign * r} Q ${edge} ${center} ${edge} ${center + direction * r}
      V ${b.y - direction * r} Q ${edge} ${b.y} ${edge - r} ${b.y} H ${x}`
    arrow = `translate(${x} ${b.y}) rotate(-90)`
  }
  table.insertAdjacentHTML('beforeend', html`<svg class="attack-path" aria-hidden="true">
    <path d="${path}" stroke="#101820" stroke-width="6" fill="none"/>
    <path d="${path}" stroke="#ffd689" stroke-width="3" fill="none"/>
    <circle cx="${a.x}" cy="${y1}" r="4" fill="#ffd689"/>
    <path d="M -8 5 L 0 -8 L 8 5 Z" transform="${arrow}" fill="#ffd689" stroke="#101820"/>
  </svg>`)
}
