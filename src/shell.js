import { html, icon, tool } from './html.js'
import { changeSummary, list, SEATS, signed } from './replay.js'
import { describe } from './actions.js'

export const brand = html`<div class="brand">${icon('logo', 28)}<b>SV AiRENA</b></div>`

export function controls(replay) {
  const { turns, last, hasHistory, live } = replay
  return html`<header>
    ${brand}
    <h1>${live ? '实时观战' : '对局回放'}</h1>
    <button class="status" type="button" data-do="retry-cards" hidden></button>
    <nav aria-label="查看选项">
      ${live && tool('reload', 'refresh', '刷新当前场面', '刷新', 'important')}
      ${last ? tool('compare', 'compare', '对比操作前的场面 (B)', '操作前') : ''}
      ${tool('hands', 'eye', '切换手牌显示 (H)', '手牌')}
      ${tool('flip', 'flip', '翻转视角 (F)', '翻转')}
      ${tool('share', 'link', '复制当前步骤的回放链接', '复制链接')}
      ${tool('log', 'log', '显示或收起行动记录 (L)', '记录')}
      ${tool('original', 'text', '切回原版文字页面 (Esc)', '原版页面', 'original')}
    </nav>
  </header>
  <main>
    <section class="table" aria-label="对局场面"></section>
    <button class="scrim" type="button" data-do="log" aria-label="收起记录"></button>
    <aside>
      <div class="log-head"><h2>行动记录</h2><span>${hasHistory ? last : (replay.game.actionCount || 0)}</span>
        ${tool('log', 'close', '收起记录')}
      </div>
      <div class="log" aria-label="按操作跳转"></div>
    </aside>
  </main>
  <footer>
    <div class="track" ${!last ? 'hidden' : ''}>
      <div class="rail"><div class="progress"></div>
        ${turns.slice(1).map(t => html`<i style="left:${t.index * 100 / last}%"></i>`)}
      </div>
      <input type="range" min="0" max="${last}" value="0" step="1" aria-label="回放进度">
      <div class="seek-tip" hidden></div>
    </div>
    <div class="transport">
      <div class="position">
        <label class="jump">
          <select aria-label="选择回合" ${!last ? 'disabled' : ''}>${turns.map(t => html`<option value="${t.index}">${t.label}</option>`)}</select>
          ${last ? icon('down', 15) : ''}
        </label>
        <span class="step"></span>
      </div>
      ${last ? html`<div class="deck-controls">
        ${tool('start', 'first', '回到开局 (Home)')}
        ${tool('back', 'back', '回合起点 / 上一回合 (↑)')}
        ${tool('prev', 'prev', '上一步 (←)')}
        ${tool('play', 'play', '播放 (空格)', '', 'primary')}
        ${tool('next', 'next', '下一步 (→)')}
        ${tool('forward', 'forward', '下一回合 (↓)')}
        ${tool('end', 'last', '跳到最后 (End)')}
      </div>` : html`<div class="snapshot-label">${live ? '观战快照 · 刷新查看最新状态' : '仅有当前场面'}</div>`}
      <div class="preferences">
        ${last ? html`<label class="speed">
          <select aria-label="播放速度">${[0.5, 0.75, 1, 1.5, 2, 3, 4].map(v => html`<option value="${v}">${v}×</option>`)}</select>
          ${icon('down', 14)}
        </label>` : ''}
        ${tool('help', 'keyboard', '查看快捷键与说明 (?)')}
      </div>
    </div>
  </footer>
  <div class="peek" hidden></div>
  <dialog aria-labelledby="modal-heading">
    <div class="modal-head"><b id="modal-heading"></b>${tool('close', 'close', '关闭 (Esc)')}</div>
    <div class="modal-body"></div>
  </dialog>
  <div class="toast" role="status" hidden></div>`
}

function entry(step, action, detail, jump, hidden) {
  const { index, logSeq, seat, desc, changes } = step
  const meta = [action.detail, ...detail].filter(Boolean)
  return html`<button type="button" class="entry seat-${seat ?? 'none'}"
    ${jump ? html`data-step="${index}"` : html`disabled`} title="${hidden ? action.text : desc}">
    <span class="seq">${logSeq == null ? '起始' : '#' + logSeq}</span>
    <span class="event-mark">${icon(action.kind === 'play' ? 'card' : action.kind, 15)}</span>
    <span class="event-body">
      <span class="event-title">${seat != null && html`<b>${SEATS[seat]}</b>`}${action.text}</span>
      ${meta.length ? html`<span class="event-extra">${meta.map(s => html`<span>${s}</span>`)}</span>` : ''}
    </span>
    ${changes?.some(c => c.life) ? html`<span class="hp-delta">${changes.map((c, i) => c.life ?
      html`<span title="${SEATS[i]}生命变化" class="${c.life < 0 ? 'hit' : 'heal'}">${signed(c.life)}</span>` : '')}</span>` : ''}
  </button>`
}

export function history(view) {
  const { replay, translate, hidden } = view
  if (!replay.hasHistory) {
    return html`${list(replay.game.logs).map(l => {
      const s = { logSeq: l.seq, seat: l.seat, type: l.actionType, desc: l.description || '' }
      return entry(s, describe(s, translate, hidden), [], false, hidden)
    })}`
  }
  return html`${replay.steps.map(step => {
    // An end-turn snapshot already belongs to the next player, but the
    // action in the history belongs to the player who just ended the turn.
    const group = replay.turns[replay.steps[Math.max(0, step.index - 1)].turn]
    return html`${(step.index === 0 || (group.index > 0 && group.index + 1 === step.index)) && html`<div class="turn-group">${group.label}</div>`}
      ${entry(step, describe(step, translate, hidden), changeSummary(step, translate, !hidden), true, hidden)}`
  })}`
}

export const help = html`<article class="help">
  <ul>
    ${[['空格', '播放 / 暂停'], ['←  →', '上一步 / 下一步'], ['↑  ↓', '回合起点 / 下一回合'],
      ['Home  End', '开局 / 结局'], ['B', '对比操作前 / 返回结果'], ['F', '翻转上下视角'], ['H', '显示 / 隐藏手牌'],
      ['L', '展开 / 收起行动记录'], ['Esc', '关闭详情或切回原版']].map(([key, label]) =>
        html`<li><kbd>${key}</kbd>${label}</li>`)}
  </ul>
  <p>点击卡牌查看完整卡图和能力，点击玩家状态查看纹章和被破坏的卡牌。时间轴刻度表示回合起点，记录中的 # 编号对应原站操作序号。</p>
  <p>前进或按 B 返回结果时分段播放本步，复杂操作停留更久。按两次 B 可以重播。中间会显示能力与状态变化，位置从左数。生命飘字表示净变化，屏障消耗会亮蓝。点击中间的卡图查看本次激奏等能力。</p>
  <p>金色箭头表示攻击，青色表示指定目标，紫色表示随机目标。虚线表示推断。同名牌会结合同回合的后续记录核对，仍无法区分时取最靠左的可行位置。随机效果同时标出受影响的牌，不代表命中顺序或次数。来源不明时仅高亮目标。</p>
  <p>换牌数量已知、牌名不明的部分用牌背补足。手牌已满且牌组和墓场计数吻合时，用匿名牌背表示推断的爆牌。</p>
  <p>虚框标记已离场或离手的卡，不计入当前数量。同名虚框的“原 2”表示操作前从左数第 2 张，按 B 可核对原位置。使用系统的“减少动态效果”设置可关闭过渡。</p>
  <p>场面数值来自 SV AiRENA。简中卡图和能力来自
    <a href="https://shadowverse-wb.com/chs/cards/" target="_blank" rel="noopener noreferrer">官方卡牌库</a>，与旧版本回放可能存在差异。</p>
  <button type="button" class="refresh-cards" data-do="retry-cards">重新加载卡牌资料</button>
</article>`
