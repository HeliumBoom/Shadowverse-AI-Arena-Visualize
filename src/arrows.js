import { cardMeta } from './catalog.js'
import { html } from './html.js'
import { SIDES, clamp } from './replay.js'

// Departed cards aren't present in the result snapshot. Reserve a *vacant*
// position for a labelled outline, never attach an arrow to its replacement.
function departed(view, p) {
  const { seat, zone, before } = p
  const side = view.table.querySelector(`[data-seat="${seat}"]`)
  const marker = document.createElement('span')
  marker.className = 'departed'
  const owner = SIDES[seat]
  const board = zone === 'board'
  const prev = board ? view.step.prev[owner].board : view.step.prev[owner + 'Hand']
  const current = board ? view.step.frame[owner].board : view.step.frame[owner + 'Hand']
  const index = prev.indexOf(before)
  const similar = prev.some(c => c !== before && c.cardId === before.cardId) || current.some(c => c.cardId === before.cardId)
  const name = cardMeta(view.catalog, before)?.name || view.translate(before.name)
  const label = board ? '离场' : '离手'
  const stats = before.attack != null && before.defense != null ? `${before.attack} / ${before.defense}` :
    before.countdown != null ? `吟唱 ${before.countdown}` : ''
  const where = `${board ? '战场' : '手牌'}原第 ${index + 1} 张${p.inferred ? '（推断）' : ''}`
  marker.title = [label, name, stats, where].filter(Boolean).join(' · ')
  marker.dataset.from = `${seat}:${zone}:${index}`
  marker.innerHTML = html`<b>${label}${similar && html`<em>·原${index + 1}</em>`}</b>
    <span>${name}</span>${stats && html`<small>${stats}</small>`}`
  if (board) {
    const slot = index + Math.floor((5 - prev.length) / 2)
    const slots = [...side.querySelector('.field').children]
    const distance = el => Math.abs(slots.indexOf(el) - slot)
    const free = slots.filter(el => el.classList.contains('slot') && !el.querySelector('.departed'))
    const vacant = free.sort((a, b) => distance(a) - distance(b))[0]
    if (vacant) {
      vacant.removeAttribute('aria-hidden')
      vacant.replaceChildren(marker)
      return marker
    }
  }
  // A full field has no vacant position. The small marker at the end of
  // the hand row still identifies the card and the zone it left.
  const hand = side.querySelector('.hand')
  hand.querySelector('.empty-hand')?.remove()
  hand.append(marker)
  hand.style.setProperty('--count', hand.childElementCount)
  return marker
}

function endpoint(view, p) {
  const side = SIDES[p.seat]
  const player = view.table.querySelector(`[data-player="${p.seat}"]`)
  if (p.zone === 'leader') return player.querySelector('.life')
  const card = view.comparing ? p.before : p.after
  if (p.action && (!card || view.comparing && view.hidden)) {
    return view.table.querySelector('.source-art, .cast-icon')
  }
  if (!card) return !view.comparing && p.before ? departed(view, p) : null
  const zone = p.action && !view.comparing ? 'board' : p.zone
  const cards = zone === 'board' ? view.displayFrame[side].board : view.displayFrame[side + 'Hand']
  return view.table.querySelector(`[data-show="${p.seat}:${zone}:${cards.indexOf(card)}"]`)
}

const labels = { attack: '攻击', effect: '指定', random: '随机' }

export function attachArrows(view) {
  const { table, targets, hidden } = view
  const nodes = new Map(), routes = []
  const resolve = p => {
    if (!nodes.has(p)) nodes.set(p, endpoint(view, p))
    return nodes.get(p)
  }
  let unresolved = false
  for (const p of targets.highlights) {
    if (hidden && p.zone === 'hand') continue
    const target = resolve(p)
    if (!target) continue
    target.classList.add('focus-target', 'random-target')
    unresolved = true
  }
  for (const link of targets.links) {
    if (hidden && (link.to.zone === 'hand' || link.from.zone === 'hand' && !link.from.action)) continue
    const from = resolve(link.from)
    if (!from) {
      // A newly summoned trigger has no source on the before board.
      if (view.comparing && link.kind === 'random') resolve(link.to)?.classList.add('focus-target', 'random-target')
      continue
    }
    const to = resolve(link.to)
    if (!to || from === to) continue
    from.classList.add('focus-source')
    const target = to.closest('.player') || to
    target.classList.add('focus-target', link.kind + '-target')
    routes.push({ from, to, kind: link.kind, inferred: link.inferred, link })
  }
  table.classList.toggle('aim', routes.length > 0)
  if (routes.length || unresolved) {
    const caption = table.querySelector('.ribbon')
    const badges = [...new Set(routes.map(r => r.kind))].map(kind => {
      const inferred = routes.some(r => r.kind === kind && r.inferred)
      const discard = kind === 'effect' && routes.filter(r => r.kind === kind).every(r => r.link.to.exit === 'discard')
      const label = discard ? '弃置' : labels[kind]
      const title = !inferred ? labels[kind] + '目标来自回放记录' : kind === 'random' ?
        '由能力和场面变化推断，不表示命中顺序或次数' : '根据场面变化推断，多个副本可行时取最靠左的一张'
      return html`<span class="link-label ${kind}-label" title="${title}">${label}${inferred ? '·推断' : ''}</span>`
    })
    if (unresolved) badges.push(html`<span class="link-label random-label" title="多个来源可能同时生效，仅高亮受影响的牌"><span>目标推断·</span>来源不明</span>`)
    caption.querySelector('.ribbon-text').insertAdjacentHTML('beforebegin', html`<span class="link-labels">${badges}</span>`)
  }
  return routes
}

// Convert DOM coordinates to table-local coordinates. Card rows and leader
// panels can swap ends or change layout depending on the viewport.
function rect(el, bounds) {
  const r = el.getBoundingClientRect()
  const x = r.left - bounds.left, y = r.top - bounds.top
  return { x: x + r.width / 2, y: y + r.height / 2, w: r.width, h: r.height,
    left: x, right: x + r.width, top: y, bottom: y + r.height }
}

function anchor(el, bounds, r = rect(el, bounds), hand = Boolean(el.closest('.hand'))) {
  const side = el.closest('.side')
  if (!side) return { ...r, cast: true }
  const dir = side.classList.contains('top') ? 1 : -1
  const plate = rect(side.querySelector('.player'), bounds)
  const field = rect(side.querySelector('.field'), bounds)
  const mobile = plate.right > field.x
  const leader = el.classList.contains('life')
  // For a hand, prefer a nearby empty lane to a long detour around the
  // entire field. A leader's life total always faces the outer gutter.
  let gutter = mobile ? Math.min(bounds.width - 5, plate.right + 5) : (plate.right + field.left) / 2
  if (hand) {
    const free = [...side.querySelectorAll('.field .slot')].filter(el => !el.querySelector('.departed'))
    const lanes = [mobile ? 5 : gutter, bounds.width - 5, ...free.map(el => rect(el, bounds).x)]
    gutter = lanes.sort((a, b) => Math.abs(a - r.x) - Math.abs(b - r.x))[0]
  }
  return { ...r, hand, leader, dir, gutter, plate, field }
}

function lane(a) {
  return a.hand || a.leader ? a.gutter : a.x
}

// Move the caption into the room left beside the arrows. For spells its
// artwork sits on the inner end of the caption and is itself the origin.
function placeCaption(table, pairs, bounds) {
  const ribbon = table.querySelector('.ribbon')
  const occupied = []
  const cast = pairs.some(p => p.a.cast)
  for (const { a, b } of pairs) {
    if (!a.cast && !b.leader && a.dir === b.dir && (a.hand || b.hand)) continue
    if (!a.cast) occupied.push(lane(a))
    occupied.push(lane(b))
  }
  const left = Math.min(bounds.width, ...occupied)
  const right = bounds.width - Math.max(0, ...occupied)
  const start = left >= right
  let room = Math.max(left, right) - 13
  // On a phone a line can span almost the entire width. Use the largest
  // gap between vertical segments and put the text just above the line.
  let inset = 0, middle = bounds.height / 2
  if (!cast && room < 165 && occupied.length > 1) {
    occupied.sort((a, b) => a - b)
    for (let i = 1; i < occupied.length; i++) {
      const space = occupied[i] - occupied[i - 1] - 22
      if (space > room) {
        room = space
        inset = occupied[i - 1] + 11
      }
    }
    if (inset) middle += 11
  }
  ribbon.style.marginLeft = inset + 'px'
  ribbon.classList.toggle('stacked', Boolean(inset))
  ribbon.classList.toggle('on-right', !inset && !start)
  ribbon.classList.toggle('cast-left', cast && start)
  ribbon.classList.toggle('cast-right', cast && !start)
  ribbon.classList.toggle('brief', room < 330)
  ribbon.classList.toggle('tiny', room < 185)
  if (cast && room > 310) room -= Math.min(100, room - 310)
  ribbon.style.maxWidth = Math.max(room, 80) + 'px'
  return middle
}

// Route long paths with rounded turns in the gaps, keeping the stroke away
// from unrelated followers' text and stats.
function rounded(points) {
  let d = `M${points[0]}`
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const turn = ([u, v]) => {
      const t = Math.min(.49, 18 / (Math.hypot(u - x, v - y) || 1))
      return [x + (u - x) * t, y + (v - y) * t]
    }
    d += ` L${turn(points[i - 1])} Q${x},${y} ${turn(points[i + 1])}`
  }
  return d + ` L${points.at(-1)}`
}

function edge(a, dir = a.dir) {
  return [a.x, a.y + dir * (a.h / 2 - Math.min(5, a.h * .1))]
}

function toCenter(a, middle, direction) {
  if (a.cast) return [[a.x + direction * a.w * .48, middle]]
  if (a.leader) return [[Math.min(a.plate.right, a.right + 3), a.y], [a.gutter, a.y], [a.gutter, middle]]
  if (!a.hand) return [edge(a), [a.x, middle]]
  const gap = a.dir > 0 ? a.field.top : a.field.bottom
  return [edge(a), [a.x, gap], [a.gutter, gap], [a.gutter, middle]]
}

function route(a, b, middle) {
  if (!a.cast && !b.leader && a.dir === b.dir && (a.hand || b.hand)) {
    const gap = a.dir > 0 ? a.field.top : a.field.bottom
    const start = edge(a, a.hand ? a.dir : -a.dir)
    const end = edge(b, b.hand ? b.dir : -b.dir)
    return [start, [a.x, gap], [b.x, gap], end]
  }
  const start = toCenter(a, middle, Math.sign(lane(b) - a.x))
  const end = toCenter(b, middle)
  return [...start, ...end.reverse()]
}

function shape(a, b, bounds, middle) {
  const points = route(a, b, middle)
  const [x, y] = points[0], [u, v] = points.at(-1)
  const [s, t] = points.at(-2)
  const angle = Math.atan2(v - t, u - s)
  const size = clamp(Math.min(bounds.height / 570, bounds.width / 790), .7, 1.2)
  points[points.length - 1] = [u - 5 * size * Math.cos(angle), v - 5 * size * Math.sin(angle)]
  return { d: rounded(points), x, y, u, v, angle: angle * 180 / Math.PI, size }
}

function arrow({ a, b, kind, inferred }, bounds, middle) {
  const { d, x, y, u, v, angle, size } = shape(a, b, bounds, middle)
  const head = `translate(${u} ${v}) rotate(${angle}) scale(${size})`
  return html`<g class="${kind}-path ${inferred ? 'inferred' : ''}">
    <path class="outline" d="${d}"/><path class="beam" d="${d}"/>
    <circle cx="${x}" cy="${y}" r="${5 * size}"/>
    <path class="tip" d="M2 0 L-16 -9 L-12 0 L-16 9 Z" transform="${head}"/>
  </g>`
}

export function drawArrows(table, routes) {
  table.querySelector('.arrows')?.remove()
  if (!routes?.length) return
  const bounds = table.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return
  const pairs = routes.map(({ from, to, kind, inferred }) =>
    ({ a: anchor(from, bounds), b: anchor(to, bounds), from, kind, inferred }))
  const middle = placeCaption(table, pairs, bounds)
  for (const pair of pairs) if (pair.a.cast) pair.a = anchor(pair.from, bounds)
  table.insertAdjacentHTML('beforeend', html`<svg class="arrows" aria-hidden="true">
    ${pairs.map(p => arrow(p, bounds, middle))}
  </svg>`)
}

// During targeting, aim at the cards still occupying the old slots.
// At cleanup the SVG reverts to its static, responsive result coordinates.
export function stageArrows(view, before, run) {
  const { table, routes, plan } = view
  if (!routes.length) return
  const bounds = table.getBoundingClientRect()
  const middle = bounds.height / 2 + (table.querySelector('.ribbon.stacked') ? 11 : 0)
  const groups = table.querySelectorAll('.arrows g')
  const position = (el, p) => {
    const box = !p.action && p.before && before.cards.get(p.before)
    if (!box || plan.early.has(p.before)) return anchor(el, bounds)
    const x = box.x - bounds.left, y = box.y - bounds.top
    return anchor(el, bounds, { x, y, w: box.w, h: box.h,
      left: x - box.w / 2, right: x + box.w / 2, top: y - box.h / 2, bottom: y + box.h / 2 },
    p.zone === 'hand')
  }
  const shapes = routes.map(({ from, to, link }) =>
    shape(position(from, link.from), position(to, link.to), bounds, middle))
  groups.forEach((group, i) => {
    const { d, x, y, u, v, angle, size } = shapes[i]
    const beam = group.querySelector('.beam')
    const tip = group.querySelector('.tip')
    const paths = group.querySelectorAll('.beam,.outline')
    const moving = beam.getAttribute('d') !== d
    if (moving) {
      const hold = (el, style) => run(el, 'aim-position', [style, style], plan.sort)
      for (const path of paths) hold(path, { d: `path("${d}")` })
      hold(group.querySelector('circle'), { cx: x + 'px', cy: y + 'px' })
      hold(tip, { transform: `translate(${u}px, ${v}px) rotate(${angle}deg) scale(${size})` })
    }
    const delay = routes[i].kind === 'random' ? plan.randomAim : plan.aim
    if (!group.classList.contains('inferred')) {
      const length = beam.getTotalLength()
      for (const path of paths) {
        run(path, 'arrow', [{ strokeDasharray: length, strokeDashoffset: length },
          { strokeDasharray: length, strokeDashoffset: 0 }], 235, delay)
      }
    } else {
      run(beam, 'arrow', [{ strokeDashoffset: 26 }, { strokeDashoffset: 0 }], 255, delay)
    }
    run(group, 'reveal', [{ opacity: 0 }, { opacity: 1 }], 125, delay)
    run(tip, 'tip', [{ opacity: 0 }, { opacity: 1 }], 95, delay + 120)
    if (moving) {
      run(group, 'retarget', [{ opacity: 1 }, { opacity: 0, offset: .24 },
        { opacity: 0, offset: .72 }, { opacity: 1 }], 380, plan.sort - 95, 'none')
    }
  })
}
