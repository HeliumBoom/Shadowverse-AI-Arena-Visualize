// Only markup produced by the template tag is trusted. All site/API strings
// are escaped, including those used in title and data attributes.
class Markup {
  constructor(value) { this.value = value }
  toString() { return this.value }
}
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
function encode(value) {
  if (value == null || value === false) return ''
  if (value instanceof Markup) return value.value
  if (Array.isArray(value)) return value.map(encode).join('')
  return String(value).replace(/[&<>"']/g, ch => entities[ch])
}
export function html(parts, ...fields) {
  let result = parts[0]
  fields.forEach((v, i) => { result += encode(v) + parts[i + 1] })
  return new Markup(result)
}

const paths = {
  logo: 'M12 2 3 7v10l9 5 9-5V7L12 2Zm0 0v5m0 10v5M3 7l4 2.3M21 7l-4 2.3M3 17l4-2.3M21 17l-4-2.3M12 7l5 5-5 5-5-5 5-5Z',
  play: 'M6 4 20 12 6 20Z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  prev: 'M6 5v14M18 5l-9 7 9 7Z', next: 'M18 5v14M6 5l9 7-9 7Z',
  back: 'm12 6-6 6 6 6m7-12-6 6 6 6', forward: 'm5 6 6 6-6 6m7-12 6 6-6 6',
  again: 'M4 11a8 8 0 1 1 2 7M4 5v6h6',
  first: 'M5 5v14M18 5l-7 7 7 7', last: 'M19 5v14M6 5l7 7-7 7',
  swap: 'M5 3 2 6l3 3M2 6h13a5 5 0 0 1 5 5M19 21l3-3-3-3m3 3H9a5 5 0 0 1-5-5',
  compare: 'M3 4h7v16H3ZM14 4h7v16h-7ZM12 2v20',
  flip: 'M4 7h14l-4-4m4 14H4l4 4M4 7v4m14 6v-4',
  eye: 'M2 12c5-9 15-9 20 0-5 9-15 9-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  blind: 'm3 3 18 18M10 5c5-1 9 2 12 7l-3 4M6 7l-4 5c4 6 8 8 14 6M9 9a4 4 0 0 0 6 6',
  link: 'm10 13 4-4m-5 1-3 3a4 4 0 0 0 6 6l3-3M9 8l3-3a4 4 0 0 1 6 6l-3 3',
  log: 'M3 5h18v14H3zM15 5v14M6 9h6m-6 4h5',
  text: 'M4 5h16M4 10h16M4 15h16M4 20h9',
  close: 'M5 5l14 14M5 19 19 5', down: 'm6 9 6 6 6-6',
  hp: 'M12 21 3 12C-3 5 6 0 12 7 18 0 27 5 21 12Z',
  deck: 'm4 8 8-4 8 4-8 4-8-4Zm0 4 8 4 8-4M4 16l8 4 8-4',
  hand: 'M9 19h11V4H9zm-4-3L2 7l4-1M6 20 4 5',
  grave: 'M4 20h16M6 17V9a6 6 0 0 1 12 0v8M9 10h6m-3-3v7',
  shield: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z',
  start: 'M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z',
  card: 'm7 3 13 3-4 16-13-3L7 3Zm4 6-2 3 2 3 2-3-2-3Z',
  attack: 'M5 19 19 5M18 11l2-7-7 2L6 13l5 5 7-7ZM3 12l9 9m-9-4 4 4',
  end: 'M5 20V4c5-6 9 5 15 0v10c-6 5-10-6-15 0',
  evolve: 'm5 12 7-7 7 7m-7-7v15',
  super: 'm5 11 7-7 7 7M5 19l7-7 7 7',
  act: 'm13 2-9 12h7l-1 8 10-13h-8Z',
  other: 'M5 12h14m-6-6 6 6-6 6',
  fuse: 'M4 5q8 0 8 7t8 7m0-14q-8 0-8 7t-8 7',
  crown: 'm3 6 5 5 4-8 4 8 5-5-2 11H5ZM6 21h12',
  info: 'M12 3a9 9 0 1 0 .01 0M12 11v6m0-10v.5',
  keyboard: 'M2 5h20v14H2ZM6 9h.3M10 9h.3M14 9h.3M18 9h.3M6 12h.3M10 12h.3M14 12h.3M18 12h.3M8 15h8',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  menu: 'M4 6h16M4 12h16M4 18h16',
  refresh: 'M3 11a9 9 0 0 1 16-5l2 3M21 4v5h-5m5 4a9 9 0 0 1-16 5l-2-3M3 20v-5h5',
}
export function icon(key, size = 18) {
  const fill = ['play', 'pause', 'hp'].includes(key) ? 'currentColor' : 'none'
  return html`<svg class="icon i-${key}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="${paths[key] || paths.other}"/></svg>`
}
export function tool(id, symbol, title, label = '', cls = '') {
  return html`<button type="button" class="tool ${cls}" data-do="${id}" title="${title}" aria-label="${title}">
    ${icon(symbol)}${label && html`<span>${label}</span>`}</button>`
}
