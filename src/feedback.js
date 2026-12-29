import { SEATS, signed } from './replay.js'

function overlay(parent, name, text = '') {
  const el = document.createElement('span')
  el.className = 'motion-fx ' + name
  el.setAttribute('aria-hidden', 'true')
  el.textContent = text
  parent.append(el)
  return el
}

function temporary(anim) {
  const el = anim.effect.target
  anim.effect.updateTiming({ fill: 'both' })
  anim.oncancel = anim.onfinish = () => el.remove()
}

// Keep the snapshot's actual text and accessibility tree intact. Reveal its
// changed numbers at impact, even if the user interrupts the animation.
function prior(el, was, until, run) {
  if (!el) return
  const visible = el.textContent.trim()
  if (was === visible) return
  if (was == null || !was) {
    run(el, 'reveal-value', [{ opacity: 0 }, { opacity: 1 }], 125, until)
    return
  }
  el.dataset.prior = was
  const style = { '--prior': 'visible', color: 'transparent', textShadow: 'none' }
  run(el, 'prior', [style, style], until)
}

function flash(el, kind, when, run) {
  const effect = overlay(el, 'flash ' + kind)
  temporary(run(effect, kind, [{ opacity: 0 }, { opacity: 1, offset: .2 },
    { opacity: .4, offset: .5 }, { opacity: 0 }], 385, when))
  if (kind === 'hit') {
    // Shake the picture, leaving the lunge and the row shift independent.
    const picture = el.querySelector('.art') || el
    run(picture, 'shake', [0, -4, 4, -3, 2, 0].map(x => ({ translate: `${x}px` })), 280, when, 'none')
  }
}

function vitality(el, amount, when, run) {
  const up = amount > 0
  flash(el, up ? 'heal' : 'hit', when, run)
  const id = up ? 'healing' : 'damage'
  const slot = el.querySelector('strong')
  if (slot?.offsetWidth) {
    run(slot, id, [{ opacity: 0, translate: '0 45%' },
      { opacity: 1, translate: '0 -22%', scale: 1.3, offset: .3 },
      { opacity: 1, translate: '0 -18%', scale: 1.18, offset: .68 },
      { opacity: 1, translate: '0 0', scale: 1 }], 650, when)
    return
  }
  const tag = overlay(el, up ? 'floating heal' : 'floating hit', signed(amount).replace('-', '−'))
  temporary(run(tag, id, [
    { opacity: 0, translate: '-50% -50%', scale: .5 },
    { opacity: 1, translate: '-50% -50%', scale: 1.14, offset: .16 },
    { opacity: 1, translate: '-50% -90%', scale: 1, offset: .68 },
    { opacity: 0, translate: '-50% -125%', scale: .88 },
  ], 635, when))
  prior(el.querySelector('.loss'), null, when + 510, run)
}

function evolution(el, old, when, run) {
  const art = el.querySelector('.art')
  const former = old?.querySelector('.art')
  if (former && art) {
    former.classList.add('motion-fx')
    art.after(former)
    temporary(run(former, 'evolve-art', [{ opacity: 1 }, { opacity: 0 }], 195, when + 95))
  }
  run(el, 'evolve', [
    { scale: 1, zIndex: 4 }, { scale: 1.17, zIndex: 4, offset: .44 },
    { scale: 1.08, zIndex: 4, offset: .65 }, { scale: 1, zIndex: 4 },
  ], 530, when, 'none')
  flash(el, el.classList.contains('super') ? 'super-light' : 'gold-light', when + 100, run)
  prior(el.querySelector('.evo-tag'), null, when + 190, run)
}

function strike({ targets, plan }, before, after, exits, run) {
  const link = targets.links.find(l => l.kind === 'attack')
  if (!link) return
  const { from, to } = link
  const actor = before.cards.get(from.before)
  const victim = to.zone === 'leader' ? after.players[to.seat].life : before.cards.get(to.before)
  const el = after.cards.get(from.after)?.el || exits.get(from.before)
  if (!el || !actor || !victim) return
  const x = victim.x - actor.x, y = victim.y - actor.y
  const d = Math.hypot(x, y) || 1
  const distance = Math.min(actor.w * .45, d * .24, 55)
  const pose = (k, offset) => ({
    translate: `${k * distance * x / d}px ${k * distance * y / d}px`, offset, zIndex: 4,
    easing: 'ease-in-out',
  })
  run(el, 'lunge', [pose(0, 0), pose(-.17, .24), pose(1, .61), pose(0, 1)], 400, plan.impact - 244, 'none')
  if (!to.after && exits.has(to.before)) flash(exits.get(to.before), 'hit', plan.impact, run)
  if (!from.after && exits.has(from.before) && to.before?.attack > 0) flash(el, 'hit', plan.impact, run)
}

// Use the existing gutter for long text. Group identical changes, and
// reveal all affected cards together, including multi-target effects.
function strip(view, run) {
  const { plan, table } = view
  const ribbon = table.querySelector('.ribbon')
  const show = (el, id, duration, delay) => {
    const fade = [0, 0, 1, 1, 0, 0].map((opacity, i) => ({
      opacity, offset: [0, .08, .18, .82, .92, 1][i],
    }))
    temporary(run(el, id, fade, duration, delay))
    const dim = [1, 0, 0, 1].map((opacity, i) => ({ opacity, offset: [0, .08, .92, 1][i] }))
    run(ribbon, 'caption', dim, duration, delay, 'none')
    const arrows = table.querySelector('.arrows')
    if (arrows && id === 'status') run(arrows, 'line-dim', dim, duration, delay, 'none')
  }
  if (plan.skill) {
    const skill = overlay(table, 'motion-strip skill')
    overlay(skill, 'stage-label', view.action.accelerate || view.action.detail?.includes('模式 ') ? '发动' : '能力')
    overlay(skill, 'stage-text', plan.skill)
    show(skill, 'ability', plan.reading, plan.ability)
  }
  if (!plan.linger) return
  const groups = new Map()
  for (const state of plan.states) {
    if (!state.notes.length) continue
    const key = [state.seat, state.zone, ...state.notes].join('|')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(state)
  }
  const bar = overlay(table, 'motion-strip status-changes')
  const details = []
  for (const group of groups.values()) {
    const { seat, zone, card, notes } = group[0]
    const who = zone === 'leader' ? SEATS[seat] + '·主战者' :
      SEATS[seat] + (zone === 'board' ? '·场' : '·手') + group.map(c => c.index + 1).join('、')
    const message = notes.join(' · ')
    const name = card && group.length === 1 ? view.translate(card.name) : ''
    details.push([who, name, message].filter(Boolean).join(' · '))
    const item = overlay(bar, 'change seat-' + seat)
    overlay(item, 'where', who)
    if (name) overlay(item, 'whose', name)
    overlay(item, 'what', message)
  }
  ribbon.title += '\n' + details.join('\n')
  if (bar.scrollWidth > bar.clientWidth) bar.classList.add('compact')
  if (bar.scrollWidth > bar.clientWidth) bar.classList.add('dense')
  if (bar.scrollWidth > bar.clientWidth || bar.scrollHeight > bar.clientHeight) {
    const messages = [...new Set(plan.states.flatMap(s => s.notes))]
    bar.replaceChildren()
    overlay(bar, 'stage-text', messages.join(' · '))
  }
  show(bar, 'status', plan.linger, plan.status)
}

export function feedback(view, before, after, exits, run) {
  const { plan, step, table, targets } = view
  strike(view, before, after, exits, run)
  for (const label of table.querySelectorAll('.link-label')) {
    prior(label, null, label.classList.contains('random-label') ? plan.randomAim : plan.aim, run)
  }
  const marked = new Map(view.routes.map(r => [r.link.to, r.kind]))
  for (const p of targets.highlights) if (!view.hidden || p.zone !== 'hand') marked.set(p, 'random')
  for (const [p, kind] of marked) {
    const el = p.zone === 'leader' ? after.players[p.seat].life.el : after.cards.get(p.after)?.el || exits.get(p.before)
    if (!el) continue
    const ring = overlay(el, 'mark mark-' + kind)
    const aim = kind === 'random' ? plan.randomAim : plan.aim
    temporary(run(ring, 'target', [{ opacity: 0 }, { opacity: 1, offset: .3 },
      { opacity: 1, offset: .8 }, { opacity: 0 }], plan.impact - aim + 50, aim))
  }
  for (const node of table.querySelectorAll('.departed')) prior(node, null, plan.sort + 90, run)
  for (const node of table.querySelectorAll('.life-change,.result')) prior(node, null, plan.impact, run)
  for (const [seat, change] of step.changes.entries()) {
    const life = after.players[seat].life.el, was = before.players[seat].life.el
    const player = life.closest('.player'), oldPlayer = was.closest('.player')
    for (const pile of ['hand', 'deck', 'grave']) {
      const selector = `[data-pile="${pile}"] .pile-count`
      prior(player.querySelector(selector), oldPlayer.querySelector(selector).textContent, plan.impact, run)
    }
    if (!change.life && !change.lifeLimit) continue
    prior(life.querySelector('b'), was.querySelector('b').textContent, plan.impact, run)
    const bar = player.querySelector('.bar i')
    run(bar, 'life-bar', [{ width: oldPlayer.querySelector('.bar i').style.width },
      { width: bar.style.width }], 285, plan.impact)
    if (change.lifeLimit) {
      prior(life.querySelector('span'), was.querySelector('span').textContent, plan.impact, run)
      prior(life.querySelector('strong'), null, plan.impact, run)
      flash(life, 'limit-light', plan.impact, run)
    } else vitality(life, change.life, plan.impact, run)
  }
  for (const { old, card, health, notes, evolve, barrier } of plan.states) {
    const el = after.cards.get(card)?.el, was = before.cards.get(old)?.el
    if (!el || !was) continue
    const direct = evolve && targets.origin?.before === old
    const when = direct ? 225 : plan.impact
    if (evolve) evolution(el, was, direct ? 0 : when, run)
    if (health) vitality(el, health, when, run)
    for (const selector of ['.cost', '.atk', '.def', '.keywords', '.boost', '.limit-loss']) {
      prior(el.querySelector(selector), was.querySelector(selector)?.textContent, when, run)
    }
    if (barrier) {
      flash(el, 'barrier', when, run)
      const blocked = !health && (targets.links.some(l => l.to.before === old) ||
        view.action.kind === 'attack' && targets.source === old)
      if (blocked) notes[notes.indexOf('失去屏障')] = '屏障抵挡'
    }
    if (notes.length) {
      const stacking = targets.origin?.stacked && targets.origin.after === card
      if (stacking) flash(el, 'stack', 340, run)
      run(el, 'changed', [0, 1, 1, 0].map(k => ({
        boxShadow: `0 0 ${17 * k}px ${2 * k}px rgba(111,226,255,${.56 * k})`,
      })), plan.linger, plan.status, 'none')
    }
  }
  for (const change of step.changes) {
    for (const card of change.board.arrived) {
      const el = after.cards.get(card)?.el
      if (el && (card.isEvolved || card.isSuperEvolved)) {
        const from = targets.origin?.after === card ? before.cards.get(targets.source)?.el : null
        evolution(el, from, plan.impact + 230, run)
      }
    }
  }
  strip(view, run)
}
