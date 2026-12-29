// Executed inside the page against the installed bundle. Only the rendered
// board, playback controls, SVG paths and Web Animations are read here.
export function inspect(viewer, { indexes, play }) {
  const all = (el, sel) => [...el.querySelectorAll(sel)]
  const table = viewer.querySelector('.table')
  const get = sel => table.querySelector(sel)
  const slider = viewer.querySelector('.track input')
  const next = viewer.querySelector('[data-do=next]')
  const compare = viewer.querySelector('[data-do=compare]')
  const rect = el => el.getBoundingClientRect()
  const tag = el => {
    if (el.dataset.from) return 'out:' + el.dataset.from
    if (el.dataset.pile) return el.closest('[data-seat]').dataset.seat + ':' + el.dataset.pile
    if (el.dataset.player != null) return el.dataset.player + ':leader'
    return el.dataset.show || el.classList[0]
  }
  const center = el => {
    const b = rect(el)
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  function board(seat) {
    const row = get('[data-seat="' + seat + '"]')
    const value = (el, sel) => el.querySelector(sel)?.textContent.trim() ?? null
    const counters = ['.life b', '.pp b', '.ep b', '.sep b', '[data-pile=hand]', '[data-pile=deck]', '[data-pile=grave]']
    return {
      counters: counters.map(sel => Number(value(row, sel)?.match(/-?\d+/)?.[0])),
      hand: all(row, '.in-hand').map(el => [+el.dataset.id, +value(el, '.cost')]),
      board: all(row, '.on-field').map(el => [+el.dataset.id, value(el, '.atk'), value(el, '.def'),
        ...['amulet', 'evolved', 'super'].map(name => el.classList.contains(name))]),
    }
  }

  function lines(issues) {
    const box = rect(table)
    const sources = all(table, '.focus-source').map(rect)
    const targets = all(table, '.focus-target:not(.player), .player.focus-target .life').map(rect)
    const hit = (pt, b, gap) => pt.x + box.left >= b.left - gap && pt.x + box.left <= b.right + gap &&
      pt.y + box.top >= b.top - gap && pt.y + box.top <= b.bottom + gap
    const obstacles = all(table, '.ribbon > :not(.line,.source-art,.cast-icon), .player .pp, .player .agent, ' +
      '.piece:not(.focus-source,.focus-target)').map(rect).filter(b => b.width)
    return all(table, '.arrows g').map(group => {
      const path = group.querySelector('.beam')
      const length = path.getTotalLength()
      if (length < 7 || !sources.some(b => hit(path.getPointAtLength(0), b, 3)) ||
          !targets.some(b => hit(path.getPointAtLength(length), b, 15))) issues.add('arrow endpoint')
      for (let d = 0; d < length; d += 5) {
        const p = path.getPointAtLength(d)
        if (obstacles.some(b => hit(p, b, -1))) issues.add('arrow collision')
      }
      const kind = group.classList[0].split('-')[0]
      if (group.classList.contains('inferred') && (!get('.' + kind + '-label')?.textContent.includes('推断') ||
        getComputedStyle(path).strokeDasharray === 'none')) issues.add('inference label')
      return kind
    })
  }

  function layout() {
    const issues = new Set()
    const caption = get('.ribbon')
    if (caption.scrollWidth > caption.clientWidth + 5) issues.add('caption overflow')
    for (const marker of all(table, '.departed')) {
      if (marker.scrollHeight > marker.clientHeight + 2) issues.add('departed overflow')
    }
    for (const card of all(table, '.piece')) {
      const labels = all(card, '.atk,.def,.card-name,.keywords,.evo-tag,.amulet-tag,.used,.new-tag,.boost,.cost,.loss,.limit-loss,.gone')
      const boxes = labels.map(rect)
      for (let j = 0; j < boxes.length; j++) {
        const a = boxes[j]
        for (let k = j + 1; k < boxes.length; k++) {
          const b = boxes[k]
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (w >= 2 && h >= 2 && w * h > .12 * Math.min(a.width * a.height, b.width * b.height)) {
            issues.add('overlap ' + labels[j].classList[0] + '/' + labels[k].classList[0])
          }
        }
      }
    }
    return { lines: lines(issues), issues: [...issues], from: all(table, '.focus-source').map(tag),
      to: all(table, '.focus-target').map(tag) }
  }

  return indexes.map(index => {
    const moves = []
    if (play && index > 0) {
      const start = all(table, '.piece, [data-pile]').map(el => [tag(el), ...center(el)])
      next.click()
      const anim = table.getAnimations({ subtree: true })
      for (const a of anim) { a.pause(); a.currentTime = 0 }
      for (const a of anim) {
        if (['arrow', 'tip', 'reveal'].includes(a.id)) continue
        const el = a.effect.target
        const [x, y] = center(el)
        const original = start.find(([, u, v]) => Math.hypot(x - u, y - v) < 1.5)
        if (['overflow', 'swap-in', 'swap-out'].includes(a.id) &&
            (!el.classList.contains('anonymous-back') || el.querySelector('img') || el.textContent.trim())) {
          throw Error('Identifiable card on an anonymous animation')
        }
        moves.push([a.id, original?.[0], tag(el)])
      }
      for (const a of anim) a.finish()
    } else if (!play) {
      slider.value = index
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const row = { frame: +table.dataset.frame, after: layout() }
    if (!play) {
      if (index) { compare.click(); row.before = layout() }
      return row
    }
    return { ...row, moves, actual: [board(0), board(1)], caption: get('.ribbon').textContent,
      fresh: all(table, '.on-field.fresh').map(tag), thumb: !!get('.source-art img'),
      details: get('.source-art')?.dataset.show, limits: all(table, '.limit-loss').length, highlights: all(table, '.random-target').length,
      record: viewer.querySelector('[data-step="' + index + '"]').textContent }
  })
}
