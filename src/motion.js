import { SIDES, clamp } from './replay.js'
import { exitKinds } from './timeline.js'
import { stageArrows } from './arrows.js'
import { feedback } from './feedback.js'

function measure(el) {
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { el, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }
}

// Take both sets of measurements at rest. Use snapshot object identity, not
// card ids or DOM indexes: copies can reorder, leave and re-enter in one step.
export function layout(table, frame, hidden) {
  const cards = new Map()
  const players = SIDES.map((side, seat) => {
    const row = table.querySelector(`[data-seat="${seat}"]`)
    const hand = row.querySelector('.hand')
    for (const el of row.querySelectorAll('.piece')) {
      const [, zone, i] = el.dataset.show.split(':')
      const card = zone === 'board' ? frame[side].board[i] : frame[side + 'Hand'][i]
      cards.set(card, measure(el))
    }
    return {
      life: measure(row.querySelector('.life')),
      hand: measure(hand), backs: hidden ? [...hand.querySelectorAll('.back')].map(measure) : [],
      deck: measure(row.querySelector('[data-pile="deck"]')),
      grave: measure(row.querySelector('[data-pile="grave"]')),
    }
  })
  return { cards, players, cast: measure(table.querySelector('.source-art, .cast-icon')) }
}

export function stopMotion(table) {
  for (const a of table.getAnimations({ subtree: true })) a.cancel()
  for (const el of table.querySelectorAll('.motion-exit,.motion-fx')) el.remove()
  for (const el of table.querySelectorAll('[data-prior]')) delete el.dataset.prior
}

function offset(from, to, scale) {
  const sx = scale ?? from.w / to.w
  const sy = scale ?? from.h / to.h
  return `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${sx}, ${sy})`
}

function exitCard(table, old, backTo) {
  // Keep the outgoing face readable through targeting and impact. Move
  // its static children, never its button, transient badges or old hits.
  const el = document.createElement('span')
  el.className = 'motion-exit'
  el.setAttribute('aria-hidden', 'true')
  const bounds = table.getBoundingClientRect()
  Object.assign(el.style, {
    top: old.y - old.h / 2 - bounds.top + 'px', left: old.x - old.w / 2 - bounds.left + 'px',
    width: old.w + 'px', height: old.h + 'px',
  })
  if (old.el) {
    el.classList.toggle('was-hand', old.el.classList.contains('in-hand'))
    el.append(...old.el.querySelectorAll(':scope > :is(.art,.piece-info,.cost,.evo-tag,.amulet-tag,.atk,.def,.used)'))
  }
  table.append(el)
  return { el, end: backTo ? offset(backTo, old, .25) : 'scale(.66)' }
}

// Some enhanced plays draw and generate a token at the same time. Use the
// deck delta plus the catalog's token flags only if the counts agree. When
// ambiguous, introduce the cards locally rather than guessing their order.
export function drawnCards(arrivals, count, catalog) {
  if (count <= 0) return new Set()
  if (count >= arrivals.length) return new Set(arrivals)
  if (arrivals.some(c => !catalog.has(c.cardId))) return null
  const candidates = arrivals.filter(c => !catalog.get(c.cardId).token)
  return candidates.length === count ? new Set(candidates) : null
}

// A confirmed destruction flashes and fractures. A confirmed banishment
// dissolves upwards. Unknown exits keep the neutral fade.
function leave(el, kind, end, delay, run) {
  const start = { transform: 'none', opacity: 1 }
  const finish = { transform: end, opacity: 0 }
  let frames = [start, finish]
  if (kind === 'destroy') {
    frames = [start, { transform: 'scale(1.05) rotate(-3deg)', filter: 'brightness(1.9) sepia(.7)', offset: .25 },
      { transform: 'translateY(13%) scale(.82) rotate(5deg)', filter: 'brightness(.65) sepia(1)', opacity: .7, offset: .66 },
      { transform: 'translateY(31%) scale(.36) rotate(9deg)', opacity: 0 }]
    const cracks = document.createElement('span')
    cracks.className = 'fracture'
    el.append(cracks)
    run(cracks, 'fracture', [{ opacity: 0 }, { opacity: 1, offset: .27 }, { opacity: 0 }], 340, delay)
  } else if (kind === 'banish') {
    frames = [start, { transform: 'translateY(-9%) scale(.91, 1.1)', opacity: .85,
      filter: 'brightness(1.65) sepia(.65) hue-rotate(213deg)', offset: .51 },
    { transform: 'translateY(-33%) scale(.05, 1.25)', filter: 'brightness(3)', opacity: 0 }]
  } else if (kind === 'play') {
    frames = [start, { ...finish, opacity: .8, offset: .9 }, finish]
  } else if (kind === 'discard' || kind === 'shuffle') {
    frames = [start, { ...finish, opacity: .76, offset: .89 }, finish]
  }
  const duration = kind === 'play' ? 390 : kind === 'destroy' || kind === 'banish' ? 380 : 270
  const anim = run(el, kind, frames, duration, delay, 'both')
  anim.onfinish = anim.oncancel = () => el.remove()
}

export function moveCards(view, before) {
  const { step, table, action, hidden, plan, targets: { origin } } = view
  const after = layout(table, step.frame, hidden)
  const speed = view.speed
  const run = (el, id, frames, duration, delay = 0, fill = 'backwards') => el.animate(frames, {
    id, duration: duration / speed, delay: delay / speed,
    easing: frames.length > 2 ? 'linear' : 'cubic-bezier(.22,.73,.29,1)', fill,
  })
  const exits = new Map()
  stageArrows(view, before, run)
  const flyBack = (from, to, id, delay) => {
    if (!from?.w || !to?.w) return
    const w = clamp(table.clientWidth * .045, 23, 54)
    const start = { x: from.x, y: from.y, w, h: w * 1.35 }
    const { el } = exitCard(table, start)
    el.classList.add('anonymous-back')
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - w * .7 }
    const anim = run(el, id, [
      { transform: 'scale(.35)', opacity: 0 },
      { transform: offset(mid, start, 1), opacity: 1, offset: .45 },
      { transform: offset(to, start, .35), opacity: 0 },
    ], id === 'overflow' ? 580 : 340, delay, 'both')
    anim.onfinish = anim.oncancel = () => el.remove()
  }
  const used = new Set()
  const move = (to, from, kind, delay = 0) => {
    if (!to?.w || !from?.w) return
    const shift = kind === 'shift'
    if (shift && Math.abs(to.x - from.x) + Math.abs(to.y - from.y) + Math.abs(to.w - from.w) < 1) return
    const travel = shift || kind === 'play' || kind === 'return' || kind === 'cast'
    const scale = kind === 'cast' ? Math.min(3, from.w / to.w) : travel ? null : .34
    const duration = shift ? 255 : 390
    const zIndex = shift ? 1 : 4
    const frames = [{ transform: offset(from, to, scale), opacity: travel ? 1 : 0, zIndex }]
    if (kind === 'draw' && Math.abs(from.x - to.x) > 1.7 * to.w) {
      // Lift long draws toward the field, clear of the existing hand labels.
      const lift = Math.min(58, to.h * .55) * (to.el.closest('.top') ? 1 : -1)
      for (const t of [.25, .5, .75]) {
        const point = {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t + 4 * lift * t * (1 - t),
        }
        frames.push({ transform: offset(point, to, .34 + .66 * t), opacity: Math.min(1, 2 * t), zIndex })
      }
    }
    frames.push({ transform: 'none', opacity: 1, zIndex })
    run(to.el, kind, frames, duration, delay)
  }
  const placed = after.cards.get(origin?.after)
  const caster = placed || (origin?.action ? after.cast : before.cards.get(origin?.before))
  if (origin?.stacked && placed) {
    const from = before.cards.get(origin.before)
    if (from) {
      const { el } = exitCard(table, from)
      leave(el, 'play', offset(placed, from, .68), 0, run)
    } else flyBack(before.players[step.seat].hand, placed, 'play', 0)
    used.add(origin.before)
  } else if (origin?.action && !placed) {
    const from = hidden ? before.players[step.seat].hand : before.cards.get(origin.before)
    move(after.cast, from, 'cast')
    used.add(origin.before)
  }
  for (const [seat, side] of SIDES.entries()) {
    const { board, hand, deck, destroyed, overflow } = step.changes[seat]
    const oldPlayer = before.players[seat], player = after.players[seat]
    const play = seat === step.seat && origin?.action
    const generating = seat === step.seat && caster
    const swap = action.kind === 'swap' && seat === step.seat
    const choices = view.targets.links.map(l => l.to).filter(p => p.seat === seat && p.exit)
    const discarded = new Set(choices.filter(p => p.exit === 'discard').map(p => p.before))
    const backToDeck = new Set(hand.redraw ? hand.left.filter(c => c !== origin?.before) :
      choices.filter(p => p.exit === 'deck').map(p => p.before))
    const fusion = action.kind === 'fuse' && seat === step.seat ? view.targets.links.find(l => l.from.exit === 'fuse') : null
    if (overflow) flyBack(oldPlayer.deck, player.grave, 'overflow', plan.impact)
    if (hidden && play && action.discardCount && oldPlayer.backs.length) {
      for (let i = 0; i < action.discardCount; i++) flyBack(oldPlayer.hand, player.grave, 'discard', plan.select)
    }
    if (swap) {
      const count = hidden ? action.count : hand.anonymous
      for (let i = 0; i < count; i++) {
        flyBack(oldPlayer.hand, player.deck, 'swap-out', 80 * i)
        flyBack(oldPlayer.deck, player.hand, 'swap-in', 280 + 80 * i)
      }
    }
    step.frame[side].board.forEach((card, i) => {
      const to = after.cards.get(card), old = board.previous.get(i)
      const played = play && origin.after === card
      const discardedSummon = [...discarded].some(c => c.cardId === card.cardId)
      // Other arrivals can share an id with cards banished by their own
      // entry trigger. A coincident hand exit is not another logged play.
      const fromHand = played ? origin.before : !hidden && action.kind === 'other' &&
        hand.left.find(c => c.cardId === card.cardId && !used.has(c))
      if (old && old.type === card.type) {
        move(to, before.cards.get(old), 'shift', plan.early.has(old) ? 0 : plan.sort)
      } else if (played || fromHand) {
        if (fromHand) used.add(fromHand)
        const source = hidden ? { ...oldPlayer.hand, w: to.w * .5, h: to.h * .5 } : before.cards.get(fromHand)
        move(to, source || after.cast, 'play')
      } else {
        const prior = board.left.find(c => c.cardId === card.cardId && c.type !== card.type)
        const from = discardedSummon ? player.grave : before.cards.get(prior) || generating || to
        const triggered = plan.triggers.has(card)
        move(to, from, 'summon', triggered ? plan.randomAim - 390 : plan.impact)
      }
    })
    if (hidden) {
      // Only public counts and anonymous backs. Never select a concealed
      // hand slot based on its private card id or show it in an exit layer.
      player.backs.forEach((to, i) => {
        const from = oldPlayer.backs[i]
        if (from) move(to, from, 'shift', plan.sort)
        else move(to, deck < 0 ? oldPlayer.deck : generating || to, deck < 0 ? 'draw' : 'generate', plan.impact)
      })
    } else {
      const draws = drawnCards(hand.arrived, backToDeck.size + (hand.inserted || 0) - deck, view.catalog)
      step.frame[side + 'Hand'].forEach((card, i) => {
        const to = after.cards.get(card), old = hand.previous.get(i)
        if (hand.unconfirmed?.has(card)) return
        const returned = !old && !destroyed.includes(card.cardId) && board.left.find(c => c.cardId === card.cardId && !used.has(c))
        if (old) move(to, before.cards.get(old), 'shift', plan.sort)
        else if (returned) {
          used.add(returned)
          move(to, before.cards.get(returned), 'return', plan.impact)
        } else {
          const draw = swap || draws?.has(card)
          const replaces = !draw && destroyed.includes(card.cardId) && board.left.some(c => c.cardId === card.cardId)
          const start = draw ? oldPlayer.deck : replaces ? player.grave : (draws && generating) || to
          const wait = swap ? 280 : hand.redraw || replaces ? plan.impact + 255 : plan.impact
          move(to, start, draw ? 'draw' : 'generate', wait)
        }
      })
    }
    const kinds = exitKinds(step, seat, used, new Set([...discarded, ...backToDeck, fusion?.from.before]))
    for (const card of [...board.left, ...hand.left]) {
      const old = before.cards.get(card)
      if (!old || used.has(card) || hand.unconfirmed?.has(card)) continue
      const fuse = card === fusion?.from.before
      const shuffle = swap || backToDeck.has(card)
      const discard = discarded.has(card)
      const dest = fuse ? placed : shuffle ? player.deck : discard ? player.grave : null
      const { el, end } = exitCard(table, old, dest)
      const kind = fuse ? 'fuse' : shuffle ? 'shuffle' : discard ? 'discard' : kinds.get(card) || 'leave'
      const delay = swap ? 0 : fuse || discard || shuffle ? plan.select : plan.sort
      exits.set(card, el)
      leave(el, kind, end, delay, run)
    }
  }
  feedback(view, before, after, exits, run)
}
