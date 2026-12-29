const OFFICIAL = 'https://shadowverse-wb.com'
const CACHE_AGE = 7 * 86400_000
const hash = s => /^[0-9a-f]{32}$/i.test(s) ? s : null

export function imageUrl(card, evolved) {
  const key = (evolved && hash(card?.evo)) || hash(card?.image)
  return key ? `${OFFICIAL}/uploads/card_image/chs/card/${key}.png` : ''
}

// The arena can keep a follower's id for its crystal form. The paired
// entry in the same set needs a matching name and type, not just a nearby id.
export function cardMeta(catalog, card) {
  let meta = catalog.get(card?.cardId)
  if (!meta) return
  if (card.type === 'amulet' && meta.type === 'follower') {
    const crystal = catalog.get(meta.id + 2)
    if (crystal?.name !== '结晶：' + meta.name || crystal.type !== 'amulet') return
    meta = crystal
  }
  if (meta.type === 'amulet' && !meta.image && meta.name?.startsWith('结晶：')) {
    const base = catalog.get(meta.id - 2)
    if (base?.image && meta.name === '结晶：' + base.name) {
      return { ...meta, image: base.image, artId: base.id }
    }
  }
  return meta
}

function ability(text) {
  return String(text || '').replace(/<hr>/gi, '\n').replace(/<[^>]+>/g, '')
    .replaceAll('_', ' ').replace(/\n+/g, '\n').trim()
}

export function compactSet(payload) {
  const result = []
  const add = (c, e) => {
    if (!c?.name || !Number.isSafeInteger(c.card_id)) return
    const skill = ability(c.skill_text)
    const evoSkill = ability(e?.skill_text)
    const data = payload.data
    const ids = data.cards?.[c.card_id]?.specific_effect_card_ids
    const forms = Array.isArray(ids) ? ids.map(id => data.specific_effect_card_info?.[id]) : []
    const spell = forms.find(f => f?.specific_effect_type === 3 && data.specific_effect_type_names?.[3] === '激奏')
    const accelerate = spell && { cost: spell.cost, skill: ability(spell.skill_text), type: 'spell' }
    result.push({
      id: c.card_id, name: c.name, cost: c.cost, atk: c.atk, life: c.life, class: c.class,
      type: ({ 1: 'follower', 2: 'amulet', 3: 'amulet', 4: 'spell' })[c.type],
      token: Boolean(c.is_token), accelerate, skill, evoSkill: evoSkill !== skill ? evoSkill : '',
      image: hash(c.card_image_hash), evo: hash(e?.card_image_hash),
    })
  }
  for (const item of Object.values(payload?.data?.card_details || {})) {
    add(item.common, item.evo)
    add(item.common?.starter_card, item.evo?.starter_card)
  }
  if (!result.length) throw Error('官方卡包数据格式不可识别')
  return result
}

export function packId(cardId) {
  const prefix = Math.floor(cardId / 100000)
  // 100xxxxx is the basic set. 900xxxxx tokens come with their parent sets.
  return prefix >= 100 && prefix < 200 ? 9900 + prefix : null
}

function requestPack(setId, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const fail = () => reject(Error(`无法读取简中卡包 ${setId}`))
    const request = GM_xmlhttpRequest({
      method: 'GET',
      anonymous: true,
      url: `${OFFICIAL}/web/CardSet/cardList?card_set_id=${setId}`,
      headers: { Lang: 'chs', Accept: 'application/json' },
      timeout: 15000,
      onload(response) {
        if (response.status !== 200) return fail()
        try { resolve(compactSet(JSON.parse(response.responseText))) }
        catch (e) { reject(e) }
      },
      onerror: fail, ontimeout: fail, onabort: fail,
    })
    signal.addEventListener('abort', () => request?.abort(), { once: true })
  })
}

function cacheRead(key) {
  try {
    const saved = GM_getValue(key, null)
    if (Array.isArray(saved?.cards) && saved.cards.length) return saved
  } catch { /* Cache unavailable in this userscript manager. */ }
  return null
}

export async function loadCatalog(replay, catalog, onChange, signal, force = false) {
  const key = id => 'svwb:chs:v2:' + id
  const ids = new Set(replay.names.values())
  const packs = new Set([...ids].map(packId).filter(Boolean))
  const add = items => {
    for (const c of items) {
      if (!c?.id || !c.name) continue
      // Old caches omitted the official type 3 (countdown amulets).
      if (!c.type && c.name.startsWith('结晶：')) c.type = 'amulet'
      catalog.set(c.id, c)
    }
  }
  const queue = []
  for (const id of packs) {
    const cached = cacheRead(key(id))
    // Keep the previous image and text cache usable while fetching the
    // additional form data, including when the pack server is unavailable.
    const fallback = cached || cacheRead('svwb:chs:v1:' + id)
    if (fallback) add(fallback.cards)
    if (force || !cached || Date.now() - cached.time >= CACHE_AGE) queue.push(id)
  }
  const worker = async () => {
    while (!signal.aborted && queue.length) {
      const id = queue.shift()
      try {
        const cards = await requestPack(id, signal)
        if (signal.aborted) return
        add(cards)
        try { GM_setValue(key(id), { time: Date.now(), cards }) } catch { /* memory only */ }
        onChange(false)
      } catch (error) {
        if (!signal.aborted) console.warn('[SV Replay]', error.message)
      }
    }
  }
  if (queue.length) {
    onChange(false)
    await Promise.all([worker(), worker(), worker()])
  }
  if (!signal.aborted) onChange(true)
}

export async function fetchGame(id, signal) {
  const response = await fetch(`https://api.sv-ai-arena.dev/api/games/${id}/spectate`, {
    credentials: 'omit', signal,
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    if (data?.error === 'replay_incompatible_rules_version') throw Error('网站当前不支持这个规则版本的回放。')
    if (response.status === 401 || response.status === 403) throw Error('这场对局未开放公开观战，请查看原版页面。')
    throw Error(`读取公开回放失败 (HTTP ${response.status})`)
  }
  const game = await response.json()
  if (game.gameId?.toLowerCase() !== id.toLowerCase()) throw Error('回放与当前对局不匹配。')
  return game
}
