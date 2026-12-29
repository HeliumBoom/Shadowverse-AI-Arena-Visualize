import { SIDES, clamp } from './replay.js'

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
      hand: measure(hand), backs: hidden ? [...hand.querySelectorAll('.back')].map(measure) : [],
      deck: measure(row.querySelector('[data-pile="deck"]')),
      grave: measure(row.querySelector('[data-pile="grave"]')),
    }
  })
  return { cards, players, cast: measure(table.querySelector('.source-art, .cast-icon')) }
}

export function stopMotion(table) {
  for (const a of table.getAnimations({ subtree: true })) a.cancel()
  for (const el of table.querySelectorAll('.motion-exit')) el.remove()
}

function offset(from, to, scale) {
  const sx = scale ?? from.w / to.w
  const sy = scale ?? from.h / to.h
  return `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${sx}, ${sy})`
}

function exitCard(table, old, backTo) {
  // Reuse the detached artwork; don't clone an interactive card or request
  // another image. Exiting pieces must not count as cards in the new frame.
  const el = document.createElement('span')
  el.className = 'motion-exit'
  el.setAttribute('aria-hidden', 'true')
  const bounds = table.getBoundingClientRect()
  Object.assign(el.style, {
    top: old.y - old.h / 2 - bounds.top + 'px', left: old.x - old.w / 2 - bounds.left + 'px',
    width: old.w + 'px', height: old.h + 'px',
  })
  const art = old.el?.querySelector('.art')
  if (art) el.append(art)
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

export function moveCards(view, before) {
  const { step, table, action, hidden, targets: { origin } } = view
  const after = layout(table, step.frame, hidden)
  const speed = clamp(view.speed, .65, 3)
  const run = (el, id, frames, duration, delay = 0) => el.animate(frames, {
    id, duration: duration / speed, delay: delay / speed,
    easing: 'cubic-bezier(.22,.73,.29,1)', fill: 'backwards',
  })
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
    ], id === 'overflow' ? 580 : 340, delay)
    anim.onfinish = anim.oncancel = () => el.remove()
  }
  const used = new Set()
  let settle = 0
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
    if (to.el.matches('.focus-source,.focus-target')) settle = Math.max(settle, delay + duration)
  }
  const placed = after.cards.get(origin?.after)
  const caster = placed || (origin?.action ? after.cast : before.cards.get(origin?.before))
  if (origin?.action && !placed) {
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
    if (overflow) flyBack(oldPlayer.deck, player.grave, 'overflow', 80)
    if (swap) {
      const count = hidden ? action.count : hand.anonymous
      for (let i = 0; i < count; i++) {
        flyBack(oldPlayer.hand, player.deck, 'swap-out', 80 * i)
        flyBack(oldPlayer.deck, player.hand, 'swap-in', 280 + 80 * i)
      }
    }
    let spawn = 0
    step.frame[side].board.forEach((card, i) => {
      const to = after.cards.get(card), old = board.previous.get(i)
      const played = play && origin.after === card
      const discardedSummon = [...discarded].some(c => c.cardId === card.cardId)
      // Other arrivals can share an id with cards banished by their own
      // entry trigger. A coincident hand exit is not another logged play.
      const fromHand = played ? origin.before : !hidden && action.kind === 'other' &&
        hand.left.find(c => c.cardId === card.cardId && !used.has(c))
      if (old && old.type === card.type) {
        move(to, before.cards.get(old), 'shift')
      } else if (played || fromHand) {
        if (fromHand) used.add(fromHand)
        const source = hidden ? { ...oldPlayer.hand, w: to.w * .5, h: to.h * .5 } : before.cards.get(fromHand)
        move(to, source || after.cast, 'play')
      } else {
        const prior = board.left.find(c => c.cardId === card.cardId && c.type !== card.type)
        const from = discardedSummon ? player.grave : before.cards.get(prior) || generating || to
        move(to, from, 'summon', (discardedSummon ? 285 : play ? 145 : 45) + spawn++ * 55)
      }
    })
    if (hidden) {
      // Only public counts and anonymous backs. Never select a concealed
      // hand slot based on its private card id or show it in an exit layer.
      player.backs.forEach((to, i) => {
        const from = oldPlayer.backs[i]
        if (from) move(to, from, 'shift')
        else move(to, deck < 0 ? oldPlayer.deck : generating || to, deck < 0 ? 'draw' : 'generate')
      })
    } else {
      const draws = drawnCards(hand.arrived, backToDeck.size + (hand.inserted || 0) - deck, view.catalog)
      let entered = 0
      step.frame[side + 'Hand'].forEach((card, i) => {
        const to = after.cards.get(card), old = hand.previous.get(i)
        if (hand.unconfirmed?.has(card)) return
        const returned = !old && !destroyed.includes(card.cardId) && board.left.find(c => c.cardId === card.cardId && !used.has(c))
        if (old) move(to, before.cards.get(old), 'shift')
        else if (returned) {
          used.add(returned)
          move(to, before.cards.get(returned), 'return')
        } else {
          const draw = swap || draws?.has(card)
          const replaces = !draw && destroyed.includes(card.cardId) && board.left.some(c => c.cardId === card.cardId)
          const start = draw ? oldPlayer.deck : replaces ? player.grave : (draws && generating) || to
          move(to, start, draw ? 'draw' : 'generate',
            (backToDeck.size || replaces ? 265 : swap || play ? 155 : 30) + entered++ * 50)
        }
      })
    }
    for (const card of [...board.left, ...hand.left]) {
      const old = before.cards.get(card)
      if (!old || used.has(card) || hand.unconfirmed?.has(card)) continue
      const fuse = card === fusion?.from.before
      const shuffle = swap || backToDeck.has(card)
      const discard = discarded.has(card)
      const dest = fuse ? placed : shuffle ? player.deck : discard ? player.grave : null
      const { el, end } = exitCard(table, old, dest)
      const id = fuse ? 'fuse' : shuffle ? 'shuffle' : discard ? 'discard' : 'leave'
      const anim = run(el, id, [{ transform: 'none', opacity: 1 }, { transform: end, opacity: 0 }], 270)
      anim.onfinish = anim.oncancel = () => el.remove()
    }
  }

  // Draw the line only as its anchors settle. The final SVG remains visible
  // while paused and under reduced motion, with no recurring animation.
  for (const group of table.querySelectorAll('.arrows g')) {
    const delay = Math.max(0, settle - 90)
    const beam = group.querySelector('.beam')
    if (!group.classList.contains('inferred')) {
      const length = beam.getTotalLength()
      for (const path of group.querySelectorAll('.beam,.outline')) {
        run(path, 'arrow', [{ strokeDasharray: length, strokeDashoffset: length },
          { strokeDasharray: length, strokeDashoffset: 0 }], 280, delay)
      }
    } else {
      run(beam, 'arrow', [{ strokeDashoffset: 26 }, { strokeDashoffset: 0 }], 310, delay)
    }
    run(group, 'reveal', [{ opacity: 0 }, { opacity: 1 }], 150, delay)
    run(group.querySelector('.tip'), 'tip', [{ opacity: 0 }, { opacity: 1 }], 120, delay + 130)
  }
}
