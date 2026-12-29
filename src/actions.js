const verbs = [
  ['をエンハンスでプレイ', '爆能强化', 'play'],
  ['をアクセラレートでプレイ', '激奏', 'play'],
  ['をアミュレットとしてプレイ', '结晶', 'play'],
  ['を結晶でプレイ', '结晶', 'play'],
  ['をプレイ', '使用', 'play'],
  ['を超進化', '超进化', 'super'],
  ['を進化', '进化', 'evolve'],
  ['をアクト', '启动', 'act'],
  ['を融合', '融合', 'fuse'],
]

export function translator(names, catalog) {
  const translations = new Map()
  for (const [jp, id] of names) {
    const cn = catalog.get(id)?.name
    if (cn) translations.set(jp, cn)
  }
  const pattern = [...translations.keys()]
    .sort((a, b) => b.length - a.length)
    .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const regex = pattern ? new RegExp(pattern, 'g') : null
  return text => regex ? String(text).replace(regex, jp => translations.get(jp)) : String(text)
}

function explanation(raw, translate) {
  return translate(raw)
    .replaceAll('エクストラPP使用', '使用额外 PP')
    .replaceAll('対象：敵『', '目标为敌方「')
    .replaceAll('対象：自陣『', '目标为己方「')
    .replaceAll('自陣『', '己方「').replaceAll('敵『', '敌方「').replaceAll('』を破壊', '」破坏')
    .replaceAll('相手の場のフォロワーからランダム', '敌方战场上随机 ')
    .replace(/(\d+)枚に(\d+)ダメージ/g, '$1 名随从受到 $2 点伤害')
    .replaceAll('対象：相手リーダー', '目标为敌方主战者')
    .replaceAll('対象：自分リーダー', '目标为己方主战者')
    .replace(/『([^』]+)』を捨てる/g, '弃置「$1」')
    .replace(/『([^』]+)』をデッキに戻す/g, '将「$1」放回牌组')
    .replaceAll('』', '」').replaceAll('『', '「')
    .replaceAll('手札のカードを選択', '选择手牌')
    .replace(/[(（]コスト(\d+)[)）]/g, '（$1费）')
    .replace(/[(（]カウント(?:ダウン)?\s*(\d+)[)）]/g, '（倒计数 $1）')
    .replaceAll('モード', '模式 ')
    .replaceAll('相手の場のフォロワーすべてを', '敌方所有随从 ')
    .replaceAll('自分の場のフォロワーすべてを', '己方所有随从 ')
    .replaceAll('場の他のフォロワーすべてを消滅', '使场上其他所有随从消失')
    .replace(/相手の場のフォロワーすべてに(\d+)ダメージ/g, '对敌方所有随从造成 $1 点伤害')
    .replace(/自分の場の土の印を\+(\d+)する/g, '己方土之印 +$1')
    .replace(/【土の秘術_(\d+)】/g, '【土之秘术 $1】')
    .replace(/【リアニメイト_(\d+)】を行う/g, '发动【亡者召还 $1】')
    .replaceAll('これは守護を持つ', '获得守护').replaceAll('これは疾走を持つ', '获得疾驰')
    .replace(/(相手|自分)のリーダーに(\d+)ダメージ/g, (_, side, n) =>
      `对${side === '相手' ? '敌方' : '己方'}主战者造成 ${n} 点伤害`)
    .replace(/自分のリーダーを(\d+)回復/g, '己方主战者回复 $1 点生命')
    .replace(/自分のEPを(\d+)回復/g, '回复 $1 点进化点')
    .replace(/自分のデッキから(\d+)枚を引く/g, '抽 $1 张牌')
    .replace(/自分は「クレスト：([^」]+)」を持つ/g, '获得「纹章：$1」')
    .replace(/「([^」]+)」(\d+)枚を自分の場に出す/g, '召唤 $2 个「$1」')
    .replace(/「([^」]+)」(\d+)枚を自分の手札に加える/g, '将 $2 张「$1」加入手牌')
    .replace(/手札の「([^」]+)」を/g, '使手牌中的「$1」')
    .replace(/(\d+)枚の手札を捨てる/g, '弃置 $1 张手牌')
    .replaceAll('・', '，')
    .replaceAll('、', '，')
}

function namedCard(text) {
  const cost = text.match(/[（(]コスト\s*(\d+)[)）]$/)
  if (cost) return { name: text.slice(0, cost.index), cost: Number(cost[1]) }
  const m = text.match(/[（(](?:(\d+)\/(\d+)|カウント(?:ダウン)?\s*(\d+))[)）]$/)
  if (!m) return { name: text }
  return { name: text.slice(0, m.index), ...(m[3] != null
    ? { countdown: Number(m[3]) }
    : { attack: Number(m[1]), defense: Number(m[2]) }) }
}

export function matches(card, ref, catalog) {
  if (card.name !== ref.name) return false
  if (ref.cost != null && card.cost != null && ref.cost !== card.cost) return false
  if (ref.countdown != null && (card.type === 'follower' || card.countdown != null && ref.countdown !== card.countdown)) return false
  if (ref.attack == null) return true
  if (ref.zone !== 'hand' || card.attack != null) {
    return card.type !== 'amulet' && (card.attack == null || ref.attack === card.attack) &&
      (card.defense == null || ref.defense === card.defense)
  }
  const meta = catalog?.get(card.cardId)
  if (!meta) return true // Only the name and the exit order are available offline.
  return ref.attack === meta.atk + (card.atkMod || 0) && ref.defense === meta.life + (card.defMod || 0)
}

// An action can name several targets, including multiple copies with the same
// name. Keep the qualifiers on each individual reference, not on the whole log.
function effectTargets(raw) {
  const refs = []
  for (const m of raw.matchAll(/(相手の手札|自分の手札|手札|敵|相手の場|自陣|味方|自分の場)(?:の)?『([^』]+)』/g)) {
    refs.push({
      zone: m[1].includes('手札') ? 'hand' : 'board',
      enemy: /^(相手|敵)/.test(m[1]), ...namedCard(m[2]),
    })
  }
  for (const m of raw.matchAll(/対象[：:](相手|自分|敵|味方)(?:の)?リーダー/g)) {
    refs.push({ zone: 'leader', enemy: /^(相手|敵)/.test(m[1]) })
  }
  // The site's discard / return choices do not include the word "target".
  for (const m of raw.matchAll(/(?:^|[、，])『([^』]+)』を(捨てる|デッキに戻す|融合する)/g)) {
    const exit = m[2] === 'デッキに戻す' ? 'deck' : m[2] === '捨てる' ? 'discard' : 'fuse'
    refs.push({ zone: 'hand', enemy: false, exit, ...namedCard(m[1]) })
  }
  return refs
}

// Parsing is for annotations only. The board and resources always come from the snapshot.
export function describe(step, translate = String, hidden = false) {
  const { desc, type, logSeq, seat } = step
  if (logSeq == null) return { kind: 'start', text: '对局开始 · 抽取起始手牌' }
  if (type === 'mulligan' || /マリガン|全キープ/.test(desc)) {
    const n = desc.match(/(\d+)\s*枚/)?.[1]
    const count = desc.includes('全キープ') ? 0 : n == null ? null : Number(n)
    return { kind: 'swap', count, text: count === 0 ? '保留全部手牌' : count ? `更换 ${count} 张手牌` : '起手换牌' }
  }
  if (type === 'end_turn' || desc.endsWith('がターン終了')) {
    return { kind: 'end', text: '结束回合' }
  }
  if (type === 'resign' || desc.includes('リタイア')) return { kind: 'end', text: '认输' }
  const parts = desc.match(/^(.*?)(?:（(.+)）)?$/)
  const title = parts?.[1] || desc
  const rawDetail = parts?.[2] || ''
  const conceal = hidden && /手札|を捨てる|をデッキに戻す|を融合する/.test(rawDetail)
  const detail = explanation(conceal ? rawDetail.split('、').filter(s =>
    !/手札|を捨てる|をデッキに戻す|を融合する/.test(s)).join('、') : rawDetail, translate)
  if (title.endsWith('を攻撃')) {
    const line = title.slice(0, -3)
    // Some card names contain で. Prefer a known attacker on this side.
    const attackers = step.prev?.[seat === 1 ? 'second' : 'first']?.board || []
    const sourceName = attackers.map(c => c.name).filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .find(n => line.startsWith(n + 'で') || line.startsWith(n + '('))
    const pos = line.indexOf('で', sourceName?.length || 0)
    if (pos > 0) {
      const origin = namedCard(line.slice(0, pos))
      const source = origin.name
      const victim = namedCard(line.slice(pos + 1))
      const target = victim.name
      const leader = /^(?:相手の?)?リーダー$/.test(target)
      const refs = [{ ...victim, zone: leader ? 'leader' : 'board', enemy: true }]
      const dest = leader ? '主战者' : translate(target)
      return { kind: 'attack', source, target, leader, origin, refs, detail, text: `${translate(source)} → ${dest}` }
    }
  }
  if (title.endsWith('を融合')) {
    const pair = title.slice(0, -3)
    const hand = step.prev?.[seat === 1 ? 'secondHand' : 'firstHand'] || []
    const recipient = hand.map(c => c.name).filter(n => n && pair.startsWith(n + 'に'))
      .sort((a, b) => b.length - a.length)[0]
    const pos = recipient?.length ?? pair.lastIndexOf('に')
    if (pos > 0) {
      const origin = namedCard(pair.slice(0, pos))
      const material = namedCard(pair.slice(pos + 1))
      const refs = [{ zone: 'hand', enemy: false, exit: 'fuse', ...material }]
      return { kind: 'fuse', source: origin.name, origin, refs, detail,
        text: hidden ? '融合手牌' : `融合 ${translate(material.name)} → ${translate(origin.name)}` }
    }
  }
  for (const [suffix, label, kind] of verbs) {
    if (!title.endsWith(suffix)) continue
    const origin = namedCard(title.slice(0, -suffix.length))
    if (kind === 'play') origin.zone = 'hand'
    const source = origin.name
    const raw = rawDetail
    const refs = effectTargets(raw)
    const target = refs.find(ref => ref.zone === 'board')?.name
    const leader = refs.some(ref => ref.zone === 'leader')
    const cost = origin.cost == null ? '' : `（${origin.cost}费）`
    const discardCount = Number(raw.match(/(\d+)枚の手札を捨てる/)?.[1] || 0)
    return { kind, source, target, leader, origin, refs, raw, detail, discardCount,
      amulet: label === '结晶', accelerate: label === '激奏',
      text: `${label} ${translate(source)}${cost}` }
  }
  return { kind: 'other', text: translate(title) || '场面更新', detail }
}
