import { SEATS, SIDES } from './replay.js'

const verbs = [
  ['をエンハンスでプレイ', '爆能强化', 'play'],
  ['をアクセラレートでプレイ', '激奏', 'play'],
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
    .replaceAll('モード', '模式 ')
    .replaceAll('相手の場のフォロワーすべてを', '敌方所有随从 ')
    .replaceAll('自分のデッキから1枚を引く・自分のリーダーを3回復', '抽 1 张牌，己方主战者回复 3 点生命')
    .replaceAll('、', '，')
}

function namedCard(text) {
  const m = text.match(/[（(](?:(\d+)\/(\d+)|カウント(?:ダウン)?\s*(\d+))[)）]$/)
  if (!m) return { name: text }
  return { name: text.slice(0, m.index), ...(m[3] != null
    ? { countdown: Number(m[3]) }
    : { attack: Number(m[1]), defense: Number(m[2]) }) }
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
  for (const m of raw.matchAll(/(?:^|[、，])『([^』]+)』を(?:捨てる|デッキに戻す|融合する)/g)) {
    refs.push({ zone: 'hand', enemy: false, ...namedCard(m[1]) })
  }
  return refs
}

// Parsing is for annotations only. The board and resources always come from the snapshot.
export function describe(step, translate = String) {
  const { desc, type, logSeq, seat } = step
  if (logSeq == null) return { kind: 'start', text: '对局开始 · 抽取起始手牌' }
  if (type === 'mulligan' || desc.includes('マリガン')) {
    const count = desc.match(/(\d+)\s*枚/)?.[1]
    return { kind: 'swap', text: count === '0' ? '保留全部手牌' : count ? `更换 ${count} 张手牌` : '起手换牌' }
  }
  if (type === 'end_turn' || desc.endsWith('がターン終了')) {
    return { kind: 'end', text: '结束回合' }
  }
  if (type === 'resign' || desc.includes('リタイア')) return { kind: 'end', text: '认输' }
  const parts = desc.match(/^(.*?)(?:（(.+)）)?$/)
  const title = parts?.[1] || desc
  const detail = explanation(parts?.[2] || '', translate)
  if (title.endsWith('を攻撃')) {
    const line = title.slice(0, -3)
    // Some card names contain で. Prefer a known attacker on this side.
    const attackers = step.prev?.[SIDES[seat]]?.board || []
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
  for (const [suffix, label, kind] of verbs) {
    if (!title.endsWith(suffix)) continue
    const origin = namedCard(title.slice(0, -suffix.length))
    const source = origin.name
    const raw = parts?.[2] || ''
    const refs = effectTargets(raw)
    const target = refs.find(ref => ref.zone === 'board')?.name
    const leader = refs.some(ref => ref.zone === 'leader')
    return { kind, source, target, leader, origin, refs, raw, detail, text: `${label} ${translate(source)}` }
  }
  return { kind: 'other', text: translate(title) || '场面更新', detail }
}

export function changeSummary(step, translate, showHand) {
  if (!step.prev) return []
  const summary = []
  const names = cards => {
    const counts = new Map()
    for (const c of cards) counts.set(c.name, (counts.get(c.name) || 0) + 1)
    return [...counts].map(([name, n]) => translate(name) + (n > 1 ? ' ×' + n : '')).join('、')
  }
  for (const [i, { board, hand }] of step.changes.entries()) {
    if (board.arrived.length) summary.push(`${SEATS[i]}入场 · ${names(board.arrived)}`)
    if (board.left.length) summary.push(`${SEATS[i]}离场 · ${names(board.left)}`)
    if (showHand && hand.arrived.length) summary.push(`${SEATS[i]}入手 · ${names(hand.arrived)}`)
  }
  return summary
}
