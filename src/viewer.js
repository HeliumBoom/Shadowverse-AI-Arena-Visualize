import { battle, cardDetail, playerDetail } from './board.js'
import { controls, history, help } from './shell.js'
import { html, icon } from './html.js'
import { compareTargets } from './compare.js'
import { attachArrows, drawArrows } from './arrows.js'
import { layout, moveCards, stopMotion } from './motion.js'
import { timeline } from './timeline.js'
import { cardMeta, imageUrl, loadCatalog } from './catalog.js'
import { clamp, makeReplay, stepUrl, turnJump, SIDES, opening } from './replay.js'
import { describe, translator } from './actions.js'

const compact = '(max-width: 1050px), (max-height: 575px)'
const keys = {
  ' ': 'play', ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'back', ArrowDown: 'forward',
  Home: 'start', End: 'end', f: 'flip', h: 'hands', b: 'compare', l: 'log', '?': 'help', Escape: 'original',
}

export class Viewer {
  constructor(root, replay, seq, signal, onClose, onRefresh) {
    this.root = root
    this.replay = replay
    this.onClose = onClose
    this.onRefresh = onRefresh
    this.signal = signal
    this.index = replay.atSeq(seq)
    this.speed = 1
    this.catalog = new Map()
    this.failedImages = new Set()
    this.translate = String
    this.hidden = !replay.game.handsRevealed
    this.flipped = false
    this.comparing = false
    this.preload = new Map()
    this.playing = false
    this.$ = selector => root.querySelector(selector)
    this.btn = id => this.$(`[data-do="${id}"]`)
    this.narrow = matchMedia(compact)
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)')
    root.innerHTML = controls(replay)
    root.className = 'viewer'
    root.classList.toggle('with-log', !this.narrow.matches)
    this.log = this.$('.log')
    this.table = this.$('.table')
    this.dialog = this.$('dialog')
    this.peek = this.$('.peek')
    this.track = this.$('.track')
    this.slider = this.$('.track input')
    if (this.$('.speed select')) this.$('.speed select').value = '1'
    this.bind()
    this.updateHandButton()
    this.updateLogButton()
    this.renderHistory()
    this.render()
    this.loadCards()
  }

  bind() {
    const bind = (el, type, fn, capture = false) => el?.addEventListener(type, fn, { capture, signal: this.signal })
    bind(this.root, 'click', e => this.click(e))
    bind(this.root, 'load', e => {
      if (e.target.tagName === 'IMG') e.target.parentElement?.classList.add('loaded')
    }, true)
    bind(this.root, 'error', e => {
      const img = e.target
      if (img.tagName !== 'IMG') return
      const meta = this.catalog.get(+img.dataset.id)
      if (meta?.evo && imageUrl(meta, true) === img.src && imageUrl(meta, false) !== img.src) {
        meta.evo = null
        if (meta.image) img.src = imageUrl(meta, false)
        else img.hidden = true
      } else {
        if (meta) meta.image = null
        img.hidden = true
      }
      this.failedImages.add(img.dataset.id)
      this.updateStatus()
    }, true)
    bind(this.slider, 'input', () => this.seek(+this.slider.value))
    bind(this.slider, 'pointermove', e => {
      if (e.pointerType === 'touch') return
      const box = this.slider.getBoundingClientRect()
      const ratio = clamp((e.clientX - box.left) / box.width, 0, 1)
      const index = Math.round(ratio * this.replay.last)
      const step = this.replay.steps[index]
      const tip = this.$('.seek-tip')
      tip.textContent = `${this.replay.turns[step.turn].label}   ·   第 ${index} 步`
      tip.style.left = `clamp(88px, ${ratio * 100}%, 100% - 88px)`
      tip.hidden = false
    })
    bind(this.slider, 'pointerleave', () => { this.$('.seek-tip').hidden = true })
    bind(this.$('.jump select'), 'change', e => { this.seek(+e.target.value); e.target.blur() })
    bind(this.$('.speed select'), 'change', e => {
      const speed = +e.target.value
      const remaining = Math.max(0, this.deadline - performance.now()) * this.speed
      for (const a of this.table.getAnimations({ subtree: true })) {
        a.playbackRate *= speed / this.speed
      }
      this.speed = speed
      if (this.playing) this.schedule(remaining)
      e.target.blur()
    })
    bind(this.narrow, 'change', () => this.toggleLog(!this.narrow.matches))
    bind(this.dialog, 'cancel', e => { e.preventDefault(); this.dismiss() })
    bind(document, 'keydown', e => this.key(e), true)
    bind(this.reduced, 'change', () => stopMotion(this.table))
    bind(document, 'visibilitychange', () => {
      if (document.hidden) {
        this.pause()
        stopMotion(this.table)
      }
    })
    bind(this.table, 'pointerover', e => {
      if (e.pointerType !== 'mouse' || this.dialog.open || this.playing) return
      const button = e.target.closest('[data-show]')
      if (!button || button.contains(e.relatedTarget)) return
      this.hidePeek()
      this.hoverTimer = setTimeout(() => {
        if (!button.isConnected || this.root.hidden || this.dialog.open || this.playing) return
        this.peek.innerHTML = cardDetail(this, button.dataset.show)
        this.peek.classList.toggle('left', button.getBoundingClientRect().left > window.innerWidth * .57)
        this.peek.hidden = false
      }, 260)
    })
    bind(this.table, 'pointerout', e => {
      const button = e.target.closest('[data-show]')
      if (button && !button.contains(e.relatedTarget)) this.hidePeek()
    })
    const observer = new ResizeObserver(() => {
      stopMotion(this.table)
      drawArrows(this.table, this.routes)
    })
    observer.observe(this.table)
    this.signal.addEventListener('abort', () => {
      observer.disconnect()
      stopMotion(this.table)
      this.preload.clear()
      clearTimeout(this.timer)
      clearTimeout(this.toastTimer)
      clearTimeout(this.cardsTimer)
      this.hidePeek()
      this.cardRequest?.abort()
      this.dialog.close()
    }, { once: true })
  }

  loadCards(force = false) {
    this.cardRequest?.abort()
    this.cardRequest = new AbortController()
    this.loading = true
    this.failedImages.clear()
    this.updateStatus()
    loadCatalog(this.replay, this.catalog, done => {
      this.loading = !done
      clearTimeout(this.cardsTimer)
      const refresh = () => {
        // Some logs qualify hand targets by printed stats. Reconcile the
        // snapshots again when the matching card set becomes available.
        this.replay = makeReplay(this.replay.game, this.catalog)
        this.translate = translator(this.replay.names, this.catalog)
        this.updateStatus()
        this.renderHistory()
        this.render()
        if (this.dialog.open) {
          if (this.showingCard) this.$('.modal-body').innerHTML = cardDetail(this, this.showingCard)
          if (this.showingPlayer != null) this.$('.modal-body').innerHTML = playerDetail(this, this.showingPlayer)
        }
      }
      if (done) refresh()
      else this.cardsTimer = setTimeout(refresh, 180)
    }, this.cardRequest.signal, force)
  }

  updateStatus() {
    const button = this.$('.status')
    const missing = new Set(this.failedImages)
    for (const id of this.replay.names.values()) if (!this.catalog.get(id)?.image) missing.add(String(id))
    button.hidden = !this.loading && !missing.size
    button.disabled = this.loading
    button.title = this.loading ? '正在加载官方简中卡牌索引' : '部分卡图未能加载，点击重试'
    button.textContent = this.loading ? '加载卡图…' : missing.size ? `${missing.size} 张缺图 · 重试` : ''
  }

  // Keep only the first two new images about to appear in the replay warm.
  // Avoid queuing every card on the site or sending requests for hidden hands.
  warmNext() {
    if (navigator.connection?.saveData || this.root.hidden) return
    const shown = new Set([...this.table.querySelectorAll('img')].map(img => img.src))
    const upcoming = new Map()
    for (const step of this.replay.steps.slice(this.index + 1, this.index + 6)) {
      for (const side of SIDES) {
        const cards = step.frame[side].board.concat(this.hidden ? [] : step.frame[side + 'Hand'])
        for (const card of cards) {
          const src = imageUrl(cardMeta(this.catalog, card), card.isEvolved || card.isSuperEvolved)
          if (!src || shown.has(src) || upcoming.has(src) || upcoming.size >= 2) continue
          const img = this.preload.get(src) || new Image()
          if (!img.src) {
            img.referrerPolicy = 'no-referrer'
            img.fetchPriority = 'low'
            img.src = src
          }
          upcoming.set(src, img)
        }
      }
    }
    this.preload = upcoming
  }

  renderHistory() {
    this.log.innerHTML = history(this)
    this.currentEntry = null
    if (!this.replay.hasHistory) this.log.scrollTop = this.log.scrollHeight
  }

  render(transition = false) {
    const { steps, last, turns, hasHistory } = this.replay
    const step = this.step = steps[this.index]
    stopMotion(this.table)
    const before = transition && !this.comparing && !this.reduced.matches && !this.root.hidden &&
      step.prev && this.displayFrame === step.prev ? layout(this.table, step.prev, this.hidden) : null
    this.action = describe(step, this.translate, this.hidden)
    this.hidePeek()
    this.displayFrame = this.comparing ? step.prev : step.frame
    this.targets = compareTargets(step, this.action, this.catalog)
    this.table.classList.toggle('opening', Boolean(opening(this.displayFrame)))
    this.table.classList.toggle('before', this.comparing)
    this.table.innerHTML = battle(this)
    this.table.dataset.frame = this.displayFrame.seq ?? this.index
    this.routes = attachArrows(this)
    drawArrows(this.table, this.routes)
    this.plan = step.prev && !this.comparing ? timeline(this) : null
    if (before) moveCards(this, before)
    this.warmNext()
    this.slider.value = this.index
    this.slider.setAttribute('aria-valuetext', `${turns[step.turn].label}，${this.action.text}`)
    this.$('.progress').style.width = `${last ? this.index * 100 / last : 0}%`
    this.$('.step').innerHTML = hasHistory
      ? html`<b>${this.index}</b> / ${last}` : html`第 ${step.frame.seq ?? 0} 步`
    this.$('.jump select').value = turns[this.comparing ? steps[this.index - 1].turn : step.turn].index
    if (last) {
      const compare = this.btn('compare')
      compare.disabled = !step.prev
      compare.setAttribute('aria-pressed', String(this.comparing))
      compare.title = this.comparing ? '返回操作结果 (B)' : '查看操作前的场面 (B)'
      compare.setAttribute('aria-label', compare.title)
      compare.querySelector('span').textContent = this.comparing ? '看结果' : '操作前'
      for (const id of ['start', 'prev', 'back']) this.btn(id).disabled = this.index === 0
      for (const id of ['next', 'end', 'forward']) this.btn(id).disabled = this.index === last
      if (this.index === last) this.playing = false
      this.playButton()
    }
    this.currentEntry?.removeAttribute('aria-current')
    this.currentEntry = this.$(`[data-step="${this.index}"]`)
    this.currentEntry?.setAttribute('aria-current', 'step')
    this.scrollLog()
  }

  scrollLog() {
    if (!this.currentEntry || !this.root.classList.contains('with-log')) return
    const box = this.currentEntry.getBoundingClientRect(), viewport = this.log.getBoundingClientRect()
    if (box.top < viewport.top + 24 || box.bottom > viewport.bottom - 25) {
      this.log.scrollTop += box.top - viewport.top - this.log.clientHeight * .38
    }
  }

  seek(index, automatic = false) {
    if (!automatic) this.pause()
    this.comparing = false
    this.index = clamp(index, 0, this.replay.last)
    this.render(true)
  }

  playButton() {
    const btn = this.btn('play')
    if (!btn) return
    const end = this.index === this.replay.last
    const label = this.playing ? '暂停' : end ? '从头播放' : '播放'
    btn.innerHTML = icon(this.playing ? 'pause' : end ? 'again' : 'play', 21)
    btn.title = label + ' (空格)'
    btn.setAttribute('aria-label', btn.title)
  }

  schedule(duration = this.plan?.duration ?? 1200) {
    clearTimeout(this.timer)
    if (!this.playing) return
    const delay = duration / this.speed
    this.deadline = performance.now() + delay
    this.timer = setTimeout(() => {
      this.seek(this.index + 1, true)
      this.schedule()
    }, delay)
  }

  pause() {
    clearTimeout(this.timer)
    this.playing = false
    this.playButton()
  }

  togglePlay() {
    if (!this.replay.last) return
    if (this.playing) return this.pause()
    if (this.comparing) this.seek(this.index)
    else if (this.index === this.replay.last) this.seek(0)
    this.hidePeek()
    this.playing = true
    this.playButton()
    this.schedule()
  }

  updateHandButton() {
    const button = this.btn('hands')
    button.disabled = !this.replay.game.handsRevealed
    button.title = button.disabled ? '对局未公开手牌' : (this.hidden ? '显示手牌' : '隐藏手牌') + ' (H)'
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', String(!this.hidden))
    button.innerHTML = html`${icon(this.hidden ? 'blind' : 'eye')}<span>手牌</span>`
  }

  updateLogButton() {
    this.btn('log').setAttribute('aria-pressed', String(this.root.classList.contains('with-log')))
  }

  toggleLog(show = !this.root.classList.contains('with-log')) {
    this.root.classList.toggle('with-log', show)
    this.updateLogButton()
    if (show) this.scrollLog()
  }

  hidePeek() {
    clearTimeout(this.hoverTimer)
    this.peek.hidden = true
  }

  modal(title, content) {
    this.pause()
    this.hidePeek()
    this.$('#modal-heading').textContent = title
    this.$('.modal-body').innerHTML = content
    this.dialog.showModal()
    this.$('.modal-body').scrollTop = 0
  }

  dismiss() {
    this.showingCard = null
    this.showingPlayer = null
    this.dialog.close()
  }

  notice(message) {
    const toast = this.$('.toast')
    clearTimeout(this.toastTimer)
    toast.textContent = message
    toast.hidden = false
    this.toastTimer = setTimeout(() => { toast.hidden = true }, 2200)
  }

  async share() {
    const url = stepUrl(location.href, this.step.logSeq)
    try {
      await navigator.clipboard.writeText(url)
      this.notice('已复制当前步骤链接')
    } catch {
      if (this.signal.aborted || this.root.hidden) return
      this.modal('复制回放链接', html`<input class="link-box" type="text" readonly value="${url}">`)
      this.$('.link-box').select()
    }
  }

  click(event) {
    if (event.target === this.dialog) {
      const b = this.dialog.getBoundingClientRect()
      if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) this.dismiss()
      return
    }
    const btn = event.target.closest('button')
    if (!btn || btn.disabled) return
    const data = btn.dataset
    if (data.step != null) {
      this.seek(+data.step)
      if (this.narrow.matches) this.toggleLog(false)
    } else if (data.show) {
      this.showingCard = data.show
      this.modal('卡牌详情', cardDetail(this, data.show))
    } else if (data.player != null) {
      this.showingPlayer = +data.player
      this.modal('玩家详情', playerDetail(this, +data.player))
    } else {
      this.command(data.do)
    }
  }

  key(event) {
    if (this.root.hidden || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        this.dialog.open || event.isComposing) return
    const target = event.composedPath()[0]
    if (target?.tagName === 'SELECT' || target?.isContentEditable) return
    const action = keys[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    if (!action) return
    if (event.key === 'Escape' && this.narrow.matches && this.root.classList.contains('with-log')) {
      this.toggleLog(false)
    } else if (!event.repeat || action === 'prev' || action === 'next') {
      this.command(action)
    }
    event.preventDefault()
    event.stopPropagation()
  }

  command(action) {
    switch (action) {
      case 'prev': this.seek(this.index - 1); break
      case 'next': this.seek(this.index + 1); break
      case 'start': this.seek(0); break
      case 'end': this.seek(this.replay.last); break
      case 'back': this.seek(turnJump(this.replay, this.index, -1)); break
      case 'forward': this.seek(turnJump(this.replay, this.index, 1)); break
      case 'play': this.togglePlay(); break
      case 'original': this.pause(); this.hidePeek(); stopMotion(this.table); this.onClose(); break
      case 'log': this.toggleLog(); break
      case 'compare':
        if (!this.step.prev) break
        this.pause()
        this.comparing = !this.comparing
        this.render(true)
        break
      case 'flip': this.flipped = !this.flipped; this.render(); break
      case 'hands':
        if (!this.replay.game.handsRevealed) break
        this.hidden = !this.hidden
        this.updateHandButton()
        this.renderHistory()
        this.render()
        break
      case 'share': this.share(); break
      case 'reload': this.pause(); this.onRefresh(); break
      case 'retry-cards':
        this.dismiss()
        this.loadCards(true)
        break
      case 'help': this.modal('回放操作', help); break
      case 'close': this.dismiss(); break
    }
  }
}
