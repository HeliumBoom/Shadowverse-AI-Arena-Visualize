import { html, icon } from './html.js'
import { cardMeta, imageUrl } from './catalog.js'
import { activeSeat, clamp, keywords, list, opening, outcome, SEATS, SIDES, signed, TYPE } from './replay.js'

const range = n => Array.from({ length: clamp(n, 0, 30) }, (_, i) => i)
const evolved = c => c.isSuperEvolved ? '超进化' : c.isEvolved ? '进化' : ''
const displayName = (card, meta) => meta?.name || card.name || '#' + card.cardId

function art(card, meta, priority = 'auto') {
  const src = imageUrl(meta, evolved(card))
  return html`<span class="art">
    <span class="placeholder">${icon('logo', 30)}</span>
    ${src && html`<img alt="" referrerpolicy="no-referrer" draggable="false" decoding="async"
      fetchpriority="${priority}" src="${src}" data-id="${meta.artId ?? meta.id}">`}
  </span>`
}

function cardFlags(c) {
  const flags = keywords(c)
  if (c.countdown != null) flags.unshift(`吟唱 ${c.countdown}`)
  if (c.stackCount != null) flags.unshift(`堆叠 ${c.stackCount}`)
  if (c.cantAttack) flags.push('无法攻击')
  if (c.actedThisTurn) flags.push('已启动')
  if (c.boosts) flags.push('增幅 ' + c.boosts)
  if (c.x) flags.push('X=' + c.x)
  if (c.fused) flags.push(c.fusedThisTurn ? '本回合融合' : '已融合')
  if (c.atkMod || c.defMod) flags.push(`${signed(c.atkMod || 0)}/${signed(c.defMod || 0)}`)
  return flags
}

function piece(view, card, seat, zone, index) {
  const { step, catalog } = view
  const meta = cardMeta(catalog, card)
  const hand = zone === 'hand'
  const name = displayName(card, meta)
  const flags = cardFlags(card)
  const diff = step.changes[seat][zone]
  const before = view.comparing
  const wasSource = before && !view.targets.links.length && !view.targets.highlights.length && view.targets.source === card
  const wasTarget = before && view.targets.links.some(link => link.to.before === card)
  const willLeave = before && diff.left.includes(card) && !diff.unconfirmed?.has(card)
  const prev = before ? card : diff.previous.get(index)
  const stats = !hand && card.attack != null && card.defense != null
  const fresh = !prev && step.prev && !diff.unconfirmed?.has(card)
  const state = evolved(card)
  const maxLoss = stats && prev && prev.maxDefense > card.maxDefense ? prev.maxDefense - card.maxDefense : 0
  const damage = !maxLoss && stats && prev && prev.defense > card.defense ? prev.defense - card.defense : 0
  const source = !before && !hand && view.targets?.origin?.after === card
  const label = [name, hand ? `费用 ${card.cost}` : '', state, stats && `${card.attack}/${card.defense}`, ...flags].filter(Boolean).join(' · ')
  const classes = [
    wasSource && 'focus-source', wasTarget && 'focus-target', willLeave && 'leaving',
    'piece', hand ? 'in-hand' : 'on-field', fresh && 'fresh', source && 'source',
    state && (card.isSuperEvolved ? 'super' : 'evolved'), damage && 'hurt',
    card.attacksThisTurn > 0 && 'attacked', card.type === 'amulet' && 'amulet',
  ].filter(Boolean).join(' ')
  return html`<button type="button" class="${classes}" data-show="${seat}:${zone}:${index}"
      data-id="${card.cardId}" aria-label="${label}">
    ${art(card, meta, hand ? 'auto' : 'high')}
    ${hand && card.cost != null && html`<span class="cost ${meta && card.cost < meta.cost ? 'reduced' : ''}">${card.cost}</span>`}
    ${!hand && state && html`<span class="evo-tag">${icon(card.isSuperEvolved ? 'super' : 'evolve', 13)}${state}</span>`}
    ${!hand && card.type === 'amulet' && html`<span class="amulet-tag">护符</span>`}
    ${!hand && card.attacksThisTurn > 0 && html`<span class="used">${icon('attack', 14)}${card.attacksThisTurn > 1 ? card.attacksThisTurn : ''}</span>`}
    ${fresh && html`<span class="new-tag">${hand ? '入手' : '入场'}</span>`}
    ${willLeave && html`<span class="gone">${hand ? '离手' : '离场'}</span>`}
    ${maxLoss ? html`<span class="limit-loss" title="生命上限 ${prev.maxDefense} → ${card.maxDefense}">上限 −${maxLoss}</span>` : ''}
    ${damage ? html`<span class="loss">−${damage}</span>` : ''}
    <span class="piece-info">
      ${hand && (card.boosts || card.x || card.fused) ? html`<span class="boost">${card.boosts ?
        html`增<span>幅</span> ${card.boosts}` : card.x ? 'X=' + card.x : '融合'}</span>` : ''}
      ${!hand && flags.length ? html`<span class="keywords">${flags.join(' · ')}</span>` : ''}
      <span class="card-name">${name}</span>
    </span>
    ${stats && html`<span class="atk ${prev && prev.attack < card.attack ? 'rise' : ''}">${card.attack}</span>
      <span class="def ${card.defense < card.maxDefense ? 'wounded' : ''}">${card.defense}</span>`}
  </button>`
}

function handZone(view, seat) {
  const frame = view.displayFrame
  const side = SIDES[seat]
  const count = frame[side].handCount ?? frame[side + 'Hand'].length
  const visible = !view.hidden && frame[side + 'Hand'].length > 0
  return html`<div class="zone hand" style="--count:${clamp(count, 1, 12)}" aria-label="${SEATS[seat]}手牌">
    ${count ? range(count).map(i => {
      const c = visible && frame[side + 'Hand'][i]
      return c ? piece(view, c, seat, 'hand', i) :
        html`<span class="back" aria-label="未显示的手牌">${icon('logo', 25)}</span>`
    }) : html`<span class="empty-hand">暂无手牌</span>`}
  </div>`
}

function fieldZone(view, seat) {
  const board = view.displayFrame[SIDES[seat]].board
  const start = Math.floor((5 - board.length) / 2)
  return html`<div class="zone field" aria-label="${SEATS[seat]}场上 ${board.length} 张">
    ${range(Math.max(5, board.length)).map(i => {
      const index = i - Math.max(0, start)
      const c = board[index]
      return c ? piece(view, c, seat, 'board', index) :
        html`<span class="slot" aria-hidden="true">${icon('start', 18)}</span>`
    })}
  </div>`
}

function crestLabel(c, translate) {
  const name = translate(c.name).replace(/^信仰：/, '')
  return [name, c.countdown != null ? `吟唱 ${c.countdown}` : '',
    c.faith || c.name?.startsWith('信仰') ? `信仰 ${c.faith || 0}` : '',
    c.stage ? '阶段 ' + c.stage : ''].filter(Boolean).join(' · ')
}

function playerPlate(view, seat) {
  const { step, replay, translate } = view
  const side = SIDES[seat], p = view.displayFrame[side]
  const delta = view.comparing ? 0 : step.changes[seat].life
  const limit = step.changes[seat].lifeLimit
  const name = p.agentName || replay.game[side + 'AgentName']
  const active = activeSeat(view.displayFrame) === seat
  const label = opening(view.displayFrame) ? '换牌中' : '行动中'
  const hp = clamp(100 * p.life / (p.maxLife || 20), 0, 100)
  return html`<button type="button" class="player ${view.comparing && view.targets.leader === seat ? 'focus-target' : ''}" data-player="${seat}" aria-label="查看${SEATS[seat]}状态 · ${name}">
    <span class="identity">
      <span class="seat-mark">${SEATS[seat]}</span>
      ${active && html`<span class="active"><i></i>${label}</span>`}
      <span class="agent" title="${name}">${name}</span>
    </span>
    <span class="vitals">
      <span class="life ${delta < 0 && !limit ? 'damaged' : ''}">
        ${icon('hp', 20)}<b>${p.life}</b><span>/ ${p.maxLife}</span>
        ${delta ? html`<strong class="${limit ? 'limit-change' : delta > 0 ? 'heal' : 'hit'}">${signed(delta)}</strong>` : ''}
      </span>
      <span class="bar"><i style="width:${hp}%"></i></span>
    </span>
    <span class="pp">
      <span class="stat-label">PP</span> <b>${p.pp}</b><span>/ ${p.maxPp}</span>
      ${p.canUseExtraPp && html`<strong class="extra" title="可使用额外 PP">+1</strong>`}
      <span class="pips">${range(Math.max(10, p.maxPp)).map(k => html`<i class="${k < p.pp ? 'filled' : k < p.maxPp ? 'spent' : ''}"></i>`)}</span>
    </span>
    <span class="evolution">
      ${['ep', 'sep'].map(k => html`<span class="${k}"><span class="stat-label">${k.toUpperCase()}</span>
        <b>${p[k]}</b>${range(Math.max(2, p[k])).map(i => html`<i class="${i < p[k] ? 'filled' : ''}"></i>`)}</span>`)}
    </span>
    <span class="counts">
      ${[['hand', '手牌', p.handCount], ['deck', '牌组', p.deckCount], ['grave', '墓场', p.graveyardCount]].map(
        ([symbol, title, value]) => html`<span data-pile="${symbol}" title="${title}">${icon(symbol, 15)}<small>${title}</small><span class="pile-count">${value}</span></span>`)}
    </span>
    <span class="effects">
      ${p.showRally && html`<span>协作 ${p.rally}</span>`}
      ${p.crests.length ? html`<span title="${p.crests.map(c => crestLabel(c, translate)).join('\n')}">纹章 ${p.crests.length}</span>` : ''}
      ${p.combo > 0 && html`<span>连击 ${p.combo}</span>`}
      ${icon('info', 14)}
    </span>
  </button>`
}

function playerSide(view, seat, top) {
  const mulligan = opening(view.displayFrame)
  const active = activeSeat(view.displayFrame) === seat
  return html`<section class="side seat-${seat} ${top ? 'top' : 'bottom'} ${active ? 'turn' : ''}" data-seat="${seat}">
    ${playerPlate(view, seat)}
    <div class="zones">
      ${handZone(view, seat)}
      ${!mulligan && fieldZone(view, seat)}
    </div>
  </section>`
}

export function battle(view) {
  const { step, replay, action, flipped } = view
  const end = !view.comparing && !replay.live && step.index === replay.last && (replay.game.status === 'finished' || replay.game.isAborted)
  const origin = view.targets?.origin
  const card = origin?.before || origin?.after || { cardId: replay.names.get(action.source) }
  const source = !(view.hidden && action.kind === 'fuse') &&
    (cardMeta(view.catalog, action.amulet ? { ...card, type: 'amulet' } : card) ||
      (action.accelerate && card.cardId && { id: card.cardId, name: view.translate(action.source) }))
  const desc = [view.hidden ? action.text : step.desc, action.detail].filter(Boolean).join('\n')
  const overflow = step.changes.findIndex(c => c.overflow)
  const inferred = origin?.inferred && !(view.hidden && origin.zone === 'hand') ||
    action.kind !== 'swap' && step.changes.some(c => c.board.ambiguous.size || !view.hidden && c.hand.ambiguous.size)
  const note = overflow >= 0 ? SEATS[overflow] + '爆牌·推断' :
    inferred && !view.targets.links.some(l => l.inferred) && !view.targets.highlights.length ? '位置推断' : ''
  return html`${playerSide(view, flipped ? 0 : 1, true)}
    <div class="ribbon seat-${step.seat ?? 'none'}" title="${desc}">
      <span class="line"></span>
      ${view.comparing && html`<strong class="before-tag">操作前</strong>`}
      ${end && html`<strong class="result">${icon('crown', 18)}${outcome(replay.game)}</strong>`}
      ${!end && step.seat != null && html`<span class="actor">${SEATS[step.seat]}</span>`}
      ${source ? html`<button type="button" class="source-art" data-show="${action.accelerate ? 'accelerate' : 'meta'}:${source.id}" aria-label="查看${action.accelerate ? '激奏 · ' : ''}${source.name}">${art({}, source)}</button>`
        : html`<span class="cast-icon">${icon(action.kind === 'play' ? 'card' : action.kind)}</span>`}
      ${note && html`<span class="inference-note">${note}</span>`}
      <span class="ribbon-text">${action.text}</span>
      ${!view.comparing && step.changes.map((c, i) => c.life ? html`<span class="life-change ${c.lifeLimit ? 'limit-change' : c.life < 0 ? 'hit' : 'heal'}">${SEATS[i]} ${icon('hp', 12)} ${signed(c.life)}</span>` : '')}
      <span class="line"></span>
    </div>
    ${playerSide(view, flipped ? 1 : 0, false)}`
}

export function cardDetail(view, key) {
  const [seat, zone, index] = key.split(':')
  const side = SIDES[seat]
  const frame = view.displayFrame
  if (zone === 'hand' && view.hidden) return ''
  const accelerate = seat === 'accelerate'
  const card = seat === 'meta' || accelerate ? { cardId: Number(zone), name: accelerate ? view.action?.source : '' } :
    zone === 'hand' ? frame[side + 'Hand'][index] : frame[side]?.board[index]
  if (!card) return ''
  const meta = cardMeta(view.catalog, card)
  const name = displayName(card, meta)
  const state = evolved(card)
  const skill = accelerate ? meta?.accelerate?.skill : (state && meta?.evoSkill) || meta?.skill
  const flags = cardFlags(card)
  if (card.playedThisTurn) flags.push('本回合使用')
  if (card.attacksThisTurn) flags.push('已攻击 ' + card.attacksThisTurn + ' 次')
  return html`<article class="card-detail">
    <div class="full-art">${art(card, meta)}</div>
    <div class="detail-text">
      <div class="eyebrow">${accelerate ? '激奏 · 法术' : TYPE[card.type || meta?.type] || '卡牌'}${meta && meta.id !== card.cardId
        ? ` · 回放 #${card.cardId} · 结晶 #${meta.id}` : `${meta?.token ? ' · 衍生牌' : ''} · #${card.cardId}`}</div>
      <h2>${name}</h2>
      ${card.name && name !== card.name && html`<div class="jp">${card.name}</div>`}
      <div class="traits">
        ${state && html`<b>${state}</b>`}
        ${card.cost != null && html`<span>当前费用 ${card.cost}</span>`}
        ${card.attack != null && html`<span>攻击 ${card.attack}</span><span>生命 ${card.defense} / ${card.maxDefense}</span>`}
        ${flags.map(flag => html`<span>${flag}</span>`)}
      </div>
      ${!accelerate && meta && html`<p class="base">原始费用 ${meta.cost}${meta.type === 'follower' ? ` · 基础攻防 ${meta.atk}/${meta.life}` : ''}</p>`}
      ${meta?.artId && html`<p class="base">结晶形态沿用原卡图</p>`}
      ${accelerate && html`<p class="base">${meta?.accelerate?.cost != null
        ? `激奏费用 ${meta.accelerate.cost} PP` : `本步 PP 净变化 ${signed(view.step.changes[view.step.seat].pp)}`}</p>`}
      ${skill && html`<p class="ability">${skill}</p>`}
      ${accelerate && !skill && html`<p class="base">未取得可核实的激奏能力。</p>`}
      ${!accelerate && zone === 'hand' && meta?.accelerate?.skill &&
        html`<p class="ability">【激奏 ${meta.accelerate.cost}】${meta.accelerate.skill}</p>`}
      ${meta && !meta.token && html`<a class="official" href="https://shadowverse-wb.com/chs/deck/cardslist/card/?card_id=${meta.id}"
        target="_blank" rel="noopener noreferrer">在官方卡库中查看 ${icon('link', 14)}</a>`}
      ${!meta && html`<p class="base">暂无官方简中资料，以上为回放记录。</p>`}
    </div>
  </article>`
}

export function playerDetail(view, seat) {
  const side = SIDES[seat], player = view.displayFrame[side]
  const rating = view.replay.game[side + 'AgentRating']
  const details = [
    ['生命', `${player.life}/${player.maxLife}`], ['PP', `${player.pp}/${player.maxPp}`],
    ['可用 PP', player.availablePp], ['进化点', player.ep], ['超进化点', player.sep],
    ['手牌', player.handCount], ['牌组', player.deckCount], ['墓场', player.graveyardCount],
    ['消失', player.banishedCount], ['协作', player.rally], ['连击', player.combo],
    ['己方回合', player.turnCount],
  ]
  const countIds = ids => {
    const counts = new Map()
    for (const id of list(ids)) counts.set(id, (counts.get(id) || 0) + 1)
    return [...counts].map(([id, n]) => html`<span>${view.catalog.get(id)?.name || '#' + id} ×${n}</span>`)
  }
  return html`<article class="profile seat-${seat}">
    <div class="eyebrow">${SEATS[seat]} · 玩家状态</div>
    <h2>${player.agentName}</h2>
    ${rating != null && html`<p class="base">对战评分 ${rating}${view.replay.game[side + 'AgentProvisional'] ? '（暂定）' : ''}</p>`}
    <dl>${details.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v ?? '—'}</dd></div>`)}</dl>
    <h3>纹章</h3>
    <div class="traits">${player.crests.length ? player.crests.map(c => html`<span>${crestLabel(c, view.translate)}</span>`) : '暂无纹章'}</div>
    ${player.destroyedFollowerCardIds?.length ? html`<h3>被破坏的卡牌</h3><div class="traits">${countIds(player.destroyedFollowerCardIds)}</div>` : ''}
    ${player.artifactKindCardIds?.length ? html`<h3>创造物种类</h3><div class="traits">${countIds(player.artifactKindCardIds)}</div>` : ''}
  </article>`
}
