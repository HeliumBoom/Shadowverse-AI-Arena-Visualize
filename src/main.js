import css from './style.css'
import { brand } from './shell.js'
import { html, icon } from './html.js'
import { fetchGame } from './catalog.js'
import { makeReplay, route } from './replay.js'
import { Viewer } from './viewer.js'

const mountId = 'svwb-arena-replay'
let mounted = null
let lastUrl

function mount({ id, seq }) {
  const host = document.createElement('div')
  host.id = mountId
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = css
  const root = document.createElement('section')
  root.tabIndex = -1
  root.setAttribute('aria-label', 'SV AiRENA 可视化回放')
  const open = document.createElement('button')
  open.type = 'button'
  open.className = 'launch'
  open.innerHTML = html`${icon('logo', 20)} 可视化回放`
  const site = document.getElementById('root')
  const wasInert = site?.inert
  const overflow = document.documentElement.style.overflow
  shadow.append(style, root, open)
  document.body.append(host)
  let viewer, session, timeout

  function visible(show) {
    root.hidden = !show
    open.hidden = show
    document.documentElement.style.overflow = show ? 'hidden' : overflow
    if (site) site.inert = show || wasInert
    if (show) {
      root.focus({ preventScroll: true })
      viewer?.scrollLog()
    }
  }

  // Use the site's own range control only when it describes the same replay.
  // Keep both views usable if a later site release removes or changes it.
  function nativeSlider() {
    if (!site || !viewer?.replay.last) return null
    const ranges = site.querySelectorAll(`input[type="range"][min="0"][max="${viewer.replay.last}"][step="1"]`)
    return ranges.length === 1 ? ranges[0] : null
  }

  let nativePosition = null
  function showOriginal() {
    visible(false)
    nativePosition = null
    const slider = nativeSlider()
    if (!slider) return
    const index = viewer.index - Number(viewer.comparing)
    if (slider.valueAsNumber !== index) {
      slider.valueAsNumber = index
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    }
    nativePosition = index
  }

  function boot(message = '') {
    root.className = 'boot'
    root.innerHTML = html`<div class="boot-panel">
      ${brand}
      ${message ? html`<p>${message}</p><button type="button" class="retry">重新读取</button>` :
        html`<p><i class="spinner"></i> 正在读取回放…</p>`}
      <button type="button" class="exit">查看原版页面</button>
    </div>`
    root.querySelector('.exit').onclick = () => visible(false)
    const retry = root.querySelector('.retry')
    if (retry) retry.onclick = load
  }

  async function load() {
    session?.abort()
    session = new AbortController()
    const { signal } = session
    clearTimeout(timeout)
    const connection = new AbortController()
    signal.addEventListener('abort', () => connection.abort(), { once: true })
    timeout = setTimeout(() => connection.abort(), 18000)
    viewer = null
    boot()
    try {
      const game = await fetchGame(id, connection.signal)
      if (signal.aborted) return
      const replay = makeReplay(game)
      viewer = new Viewer(root, replay, seq, signal, showOriginal, load)
    } catch (error) {
      if (signal.aborted) return
      session.abort()
      boot(connection.signal.aborted && error.name === 'AbortError' ? '连接超时，请检查网络后重试。' :
        error instanceof TypeError ? '无法读取观战数据，请检查网络或查看原版页面。' : error.message)
      console.warn('[SV Replay]', error)
    } finally {
      if (session.signal === signal) clearTimeout(timeout)
    }
  }
  open.onclick = () => {
    const slider = nativeSlider()
    visible(true)
    if (slider && nativePosition != null && slider.valueAsNumber !== nativePosition) {
      viewer.seek(slider.valueAsNumber)
    }
  }
  visible(true)
  load()
  return () => {
    clearTimeout(timeout)
    session.abort()
    if (!root.hidden) visible(false)
    host.remove()
  }
}

function syncRoute() {
  if (location.href === lastUrl) return
  const old = lastUrl ? route(lastUrl) : null
  lastUrl = location.href
  const target = route(lastUrl)
  if (old && old.id === target?.id && old.seq === target.seq) return
  mounted?.()
  mounted = null
  if (target && !document.getElementById(mountId)) mounted = mount(target)
}

// The site uses client-side navigation. Observe URL changes without patching
// the site's router or intercepting any of its authenticated requests.
if (window.top === window.self) {
  syncRoute()
  window.addEventListener('popstate', syncRoute)
  window.addEventListener('pageshow', syncRoute)
  if (window.navigation) window.navigation.addEventListener('currententrychange', syncRoute)
  else window.setInterval(syncRoute, 750)
}
