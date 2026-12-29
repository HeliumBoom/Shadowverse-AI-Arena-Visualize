// ==UserScript==
// @name         SV AiRENA · 可视化对局回放
// @namespace    https://sv-ai-arena.dev/userscripts/svwb-replay
// @version      1.3.0
// @description  用官方简中卡图呈现双方场面、手牌和行动记录，支持移牌过渡、攻击与效果箭头、逐步回放和切回原版。
// @match        https://sv-ai-arena.dev/*
// @run-at       document-end
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      shadowverse-wb.com
// ==/UserScript==
(() => {
  // src/style.css
  var style_default = `:host {
  all: initial;
  --ink: #ebf2f4;
  --dim: #9cabb8;
  --muted: #718292;
  --accent: #6de3cb;
  --gold: #f0c77b;
  --line: #ffffff16;
  --base: #0e141e;
  --panel: #111a26;
  --seat: var(--accent);
  --pad: clamp(12px, 1.55vw, 30px);
  --drawer: clamp(290px, 23vw, 398px);
  --panel-w: clamp(182px, 15.4vw, 266px);
  position: fixed;
  inset: 0;
  display: block;
  z-index: 2147483646;
  color-scheme: dark;
  pointer-events: none;
  font: 14px/1.5 "Segoe UI", "Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif;
  font-variant-numeric: tabular-nums;
  -webkit-text-size-adjust: 100%;
  color: var(--ink);
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
button, select, input {
  font: inherit;
  color: inherit;
  font-variant-numeric: inherit;
  border: 0;
  padding: 0;
  margin: 0;
  background: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
button { line-height: 1.4; }
button, select { touch-action: manipulation; }
button:disabled, select:disabled { cursor: default; }
button:disabled:not(.entry, .status) { opacity: .3; }
button:focus-visible, select:focus-visible, input:focus-visible, a:focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}
svg.icon { display: inline-block; vertical-align: middle; flex-shrink: 0; pointer-events: none; }
h1, h2, h3, p, ul, dl, dd { margin: 0; }
a { color: var(--accent); }
.viewer, .boot {
  pointer-events: auto;
  height: 100%;
  overflow: hidden;
  overscroll-behavior: none;
  background: var(--base);
  outline: none;
}
.launch, .tool, .brand, .status, .result, .life-change, .refresh-cards, .boot button {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
}
.launch {
  position: absolute;
  bottom: max(18px, env(safe-area-inset-bottom));
  right: 18px;
  padding: 11px 17px;
  background: #105b53;
  border: 1px solid #65dcc1;
  border-radius: 24px;
  box-shadow: 0 5px 18px #071e2b40;
  pointer-events: auto;
  color: white;
  font-weight: 600;
}
.boot { display: grid; place-items: center; background: radial-gradient(ellipse, #183033, var(--base) 68%); }
.boot-panel { text-align: center; padding: 25px; }
.boot-panel p { color: var(--dim); margin: 20px 0; }
.boot-panel button, .refresh-cards { border-radius: 7px; border: 1px solid var(--line); padding: 8px 12px; }
.boot-panel .retry { background: var(--accent); color: #09221c; margin-right: 8px; }
.spinner {
  display: inline-block; width: 13px; height: 13px; vertical-align: -2px;
  border: 2px solid #67e3c640; border-top-color: var(--accent);
  border-radius: 50%; animation: spin .95s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

.viewer {
  display: grid;
  grid-template-rows: auto minmax(0,1fr) auto;
  isolation: isolate;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
}
header, nav, .log-head, .modal-head, .preferences, .deck-controls, .position {
  display: flex; align-items: center;
}
header {
  background: #101822;
  border-bottom: 1px solid var(--line);
  gap: 16px;
  height: clamp(52px, 6.9vh, 72px);
  padding: 0 var(--pad);
}
.brand { letter-spacing: -.3px; font-size: 19px; white-space: nowrap; }
.brand .icon { color: var(--accent); }
h1 {
  font-size: 14px; font-weight: 500; color: #c5cfd8; padding-left: 16px; border-left: 1px solid #35414b;
}
nav { margin-left: auto; gap: 4px; }
.tool {
  height: 35px; min-width: 35px; border-radius: 7px; font-size: 13px;
  color: #c1ccd5; padding: 0 9px; white-space: nowrap;
}
.tool.original { padding: 0 13px; margin-left: 8px; border: 1px solid #344350; }
.tool.important, nav .tool[aria-pressed=true] .icon { color: var(--accent); }
.tool[aria-pressed=true][data-do=log] { background: #65e6c410; color: var(--accent); }
.tool:not(:disabled):hover, .refresh-cards:hover, .exit:hover { background: #ffffff10; color: white; }
.tool:not(:disabled):active { background: #ffffff19; }
.status { color: #ffcf86; font-size: 12px; }
.status:disabled { color: var(--dim); }
.status:enabled:hover { text-decoration: underline; }

main { display: flex; min-height: 0; position: relative; }
.table {
  --ribbon: clamp(44px, 5.8vh, 64px);
  position: relative;
  min-width: 0; min-height: 0;
  flex: 1;
  display: grid;
  grid-template-rows: minmax(0, 1fr) var(--ribbon) minmax(0, 1fr);
  isolation: isolate;
  overflow: hidden;
  background:
    radial-gradient(ellipse at 58% -6%, #59353247, transparent 62%),
    radial-gradient(ellipse at 58% 112%, #164d4f69, transparent 62%),
    linear-gradient(120deg, #0e1621 10%, #18212b 52%, #0d141f);
}
.table::before, .table::after {
  content: ''; pointer-events: none; z-index: -1;
  position: absolute; top: 50%; left: calc(50% + var(--panel-w) / 2);
  transform: translate(-50%,-50%) rotate(45deg);
  border: 1px solid #afcfda0a;
}
.table::before {
  width: min(78%, 81vh); aspect-ratio: 1; border-radius: 50%;
  box-shadow: 0 0 0 6px #121d2408, 0 0 0 7px #afcfda09, 0 0 0 54px #0e1a221c, 0 0 0 55px #afcfda08;
}
.table::after { width: min(53%, 55vh); aspect-ratio: 1; }
.seat-0 { --seat: #6ce0c9; --tint: 98,220,195; }
.seat-1 { --seat: #f7af81; --tint: 245,159,106; }
.seat-none { --seat: #ecd29e; --tint: 238,204,138; }
.side {
  min-height: 0; min-width: 0;
  display: grid;
  grid-template-columns: var(--panel-w) minmax(0,1fr);
  gap: var(--pad);
  align-items: center;
  padding: 0 var(--pad);
}
.player {
  color: var(--ink);
  width: 100%;
  max-height: calc(100% - 12px);
  display: flex; flex-direction: column; text-align: left;
  padding: clamp(12px, 1.1vw, 19px);
  gap: clamp(8px, 1.3vh, 19px);
  border: 1px solid #e2f6ff16;
  background: linear-gradient(135deg, rgba(var(--tint), .05), transparent 60%), #0e1621b3;
  border-radius: 14px;
}
.player:hover { border-color: rgba(var(--tint),.45); }
.turn .player { border-color: rgba(var(--tint),.45); box-shadow: inset 3px 0 var(--seat), 0 6px 25px #0a111924; }
.identity, .vitals, .pp, .evolution, .counts, .effects { width: 100%; }
.identity { display: flex; align-items: center; gap: 6px 9px; flex-wrap: wrap; }
.seat-mark { color: var(--seat); font-weight: 700; font-size: 12px; line-height: 20px; }
.active { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--dim); }
.active i { width: 5px; height: 5px; border-radius: 50%; background: var(--seat); box-shadow: 0 0 7px rgba(var(--tint),.5); }
.agent {
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  font-size: clamp(14px, 1.14vw, 19px); line-height: 1.35; font-weight: 600;
  width: 100%; overflow: hidden; overflow-wrap: anywhere;
}
.life, .pp, .evolution, .evolution > span, .counts, .counts > span, .effects {
  display: flex; align-items: center; gap: 6px;
}
.life { color: #ff7d88; line-height: 1; }
.life b { font-size: clamp(24px, 3.5vh, 40px); color: white; letter-spacing: -.6px; }
.life > span, .pp > span:not(.pips) { font-size: 13px; color: var(--dim); }
.life strong { margin-left: auto; font-size: 16px; }
.bar, .bar i { height: 4px; display: block; border-radius: 4px; }
.bar { background: #ff89901c; margin-top: 7px; }
.bar i { background: linear-gradient(90deg,#e05e70,#ff9696); }
.pp { flex-wrap: wrap; line-height: 18px; }
.pp b { font-size: 19px; font-weight: 600; color: #8ce6ae; }
.pp .stat-label, .stat-label { font-weight: 600; font-size: 12px; color: #b2c1ce; }
.extra { border-radius: 4px; color: #98f9b3; background: #84ee9e14; font-size: 11px; padding: 0 4px; }
.pips { width: 100%; display: flex; gap: 3px; height: 7px; }
.pips i { flex: 1; border: 1px solid #31404a; border-radius: 2px; background: #1b2733; }
.pips i.spent { background: #28453b; border-color: #3a6550; }
.pips i.filled { background: #7adea0; border-color: #7adea0; box-shadow: 0 0 6px #60e08f29; }
.evolution { gap: 15px; }
.evolution > span { font-weight: 600; gap: 5px; }
.ep { color: #ffd077; }
.sep { color: #c5a5ff; }
.evolution i { width: 8px; height: 8px; border: 1px solid currentColor; border-radius: 50%; opacity: .35; }
.sep i { transform: rotate(45deg); border-radius: 1px; }
.evolution i.filled { opacity: 1; background: currentColor; }
.counts {
  justify-content: space-between; border-top: 1px solid var(--line);
  padding-top: clamp(7px, 1.1vh, 12px); color: #dbe4ec;
}
.counts > span { gap: 4px; font-size: 14px; font-weight: 600; }
.counts small { display: none; font-weight: 400; font-size: 11px; }
.counts .icon, .counts small { color: var(--dim); }
.effects { gap: 5px; font-size: 11px; color: #bcc9d4; white-space: nowrap; }
.effects span { background: #adbacc10; border-radius: 4px; padding: 2px 5px; }
.effects .icon { color: var(--muted); margin-left: auto; }

/* Slot sizes follow the available area, including when the log is closed. */
.zones { align-self: stretch; display: grid; grid-template-rows: 36fr 64fr; min-height: 0; min-width: 0; }
.bottom .zones { grid-template-rows: 64fr 36fr; }
.bottom .field { grid-row: 1; }
.opening .zones { grid-template-rows: minmax(0, 1fr); }
.zone {
  container-type: size;
  display: flex; align-items: center; justify-content: center;
  gap: clamp(5px, .72vw, 17px);
  min-height: 0; min-width: 0;
}
.hand { gap: clamp(4px, .55vw, 12px); }
.piece, .slot, .back {
  position: relative; flex-shrink: 0;
  width: min(18cqw, 70cqh, 205px);
  aspect-ratio: .79;
  border-radius: clamp(6px, .85vw, 14px);
}
.slot {
  display: grid; place-items: center;
  background: linear-gradient(135deg, #ffffff02, #ffffff04);
  border: 1px solid #bfdde51c; color: #bbcad526;
}
.slot::before {
  content: ''; width: 18%; aspect-ratio: 1; position: absolute; transform: rotate(45deg);
  border: 1px solid #c8e0e514;
}
.piece {
  display: block; isolation: isolate;
  border: 1.5px solid #9eb1bc8c;
  background: #172634;
  color: white;
  box-shadow: 0 6px 13px #05090f55, 0 1px 3px #080b11a6;
}
.art, .placeholder, .art::after {
  position: absolute; inset: 0; display: block; border-radius: inherit; overflow: hidden;
}
.art { pointer-events: none; }
.placeholder {
  display: grid; place-items: center; color: #70869880;
  background: radial-gradient(ellipse at 50% 30%, #2a3a49, #111824);
}
.art img {
  position: absolute;
  height: 163%; width: auto; max-width: none;
  top: 50%; left: 46%;
  transform: translate(-50%, -50%);
}
.art::after {
  content: ''; background: linear-gradient(0deg,#060d16 1%,#08101acd 19%,#0b142200 53%);
  box-shadow: inset 0 0 14px #040d1233;
}
.piece.fresh, .piece.source { border-color: var(--seat); box-shadow: 0 0 0 2px rgba(var(--tint),.35), 0 0 22px rgba(var(--tint),.16); }
.piece.evolved { border-color: var(--gold); }
.piece.super { border-color: #d6b3ff; box-shadow: 0 0 0 2px #bd8bef70, 0 0 22px #c08ffc35; }
.piece.hurt { border-color: #f57478; }
.piece.amulet { border-color: #8bd2f7; }
.piece:hover, .piece:focus-visible { z-index: 2; border-color: #fff2c7; box-shadow: 0 0 0 2px #ffe4a66e, 0 4px 20px #04091390; }
.piece-info {
  position: absolute; left: 4%; right: 4%; bottom: 13%;
  color: white; display: flex; flex-direction: column; gap: 2px;
  pointer-events: none; text-shadow: 0 1px 3px #02070c, 0 0 5px #02070c;
}
.card-name, .keywords, .agent, .ribbon-text { text-overflow: ellipsis; }
.card-name {
  font-weight: 600; font-size: clamp(11px, min(1.72cqw, 7.7cqh), 16px); line-height: 1.25;
  overflow: hidden; white-space: nowrap;
}
.keywords {
  font-size: clamp(10px, min(1.42cqw, 6.7cqh), 14px);
  color: #fae1a1; line-height: 1.3; white-space: nowrap; overflow: hidden;
}
.atk, .def, .cost, .loss {
  position: absolute; display: flex; align-items: center; justify-content: center; z-index: 1;
  height: auto; aspect-ratio: 1; font-weight: 700; line-height: 1; border: 1.5px solid;
  box-shadow: 0 2px 5px #02061188;
  text-shadow: 0 1px 2px #020a14aa;
}
.atk, .def {
  bottom: -5%; width: 25%; border-radius: 50%;
  font-size: clamp(13px, min(2.7cqw,10.7cqh),26px);
}
.atk { left: -3%; background: #1f5b9a; border-color: #a6c9f1; }
.def { right: -3%; background: #a9374b; border-color: #ffb8b9; border-radius: 34% 34% 55% 55%; }
.wounded { background: #9b2435; color: #ffded6; }
.rise { color: #acffc5; }
.loss { background: #a13148; border-color: #ffaaaa; border-radius: 50%; left: 50%; top: 37%; width: 28%; transform: translate(-50%, -50%); font-size: clamp(12px,2.5cqw,22px); }
.limit-loss {
  position: absolute; top: 36%; left: 50%; transform: translate(-50%, -50%);
  background: #392458ed; color: #f6e5ff; font-size: clamp(9px, 1.6cqw, 15px); font-weight: 700;
  white-space: nowrap; padding: 2px 4px; border: 1px solid #c599eb; border-radius: 6px;
}
.evo-tag, .amulet-tag, .used, .new-tag, .boost {
  display: flex; align-items: center; position: absolute;
  top: 4%; padding: 2px 5px; border-radius: 5px;
  font-size: clamp(10px, min(1.4cqw, 6cqh), 13px);
  font-weight: 700;
}
.evo-tag, .amulet-tag { left: 4%; background: #f2ce80; color: #34230f; }
.super .evo-tag { color: #32154a; background: #dbbaff; }
.amulet-tag { color: #103646; background: #a0e0ff; }
.used { right: 4%; background: #101923cf; color: #d8e5ee; }
.new-tag { right: 4%; color: #0b1b22; background: var(--seat); }
.in-hand { container-type: inline-size; }
.boost {
  position: static; align-self: flex-end; white-space: nowrap; line-height: 1.1;
  color: #e0d7ff; background: #271e53e8; font-size: clamp(9px, 14cqw, 13px);
}
.leaving .used { top: calc(4% + 25px); }
.in-hand, .back {
  width: min(calc((100cqw - 4px) / var(--count) - clamp(4px,.55vw,12px)), 66cqh, 121px);
  border-radius: clamp(5px, .5vw, 9px);
  aspect-ratio: .79;
}
.in-hand .piece-info { bottom: 5%; }
.in-hand .card-name {
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  white-space: normal; font-size: clamp(10px, 16cqw, 14px); text-wrap: balance;
}
.cost {
  top: -3%; left: -4%; border-radius: 50%; width: 32%; min-width: 17px;
  background: #17583c; border-color: #87d69e;
  font-size: clamp(11px, 21cqw, 20px);
}
.reduced { background: #0a6e59; color: #96ffcc; }
.in-hand .new-tag { font-size: 10px; padding: 1px 4px; }
.back {
  display: grid; place-items: center;
  background: repeating-linear-gradient(45deg,#688ba508 0 1px,transparent 1px 6px), radial-gradient(#223747,#182536);
  border: 1px solid #62778a; box-shadow: inset 0 0 0 3px #1b2a3b, inset 0 0 0 4px #849aa039;
  color: #a1bac9aa;
}
.empty-hand { font-size: 12px; color: var(--muted); }
.opening .in-hand, .opening .back {
  width: min(22cqw, 58cqh, 205px);
  aspect-ratio: .7;
}
.opening .in-hand { background: transparent; border-color: transparent; box-shadow: none; }
.opening .in-hand .art { bottom: 12%; }
.opening .in-hand .art img, .full-art img {
  height: 100%; width: 100%; object-fit: contain; inset: 0; transform: none;
}
.opening .in-hand .art::after, .full-art .art::after { display: none; }
.opening .in-hand .placeholder, .full-art .placeholder {
  inset: 13% 13% 15% 15%; background: none;
}
.opening .in-hand .cost { top: 6%; left: 1%; width: 24%; font-size: clamp(14px, 14cqw, 28px); }

.opening .in-hand .piece-info { left: 0; right: 0; bottom: 0; }
.opening .card-name {
  display: block; white-space: nowrap; font-size: clamp(11px, 11cqw, 16px);
}
.opening .in-hand:hover .card-name { color: var(--gold); }
.opening .in-hand.fresh .new-tag { right: 0; top: 0; font-size: 12px; }
.ribbon {
  min-width: 0; display: flex; justify-content: center; align-items: center;
  gap: clamp(6px, .8vw, 15px); padding: 0 var(--pad); font-weight: 600; font-size: clamp(14px, 1.1vw, 19px);
  background: linear-gradient(90deg, #101a2400, #0b131d97 30% 70%, #101a2400);
}
.line { height: 1px; background: linear-gradient(90deg, transparent, #ffffff35); flex: 1; min-width: 4px; position: relative; }
.line::before { content: ''; position: absolute; right: 1px; top: -2px; background: #c6d5dd7a; width: 5px; height: 5px; transform: rotate(45deg); }
.line:last-child { transform: scaleX(-1); }
.ribbon-text { white-space: nowrap; overflow: hidden; max-width: 65%; }
.inference-note { color: #f6d396; font-size: .85em; white-space: nowrap; }
.ribbon .actor, .result, .life-change { white-space: nowrap; }
.ribbon .actor { color: var(--seat); font-size: .86em; }
.ribbon > .icon { color: var(--seat); }
.source-art { width: calc(var(--ribbon) - 13px); aspect-ratio: 1; position: relative; border-radius: 50%; border: 1px solid var(--seat); flex-shrink: 0; }
.source-art .art::after { display: none; }
.life-change { font-size: .86em; gap: 4px; }
.heal { color: #75e0a3; }
.hit { color: #ff888f; }
.result { color: var(--gold); }

aside {
  display: none; flex: 0 0 var(--drawer); min-height: 0;
  grid-template-rows: auto minmax(0, 1fr); background: var(--panel);
  border-left: 1px solid var(--line);
}
.with-log aside { display: grid; }
.scrim { display: none; }
.log-head, .modal-head { gap: 10px; height: 52px; padding: 0 12px 0 19px; border-bottom: 1px solid var(--line); }
.log-head h2, .modal-head b { font-size: 15px; font-weight: 600; }
.log-head > span { font-size: 12px; color: var(--dim); }
.log-head .tool, .modal-head .tool { margin-left: auto; padding: 0; color: var(--dim); }
.log, .modal-body { overflow: auto; scrollbar-color: #354352 transparent; scrollbar-width: thin; overscroll-behavior: contain; }
.log { padding: 0 9px 19px; overflow-x: hidden; }
.log::-webkit-scrollbar, .modal-body::-webkit-scrollbar { width: 5px; }
.log::-webkit-scrollbar-thumb, .modal-body::-webkit-scrollbar-thumb { background: #354352; border-radius: 4px; }
.turn-group {
  display: flex; align-items: center; gap: 10px;
  font-size: 12px; font-weight: 600; color: var(--dim);
  margin: 15px 8px 8px;
}
.turn-group::after { content: ''; flex: 1; height: 1px; background: var(--line); }
.entry {
  display: flex; width: 100%; align-items: flex-start; gap: 9px;
  padding: 10px 8px; text-align: left; border-radius: 7px;
  color: #b6c2ce; font-size: 13px; line-height: 1.58;
  position: relative; overflow-wrap: anywhere;
}
.seq {
  flex: 0 0 30px; line-height: 22px; color: var(--muted);
  font-size: 11px; text-align: center;
}
.event-mark {
  width: 22px; height: 22px; flex: 0 0 auto; display: grid; place-items: center;
  color: var(--seat); background: rgba(var(--tint), .08); border-radius: 50%;
}
.event-body { flex: 1; min-width: 0; }
.event-title { font-weight: 500; }
.event-title > b { font-size: 12px; font-weight: 500; color: var(--seat); margin-right: 6px; white-space: nowrap; }
.event-extra { margin-top: 6px; font-size: 12px; color: #aab8c5; display: none; }
.event-extra > span { display: block; }
.event-extra > span + span { margin-top: 3px; }
.entry:not(:disabled):hover { background: #d4e5fc0a; color: var(--ink); }
.entry[aria-current=step] {
  background: rgba(var(--tint), .11); box-shadow: inset 2px 0 var(--seat); color: var(--ink);
}
.entry[aria-current=step] .event-extra { display: block; }
.entry[aria-current=step] .seq { color: var(--seat); }
.entry[aria-current=step] .event-mark { background: var(--seat); color: #15232e; }
.hp-delta { display: grid; font-weight: 600; font-size: 12px; padding-top: 1px; }

footer { position: relative; padding: 0 var(--pad) 6px; background: #101822; border-top: 1px solid var(--line); }
.track { position: relative; margin-top: 5px; height: 23px; display: flex; align-items: center; }
.rail { pointer-events: none; background: #303e4c; border-radius: 4px; height: 5px; position: relative; flex: 1; margin: 0 7px; }
.progress { height: 100%; background: var(--accent); border-radius: inherit; }
.rail i { position: absolute; top: 0; height: 5px; width: 2px; background: var(--base); opacity: .86; }
.track input {
  appearance: none; position: absolute; inset: 0; height: 100%; width: 100%;
  touch-action: none; background: transparent;
}
.track input::-webkit-slider-runnable-track { background: none; }
.track input::-moz-range-track { background: none; }
.track input::-webkit-slider-thumb {
  appearance: none; width: 14px; height: 14px; background: var(--accent);
  box-shadow: 0 0 0 2px #122329; border: 2px solid #cbfff5; border-radius: 50%;
}
.track input::-moz-range-thumb {
  width: 12px; height: 12px; background: var(--accent);
  border: 2px solid #cbfff5; border-radius: 50%;
}
.seek-tip, .toast {
  position: absolute; bottom: 100%; z-index: 3; transform: translateX(-50%); pointer-events: none;
  padding: 6px 10px; border-radius: 7px; white-space: nowrap;
  font-size: 12px; font-weight: 500; color: white; background: #263645;
  box-shadow: 0 3px 15px #0004;
}
.toast { bottom: 115px; left: 50%; background: #25483f; padding: 9px 16px; font-size: 14px; }
.transport {
  display: grid; align-items: center; grid-template-columns: 1fr auto 1fr;
  min-height: clamp(50px, 6.4vh, 68px); gap: 14px;
}
.position { gap: 14px; color: var(--dim); font-size: 13px; }
.jump, .speed { position: relative; display: inline-flex; align-items: center; }
.jump .icon, .speed .icon { position: absolute; right: 9px; }
select {
  appearance: none; color: var(--ink); border: 1px solid #ffffff21;
  height: 33px; padding: 0 28px 0 10px; border-radius: 7px; font-size: 13px; font-weight: 500;
}
select:hover { background: #ffffff0b; }
option { background: #172230; color: #ecf4f7; }
.step b { color: var(--ink); font-weight: 600; }
.step { white-space: nowrap; }
.deck-controls { justify-content: center; gap: 7px; }
.deck-controls .tool { height: 38px; width: 38px; color: #dfe9ef; }
.deck-controls .tool:first-child, .deck-controls .tool:last-child { color: var(--dim); }
.deck-controls .primary {
  margin: 0 6px;
  height: 44px; width: 44px; border-radius: 50%;
  background: var(--accent); color: #09241e;
}
.deck-controls .primary:hover:not(:disabled) { color: #09241e; background: #acffed; }
.preferences { justify-content: flex-end; gap: 9px; }
.snapshot-label { font-size: 12px; color: var(--dim); }
.peek, dialog {
  background: #131e2a; color: var(--ink); padding: 0; border: 1px solid #ffffff21; border-radius: 14px;
  box-shadow: 0 15px 56px #02070dad;
}
.peek {
  pointer-events: none; z-index: 5; position: absolute;
  right: 14px; top: 50%; transform: translateY(-50%); width: min(335px, 32vw);
  overflow: hidden;
}
.peek.left { right: auto; left: 14px; }
dialog { width: min(700px, 94vw); max-width: none; max-height: 92vh; overflow: hidden; }
dialog::backdrop { background: #020710aa; backdrop-filter: blur(3px); }
.modal-body { max-height: calc(92vh - 56px); }
.card-detail {
  padding: 22px; display: grid; align-items: center; gap: 22px;
  grid-template-columns: minmax(0, 43%) minmax(0, 1fr);
}
.full-art { width: 100%; position: relative; aspect-ratio: 530/687; }
.full-art .placeholder { background: radial-gradient(ellipse,#26394c,#182635); }
.peek .card-detail { display: flex; flex-direction: column; gap: 10px; padding: 17px; }
.peek .full-art { width: min(90%, 38vh); }
.peek .detail-text { width: 100%; }
.peek .ability { max-height: 19vh; overflow: hidden; font-size: 13px; }
.peek .jp, .peek .base { font-size: 11px; }
.eyebrow { color: var(--dim); font-size: 12px; letter-spacing: .15px; }
.profile .eyebrow { color: var(--seat); }
.detail-text h2, .profile h2 { font-size: 20px; line-height: 1.4; margin: 5px 0; overflow-wrap: anywhere; }
.jp, .base { color: var(--dim); font-size: 13px; }
.base { margin-top: 10px; }
.ability { line-height: 1.8; color: #d8e1e9; white-space: pre-line; margin-top: 10px; }
.traits { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; font-size: 12px; color: var(--dim); }
.traits span, .traits b { background: #ffffff0d; border-radius: 4px; padding: 3px 7px; color: #d3e1ec; }
.traits b { color: var(--gold); }
.profile, .help { padding: 24px; }
.profile dl { display: grid; gap: 1px; grid-template-columns: repeat(4,1fr); margin-top: 18px; }
.profile dl div { padding: 10px; border-radius: 4px; background: #0e1823; }
.profile dt { font-size: 12px; color: var(--dim); }
.profile dd { font-weight: 600; font-size: 18px; }
.profile h3 { margin-top: 18px; font-size: 14px; }
.help ul { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 0 0 12px; list-style: none; }
.help li { display: flex; gap: 12px; align-items: center; }
.help kbd { min-width: 80px; background: #ffffff0d; border: 1px solid var(--line); border-radius: 5px; padding: 3px 7px; text-align: center; }
.help p { line-height: 1.8; margin: 12px 0; color: #b4c2cf; }
.link-box { width: 95%; padding: 10px; background: #0e1520; margin: 15px; cursor: text; }

@media (min-width: 1610px) {
  .entry { font-size: 14px; }
  .counts small { display: inline; }
  .player { padding: 15px; }
}
@media (max-width: 1230px), (max-height: 820px) {
  :host { --panel-w: clamp(162px, 15.3vw, 213px); --pad: 12px; }
  .side { gap: 12px; }
  .player { padding: 11px 12px; gap: 8px; }
  .agent { font-size: 14px; }
  .identity { row-gap: 3px; }
  .counts { padding-top: 7px; }
  .effects { gap: 3px; font-size: 10px; }
  .evolution { gap: 10px; }
  .evolution > span { gap: 4px; }
  .effects span { padding: 2px 4px; }
  .in-hand .new-tag { font-size: 9px; }
  .deck-controls { gap: 3px; }
}
@media (max-width: 1050px), (max-height: 575px) {
  .with-log aside {
    position: absolute; top: 0; right: 0; height: 100%;
    width: min(90%, 356px); z-index: 2; box-shadow: -14px 0 45px #02081157;
  }
  .with-log .scrim { display: block; position: absolute; inset: 0; background: #040b145c; z-index: 1; }
  .tool span { display: none; }
  .original span { display: inline; }
  .deck-controls { gap: 1px; }
  .position { gap: 9px; }
  .preferences { gap: 3px; }
  .status { font-size: 11px; }
}
@media (max-height: 706px) {
  header { height: 46px; }
  .table { --ribbon: 38px; }
  footer { padding-bottom: 4px; }
  .track { margin-top: 0; height: 19px; }
  .transport { min-height: 42px; }
  .deck-controls .primary { width: 37px; height: 37px; }
  .player { gap: 5px; padding: 8px 10px; }
  .agent { font-size: 13px; }
  .life b { font-size: 22px; }
  .bar { margin-top: 4px; }
  .pp { row-gap: 4px; }
  .pips { height: 5px; }
  .counts { padding-top: 5px; }
  .entry { padding: 7px; }
  .log-head { height: 43px; }
}
@media (max-width: 865px) {
  .deck-controls .tool:first-child, .deck-controls .tool:last-child { display: none; }
  .deck-controls .tool:not(.primary) { width: 33px; padding: 0; min-width: 30px; }
  .position { font-size: 12px; }
  .jump select { font-size: 12px; }
  .agent { font-size: 13px; }
  nav { gap: 0; }
}
@media (max-width: 760px) and (min-height: 510px) {
  :host { --pad: 9px; --panel-w: 0px; }
  header { height: 47px; gap: 8px; }
  .brand { font-size: 15px; gap: 4px; }
  .brand svg { width: 21px; }
  .table { --ribbon: 34px; }
  .side { grid-template-columns: minmax(0,1fr); grid-template-rows: auto minmax(0,1fr); gap: 0; }
  .side.bottom { grid-template-rows: minmax(0,1fr) auto; }
  .side.bottom .zones { grid-row: 1; }
  .player {
    max-height: none; display: grid;
    grid-template-columns: minmax(0,1fr) auto auto;
    grid-template-areas: 'id id hp' 'pp evo numbers';
    align-items: center; gap: 3px 10px;
    padding: 6px 9px; border-radius: 8px;
  }
  .top .player { margin-top: 6px; }
  .bottom .player { margin-bottom: 6px; }
  .identity { grid-area: id; flex-wrap: nowrap; gap: 7px; min-width: 0; }
  .agent { white-space: nowrap; display: block; min-width: 0; width: auto; font-size: 12px; }
  .active { font-size: 0; gap: 0; }
  .seat-mark { flex-shrink: 0; font-size: 11px; }
  .vitals { grid-area: hp; }
  .life { justify-content: flex-end; gap: 4px; }
  .life b { font-size: 19px; }
  .life strong { margin-left: 0; font-size: 12px; }
  .life .icon { width: 15px; }
  .bar, .effects, .evolution i { display: none; }
  .pp { grid-area: pp; flex-wrap: nowrap; gap: 4px; }
  .pp b { font-size: 14px; }
  .pp .pips { flex: 1; gap: 1px; height: 5px; }
  .pp .stat-label, .pp > span:not(.pips), .life > span, .stat-label { font-size: 11px; }
  .counts { grid-area: numbers; border: 0; gap: 9px; padding: 0; }
  .counts > span { font-size: 12px; gap: 2px; }
  .counts .icon { width: 13px; }
  .evolution { grid-area: evo; font-size: 12px; gap: 7px; }
  .zones { grid-template-rows: 40fr 60fr; }
  .bottom .zones { grid-template-rows: 60fr 40fr; }
  .card-name { font-size: 10px; }
  .keywords { font-size: 9px; }
  .piece-info { gap: 1px; }
  .source-art { width: 25px; }
  .ribbon { gap: 6px; font-size: 12px; }
  .ribbon-text { max-width: none; }
  .ribbon .life-change { font-size: 11px; }
  .line { min-width: 1px; }
  .position { flex-wrap: wrap; row-gap: 0; }
  .jump select { padding: 0 17px 0 3px; height: 25px; border: 0; }
  .jump .icon { right: 0; }
  .preferences .tool { padding: 0; }
  .step { font-size: 11px; padding-left: 4px; }
  .peek { display: none; }
  .help ul { grid-template-columns: 1fr; gap: 10px; }
  .profile dl { grid-template-columns: repeat(3,1fr); }
  .card-detail { grid-template-columns: minmax(0,1fr); padding: 18px; gap: 12px; }
  .full-art { width: min(230px, 35vh); margin: auto; }
}
@media (max-width: 610px) {
  header { gap: 6px; }
  header h1, .original span { display: none; }
  .tool.original { border: none; padding: 0; margin-left: 1px; }
  nav { gap: 0; }
  nav .tool { min-width: 34px; padding: 0 7px; }
  .status { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; max-width: 60px; display: block; }
  .deck-controls .primary { width: 39px; height: 39px; margin: 0 2px; }
  .deck-controls .tool:not(.primary) { min-width: 27px; width: 29px; }
  .transport { gap: 3px; grid-template-columns: minmax(0,1fr) auto auto; min-height: 48px; }
  .jump select { padding-left: 0; font-size: 11px; max-width: calc(100vw - 260px); }
  .speed select { padding: 0 13px 0 5px; font-size: 11px; }
  .speed .icon { right: 2px; width: 11px; }
  .preferences { gap: 0; }
  .preferences .tool { width: 27px; min-width: 25px; }
  .preferences .tool svg { width: 16px; }
  .snapshot-label { font-size: 11px; }
  .evo-tag, .amulet-tag, .new-tag, .in-hand .new-tag, .used, .boost { padding: 1px 3px; font-size: 9px; border-radius: 3px; }
  .evo-tag .icon { display: none; }
  .in-hand .new-tag { font-size: 0; padding: 0; width: 6px; height: 6px; border-radius: 50%; }
  .in-hand .card-name { -webkit-line-clamp: 1; font-size: 9px; }
  .opening .in-hand .card-name { font-size: 10px; }
  .on-field { border-width: 1px; }
  .on-field:not(.amulet) .piece-info { bottom: max(16%, 16px); }
  .atk, .def { min-width: 18px; border-width: 1px; }
  .cost { border-width: 1px; min-width: 15px; }
  .result { gap: 3px; font-size: 11px; }
  .ribbon .line { display: none; }
}
@media (max-width: 379px) {
  .brand b { font-size: 13px; }
  .status:not(:disabled) { width: 22px; }
  .status:disabled { display: none; }
  nav .tool { min-width: 29px; padding: 0 5px; }
  .preferences .tool { display: none; }
  .jump select { max-width: 99px; }
  .player { column-gap: 6px; }
  .pp .pips { display: none; }
}
@media (max-height: 575px) and (min-width: 761px), (max-height: 509px) {
  :host { --panel-w: clamp(119px, 18vw, 164px); --pad: 8px; }
  header { height: 35px; gap: 8px; }
  .brand { font-size: 15px; }
  .brand svg { width: 22px; }
  h1 { font-size: 12px; }
  .tool { min-width: 30px; height: 29px; padding: 0 6px; }
  .table { --ribbon: 26px; }
  .ribbon, .ribbon .actor { font-size: 11px; }
  .source-art { width: 21px; }
  .side { gap: 6px; }
  .player { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 6px 8px; max-height: none; border-radius: 7px; }
  .identity, .evolution, .counts { grid-column: span 2; }
  .player .pp { grid-area: 2 / 1; }
  .player .vitals { grid-area: 2 / 2; }
  .player .life { justify-content: flex-end; }
  .identity { gap: 4px; flex-wrap: nowrap; overflow: hidden; }
  .agent { font-size: 11px; display: block; white-space: nowrap; width: auto; }
  .seat-mark { flex-shrink: 0; font-size: 11px; line-height: 14px; }
  .evolution { font-size: 12px; justify-content: space-between; }
  .active, .effects, .bar, .pips, .life > span, .life strong, .evolution i, .evo-tag svg, .used, .in-hand .new-tag { display: none; }
  .life b, .pp b { font-size: 15px; }
  .life svg, .counts svg { width: 13px; height: 13px; }
  .pp, .counts > span { gap: 3px; font-size: 11px; flex-wrap: nowrap; }
  .pp > span:not(.pips), .stat-label, .extra { font-size: 10px; padding: 0; }
  .counts { padding-top: 3px; }
  .track { height: 15px; }
  .transport { min-height: 34px; grid-template-columns: 1fr auto 1fr; gap: 4px; }
  .deck-controls .tool:not(.primary) { height: 30px; }
  .deck-controls .primary { min-width: 32px; width: 32px; height: 32px; }
  .speed select, .jump select { height: 26px; font-size: 11px; }
  .position { font-size: 11px; }
  .track input::-webkit-slider-thumb { width: 12px; height: 12px; }
  .peek { display: none; }
  .piece, .back, .slot { border-radius: 5px; border-width: 1px; }
  .card-name, .in-hand .card-name, .keywords { font-size: 9px; -webkit-line-clamp: 1; }
  .evo-tag, .new-tag, .amulet-tag { font-size: 8px; padding: 1px 2px; }
  .atk, .def, .cost { border-width: 1px; min-width: 14px; font-size: 10px; }
  .piece-info { gap: 0; }
}
@media (max-height: 430px) {
  .in-hand .card-name, .keywords { display: none; }
  .opening .in-hand .card-name { display: block; }
  .piece-info { bottom: 17%; }
  .pp .stat-label { display: none; }
  .log-head { height: 36px; }
}
@media (prefers-reduced-motion: reduce) {
  .spinner { animation: none; }
}

/* Reveal a complete card only once its image has finished loading. */
.art:not(.loaded) img { opacity: 0; }
.opening .in-hand .art:not(.loaded) ~ .cost { display: flex; }
.opening .in-hand .art:not(.loaded) .placeholder {
  inset: 5% 7%; border-radius: 9px; border: 1px solid #526173;
  background: radial-gradient(ellipse,#26394c,#182635);
}
.art.loaded .placeholder, .opening .in-hand .art.loaded ~ .cost { display: none; }
.deck-controls .primary { flex-shrink: 0; }
.tool[data-do=compare][aria-pressed=true], .before-tag { color: var(--gold); background: #67482450; }
.tool[data-do=compare][aria-pressed=true] .icon { color: var(--gold); }
.before-tag { padding: 2px 6px; border-radius: 5px; font-size: .85em; white-space: nowrap; }
.before .ribbon { position: relative; z-index: 1; background: linear-gradient(90deg, #11182277,#171c26 29% 71%,#11182277); }
.before .piece.leaving, .before .focus-target {
  border-color: #ff7e84; box-shadow: 0 0 0 2px #ff708558,0 0 15px #ff657f2e;
}
.before .piece.focus-source { border-color: var(--gold); box-shadow: 0 0 0 2px #ffd9856b,0 0 15px #ffd98542; }
.gone {
  position: absolute; display: block; top: 4%; right: 4%; padding: 2px 5px;
  border-radius: 4px; color: #fff; background: #9c2b43;
  font-size: clamp(10px,1.3cqw,13px); font-weight: 600;
}
@media (min-width: 900px) and (min-height: 650px) {
  .on-field .card-name { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; text-wrap: balance; }
  .piece-info { bottom: 15%; }
  .in-hand .piece-info { bottom: 5%; }
  .amulet .piece-info { bottom: 7%; }
}
@media (max-width: 640px) {
  header .brand b { display: none; }
  .status { max-width: 68px; }
  .gone { padding: 1px 2px; font-size: 9px; line-height: 1.3; }
  .leaving .used { top: calc(4% + 16px); }
  .leaving .used svg { width: 12px; height: 12px; }
  .in-hand .gone { font-size: 0; padding: 0; width: 6px; height: 6px; border-radius: 50%; }
}
@media (max-width: 380px) {
  .preferences .tool { display: none; }
}
/* Links stay on the selected step, even after the movement has finished. */
.cast-icon { display: inline-grid; place-items: center; color: var(--seat); flex: none; }
.aim .ribbon {
  justify-self: start; justify-content: flex-start; gap: 8px;
  background: none; padding: 0 min(var(--pad), 12px); z-index: auto;
}
.aim .ribbon.on-right { justify-self: end; }
.aim .ribbon:is(.cast-left,.cast-right,.stacked) { width: 100%; }
.aim .ribbon.cast-left { justify-content: flex-end; }
.aim .ribbon.stacked { justify-content: center; transform: translateY(-10px); }
.aim .ribbon.stacked .source-art { display: none; }
.aim .ribbon .line, .aim .brief .life-change, .aim .brief .actor,
.aim .tiny:not(.stacked) .ribbon-text, .aim .tiny:not(.cast-left,.cast-right) :is(.source-art,.cast-icon) { display: none; }
.aim .tiny .result .icon { display: none; }
.aim .ribbon-text { min-width: 0; max-width: none; }
.aim .tiny { gap: 5px; padding: 0 5px; }
.cast-left :is(.source-art,.cast-icon) { order: 1; }
.cast-right :is(.source-art,.cast-icon) { order: -1; }
.link-labels { display: flex; align-items: center; gap: 5px; flex: none; white-space: nowrap; }
.link-label {
  display: inline-flex; align-items: center; gap: 4px; font-size: clamp(11px, .94vw, 15px); font-weight: 600;
}
.link-label::before { content: ''; width: 12px; border-top: 2px solid currentColor; }
.link-label.random-label::before { border-top-style: dashed; }
.tiny .link-label::before, .tiny .random-label:not(:only-child) span { display: none; }
.attack-path, .attack-label { color: #ffcf74; }
.effect-path, .effect-label { color: #66e7fc; }
.random-path, .random-label { color: #dab0ff; }
.arrows { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 5; pointer-events: none; }
.arrows .outline, .arrows .beam { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.arrows .outline { stroke: #07101ae0; stroke-width: 7; }
.arrows .beam { stroke: currentColor; stroke-width: 3.5; }
.arrows .attack-path .beam { stroke-width: 4; }
.arrows .inferred .beam { stroke-dasharray: 7 6; }
.arrows circle, .arrows .tip {
  fill: currentColor; stroke: #07101a; stroke-width: 2; stroke-linejoin: round; paint-order: stroke;
}
.arrows circle { stroke: #111824; stroke-width: 4; }
.table .piece.focus-source, .table .source-art.focus-source {
  border-color: var(--gold); box-shadow: 0 0 0 2px #ffd98570, 0 0 16px #ffd98542;
}
.attack-target, .mark-attack { --target: #ff8791; }
.effect-target, .mark-effect { --target: #66e7fc; }
.random-target, .mark-random { --target: #d9aaff; }
.table :is(.piece,.player).focus-target {
  border-color: var(--target); outline: 1px solid var(--target); outline-offset: 1px;
}
.departed {
  color: var(--target, var(--gold)); display: flex; flex-direction: column;
  justify-content: center; align-items: center; gap: 6%; text-align: center;
  border: 1.5px dashed currentColor; border-radius: inherit; box-shadow: inset 0 0 16px #0f182b;
  background: repeating-linear-gradient(135deg,#14202c 0 6px,#182633 6px 7px);
}
.slot > .departed { position: absolute; inset: -1px; }
.hand > .departed {
  flex: none; width: min(calc((100cqw - 4px) / var(--count) - clamp(4px,.55vw,12px)), 66cqh, 121px);
  aspect-ratio: .79; border-radius: 6px;
}
.departed b { white-space: nowrap; font-size: clamp(10px, 1.7cqw, 15px); }
.departed em { font-style: normal; }
.hand > .departed { container-type: inline-size; }
@container (max-width: 46px) {
  .hand .departed em { display: none; }
}
.departed span {
  width: 92%; color: #cbd7e2; font-size: clamp(10px, 1.4cqw, 14px); line-height: 1.25;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-wrap: balance;
}
.departed small { font-size: clamp(10px, 1.4cqw, 14px); font-weight: 600; }
.hand .departed small { display: none; }
.hand .departed span { font-size: clamp(10px, 1.2cqw, 13px); }
@media (max-height: 510px), (max-width: 580px) {
  .aim .ribbon { gap: 4px; padding: 0 6px; }
  .link-label::before { display: none; }
  .arrows .outline { stroke-width: 5; }
  .arrows .beam, .arrows .attack-path .beam { stroke-width: 2.5; }
}
@media (max-height: 480px) {
  .hand .departed span, .field .departed small { display: none; }
}
@media (max-width: 430px) {
  .hand .departed span { -webkit-line-clamp: 1; }
  .hand .departed { line-height: 1.1; }
}
@container (max-width: 58px) {
  .in-hand .gone, .in-hand .new-tag {
    font-size: 0; padding: 0; width: 6px; height: 6px; border-radius: 50%;
  }
  .in-hand .card-name { -webkit-line-clamp: 1; }
  .in-hand .boost { font-size: 9px; padding: 1px 2px; }
}
@container (max-width: 40px) {
  .boost span { display: none; }
  .in-hand .boost { padding: 1px; }
}
.official { display: inline-flex; gap: 6px; align-items: center; margin-top: 14px; font-size: 13px; }
.peek .official { display: none; }

.motion-exit {
  text-align: center; container-type: size; color: white;
  position: absolute; z-index: 3; pointer-events: none;
  border-radius: 9px; border: 1px solid #ccdbe580;
  background: #1e3345; box-shadow: 0 8px 20px #030b1466;
}

.motion-exit .atk, .motion-exit .def { font-size: clamp(10px, 13.5cqw, 26px); }
.motion-exit .card-name { font-size: clamp(9px, 10cqw, 16px); }
.motion-exit .keywords { font-size: clamp(9px, 9cqw, 14px); }
.motion-exit .evo-tag, .motion-exit .used, .motion-exit .amulet-tag { font-size: clamp(8px, 8cqw, 12px); }
.was-hand .piece-info { bottom: 5%; }
.was-hand .card-name {
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  white-space: normal; font-size: clamp(9px, 16cqw, 14px); text-wrap: balance;
}
.motion-exit.anonymous-back {
  border: 2px solid #e8cb8a;
  background: repeating-linear-gradient(45deg, #688ba522 0 2px, transparent 2px 7px),
    radial-gradient(ellipse at center, #55789a 0 20%, #ceb98c 21% 24%, #233954 27% 100%);
  box-shadow: inset 0 0 0 3px #101d31, 0 5px 15px #030b1466;
}

/* Feedback lives inside the replay table and cannot capture clicks. */
.motion-fx, .fracture { pointer-events: none; }
.life, .life b, .life > span[data-prior], .piece-info .keywords, .piece-info .boost, .pile-count { position: relative; }
[data-prior]::after {
  content: attr(data-prior); position: absolute; inset: 0; display: grid; place-items: center;
  visibility: var(--prior, hidden); color: white; white-space: nowrap; overflow: hidden;
  text-shadow: 0 1px 3px #02070c;
}
.life [data-prior]::after, .pile-count[data-prior]::after { inset: 0 -6px; overflow: visible; }
.keywords[data-prior]::after { color: #fae1a1; }
.limit-change { color: #dcb5ff; }
.flash.limit-light { --light: #c28ef1aa; }
.motion-fx.mark {
  position: absolute; inset: -2px; border-radius: inherit; border: 2px solid var(--target);
  box-shadow: inset 0 0 14px var(--target), 0 0 11px var(--target);
}
.flash, .fracture {
  position: absolute; inset: 0; border-radius: inherit;
  background: radial-gradient(ellipse at center, transparent 10%, var(--light));
  box-shadow: inset 0 0 14px var(--light), 0 0 16px var(--light);
}
.flash.hit { --light: #ff334bbe; }
.flash.heal { --light: #46f89aac; }
.flash.stack { --light: #ffcf56c9; }
.flash.barrier {
  --light: #54d8ffbc; inset: -3%; border: 2px solid #bdffff;
  background: repeating-linear-gradient(118deg, #a2edff18 0 6px, #a2edff87 7px 8px);
}
.flash.gold-light { --light: #ffdc63; }
.flash.super-light { --light: #dea1ff; }
.fracture {
  --light: #ff8542;
  background: linear-gradient(109deg, transparent 47%, #f90 48%, white 49%, transparent 50%),
    linear-gradient(28deg, transparent 48%, white 49%, #ff8a39 50%, transparent 51%);
}
.motion-fx.floating {
  position: absolute; top: 40%; left: 50%; z-index: 3;
  display: block; font-weight: 850; font-size: clamp(16px, min(3.8cqw, 18cqh), 35px);
  line-height: 1.1; letter-spacing: -.04em;
  text-shadow: 0 2px 2px #0a0b13, 0 0 5px #060a14, 0 0 9px currentColor;
}
.life > .floating { left: 4%; top: 60%; font-size: 13px; }
.motion-fx.floating.hit { color: #ff8991; }
.motion-fx.floating.heal { color: #72ffbb; }
.motion-strip {
  position: absolute; inset: 50% 0 auto; transform: translateY(-50%); z-index: 6;
  height: var(--ribbon); overflow: hidden; display: flex; align-items: center;
  justify-content: safe center; padding: 0 10px; gap: 12px;
  color: #f2f8ff; background: linear-gradient(90deg, transparent, #101b2bfa 18% 82%, transparent);
  font-size: clamp(12px, 1.2vw, 17px); line-height: 1.22; font-weight: 600;
}
.stage-label { color: #ffe19a; letter-spacing: .14em; flex: none; }
.stage-text {
  display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  text-align: center; overflow-wrap: anywhere;
}
.motion-strip .change {
  display: flex; flex: none; align-items: baseline; gap: 8px; white-space: nowrap;
  padding: 3px 9px; border: 1px solid rgba(var(--tint),.45); border-radius: 6px;
  background: rgba(var(--tint),.07);
}
.change .where { color: var(--seat); font-size: .88em; }
.change .whose { max-width: 26vw; overflow: hidden; text-overflow: ellipsis; }
.change .what { color: #fff1c9; }
.motion-strip.compact { font-size: 12px; gap: 5px; padding: 0 4px; }
.motion-strip.compact .change { padding: 1px 4px; gap: 4px; }
.motion-strip.compact .whose { display: none; }
.motion-strip.dense { font-size: 11px; flex-wrap: wrap; align-content: center; gap: 2px 5px; }
.motion-strip.dense .change { padding: 0 3px; border: none; }
@media (max-height: 540px) {
  .motion-strip { font-size: 11px; line-height: 1.1; }
}
`;

  // src/html.js
  var Markup = class {
    constructor(value) {
      this.value = value;
    }
    toString() {
      return this.value;
    }
  };
  var entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function encode(value) {
    if (value == null || value === false) return "";
    if (value instanceof Markup) return value.value;
    if (Array.isArray(value)) return value.map(encode).join("");
    return String(value).replace(/[&<>"']/g, (ch) => entities[ch]);
  }
  function html(parts, ...fields) {
    let result = parts[0];
    fields.forEach((v, i) => {
      result += encode(v) + parts[i + 1];
    });
    return new Markup(result);
  }
  var paths = {
    logo: "M12 2 3 7v10l9 5 9-5V7L12 2Zm0 0v5m0 10v5M3 7l4 2.3M21 7l-4 2.3M3 17l4-2.3M21 17l-4-2.3M12 7l5 5-5 5-5-5 5-5Z",
    play: "M6 4 20 12 6 20Z",
    pause: "M6 5h4v14H6zM14 5h4v14h-4z",
    prev: "M6 5v14M18 5l-9 7 9 7Z",
    next: "M18 5v14M6 5l9 7-9 7Z",
    back: "m12 6-6 6 6 6m7-12-6 6 6 6",
    forward: "m5 6 6 6-6 6m7-12 6 6-6 6",
    again: "M4 11a8 8 0 1 1 2 7M4 5v6h6",
    first: "M5 5v14M18 5l-7 7 7 7",
    last: "M19 5v14M6 5l7 7-7 7",
    swap: "M5 3 2 6l3 3M2 6h13a5 5 0 0 1 5 5M19 21l3-3-3-3m3 3H9a5 5 0 0 1-5-5",
    compare: "M3 4h7v16H3ZM14 4h7v16h-7ZM12 2v20",
    flip: "M4 7h14l-4-4m4 14H4l4 4M4 7v4m14 6v-4",
    eye: "M2 12c5-9 15-9 20 0-5 9-15 9-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    blind: "m3 3 18 18M10 5c5-1 9 2 12 7l-3 4M6 7l-4 5c4 6 8 8 14 6M9 9a4 4 0 0 0 6 6",
    link: "m10 13 4-4m-5 1-3 3a4 4 0 0 0 6 6l3-3M9 8l3-3a4 4 0 0 1 6 6l-3 3",
    log: "M3 5h18v14H3zM15 5v14M6 9h6m-6 4h5",
    text: "M4 5h16M4 10h16M4 15h16M4 20h9",
    close: "M5 5l14 14M5 19 19 5",
    down: "m6 9 6 6 6-6",
    hp: "M12 21 3 12C-3 5 6 0 12 7 18 0 27 5 21 12Z",
    deck: "m4 8 8-4 8 4-8 4-8-4Zm0 4 8 4 8-4M4 16l8 4 8-4",
    hand: "M9 19h11V4H9zm-4-3L2 7l4-1M6 20 4 5",
    grave: "M4 20h16M6 17V9a6 6 0 0 1 12 0v8M9 10h6m-3-3v7",
    shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z",
    start: "M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z",
    card: "m7 3 13 3-4 16-13-3L7 3Zm4 6-2 3 2 3 2-3-2-3Z",
    attack: "M5 19 19 5M18 11l2-7-7 2L6 13l5 5 7-7ZM3 12l9 9m-9-4 4 4",
    end: "M5 20V4c5-6 9 5 15 0v10c-6 5-10-6-15 0",
    evolve: "m5 12 7-7 7 7m-7-7v15",
    super: "m5 11 7-7 7 7M5 19l7-7 7 7",
    act: "m13 2-9 12h7l-1 8 10-13h-8Z",
    other: "M5 12h14m-6-6 6 6-6 6",
    fuse: "M4 5q8 0 8 7t8 7m0-14q-8 0-8 7t-8 7",
    crown: "m3 6 5 5 4-8 4 8 5-5-2 11H5ZM6 21h12",
    info: "M12 3a9 9 0 1 0 .01 0M12 11v6m0-10v.5",
    keyboard: "M2 5h20v14H2ZM6 9h.3M10 9h.3M14 9h.3M18 9h.3M6 12h.3M10 12h.3M14 12h.3M18 12h.3M8 15h8",
    plus: "M5 12h14M12 5v14",
    minus: "M5 12h14",
    menu: "M4 6h16M4 12h16M4 18h16",
    refresh: "M3 11a9 9 0 0 1 16-5l2 3M21 4v5h-5m5 4a9 9 0 0 1-16 5l-2-3M3 20v-5h5"
  };
  function icon(key, size = 18) {
    const fill = ["play", "pause", "hp"].includes(key) ? "currentColor" : "none";
    return html`<svg class="icon i-${key}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="${paths[key] || paths.other}"/></svg>`;
  }
  function tool(id, symbol, title, label = "", cls = "") {
    return html`<button type="button" class="tool ${cls}" data-do="${id}" title="${title}" aria-label="${title}">
    ${icon(symbol)}${label && html`<span>${label}</span>`}</button>`;
  }

  // src/actions.js
  var verbs = [
    ["をエンハンスでプレイ", "爆能强化", "play"],
    ["をアクセラレートでプレイ", "激奏", "play"],
    ["をアミュレットとしてプレイ", "结晶", "play"],
    ["を結晶でプレイ", "结晶", "play"],
    ["をプレイ", "使用", "play"],
    ["を超進化", "超进化", "super"],
    ["を進化", "进化", "evolve"],
    ["をアクト", "启动", "act"],
    ["を融合", "融合", "fuse"]
  ];
  function translator(names, catalog) {
    const translations = /* @__PURE__ */ new Map();
    for (const [jp, id] of names) {
      const cn = catalog.get(id)?.name;
      if (cn) translations.set(jp, cn);
    }
    const pattern = [...translations.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    const regex = pattern ? new RegExp(pattern, "g") : null;
    return (text) => regex ? String(text).replace(regex, (jp) => translations.get(jp)) : String(text);
  }
  function explanation(raw, translate) {
    return translate(raw).replaceAll("エクストラPP使用", "使用额外 PP").replaceAll("対象：敵『", "目标为敌方「").replaceAll("対象：自陣『", "目标为己方「").replaceAll("自陣『", "己方「").replaceAll("敵『", "敌方「").replaceAll("』を破壊", "」破坏").replaceAll("相手の場のフォロワーからランダム", "敌方战场上随机 ").replace(/(\d+)枚に(\d+)ダメージ/g, "$1 名随从受到 $2 点伤害").replaceAll("対象：相手リーダー", "目标为敌方主战者").replaceAll("対象：自分リーダー", "目标为己方主战者").replace(/『([^』]+)』を捨てる/g, "弃置「$1」").replace(/『([^』]+)』をデッキに戻す/g, "将「$1」放回牌组").replaceAll("』", "」").replaceAll("『", "「").replaceAll("手札のカードを選択", "选择手牌").replace(/[(（]コスト(\d+)[)）]/g, "（$1费）").replace(/[(（]カウント(?:ダウン)?\s*(\d+)[)）]/g, "（倒计数 $1）").replaceAll("モード", "模式 ").replaceAll("相手の場のフォロワーすべてを", "敌方所有随从 ").replaceAll("自分の場のフォロワーすべてを", "己方所有随从 ").replaceAll("場の他のフォロワーすべてを消滅", "使场上其他所有随从消失").replace(/相手の場のフォロワーすべてに(\d+)ダメージ/g, "对敌方所有随从造成 $1 点伤害").replace(/自分の場の土の印を\+(\d+)する/g, "己方土之印 +$1").replace(/【土の秘術_(\d+)】/g, "【土之秘术 $1】").replace(/【リアニメイト_(\d+)】を行う/g, "发动【亡者召还 $1】").replaceAll("これは守護を持つ", "获得守护").replaceAll("これは疾走を持つ", "获得疾驰").replace(/(相手|自分)のリーダーに(\d+)ダメージ/g, (_, side, n) => `对${side === "相手" ? "敌方" : "己方"}主战者造成 ${n} 点伤害`).replace(/自分のリーダーを(\d+)回復/g, "己方主战者回复 $1 点生命").replace(/自分のEPを(\d+)回復/g, "回复 $1 点进化点").replace(/自分のデッキから(\d+)枚を引く/g, "抽 $1 张牌").replace(/自分は「クレスト：([^」]+)」を持つ/g, "获得「纹章：$1」").replace(/「([^」]+)」(\d+)枚を自分の場に出す/g, "召唤 $2 个「$1」").replace(/「([^」]+)」(\d+)枚を自分の手札に加える/g, "将 $2 张「$1」加入手牌").replace(/手札の「([^」]+)」を/g, "使手牌中的「$1」").replace(/(\d+)枚の手札を捨てる/g, "弃置 $1 张手牌").replaceAll("・", "，").replaceAll("、", "，");
  }
  function namedCard(text) {
    const cost = text.match(/[（(]コスト\s*(\d+)[)）]$/);
    if (cost) return { name: text.slice(0, cost.index), cost: Number(cost[1]) };
    const m = text.match(/[（(](?:(\d+)\/(\d+)|カウント(?:ダウン)?\s*(\d+))[)）]$/);
    if (!m) return { name: text };
    return { name: text.slice(0, m.index), ...m[3] != null ? { countdown: Number(m[3]) } : { attack: Number(m[1]), defense: Number(m[2]) } };
  }
  function matches(card, ref, catalog) {
    if (card.name !== ref.name) return false;
    if (ref.cost != null && card.cost != null && ref.cost !== card.cost) return false;
    if (ref.countdown != null && (card.type === "follower" || card.countdown != null && ref.countdown !== card.countdown)) return false;
    if (ref.attack == null) return true;
    if (ref.zone !== "hand" || card.attack != null) {
      return card.type !== "amulet" && (card.attack == null || ref.attack === card.attack) && (card.defense == null || ref.defense === card.defense);
    }
    const meta = catalog?.get(card.cardId);
    if (!meta) return true;
    return ref.attack === meta.atk + (card.atkMod || 0) && ref.defense === meta.life + (card.defMod || 0);
  }
  function effectTargets(raw) {
    const refs = [];
    for (const m of raw.matchAll(/(相手の手札|自分の手札|手札|敵|相手の場|自陣|味方|自分の場)(?:の)?『([^』]+)』/g)) {
      refs.push({
        zone: m[1].includes("手札") ? "hand" : "board",
        enemy: /^(相手|敵)/.test(m[1]),
        ...namedCard(m[2])
      });
    }
    for (const m of raw.matchAll(/対象[：:](相手|自分|敵|味方)(?:の)?リーダー/g)) {
      refs.push({ zone: "leader", enemy: /^(相手|敵)/.test(m[1]) });
    }
    for (const m of raw.matchAll(/(?:^|[、，])『([^』]+)』を(捨てる|デッキに戻す|融合する)/g)) {
      const exit = m[2] === "デッキに戻す" ? "deck" : m[2] === "捨てる" ? "discard" : "fuse";
      refs.push({ zone: "hand", enemy: false, exit, ...namedCard(m[1]) });
    }
    return refs;
  }
  function describe(step, translate = String, hidden = false) {
    const { desc, type, logSeq, seat } = step;
    if (logSeq == null) return { kind: "start", text: "对局开始 · 抽取起始手牌" };
    if (type === "mulligan" || /マリガン|全キープ/.test(desc)) {
      const n = desc.match(/(\d+)\s*枚/)?.[1];
      const count = desc.includes("全キープ") ? 0 : n == null ? null : Number(n);
      return { kind: "swap", count, text: count === 0 ? "保留全部手牌" : count ? `更换 ${count} 张手牌` : "起手换牌" };
    }
    if (type === "end_turn" || desc.endsWith("がターン終了")) {
      return { kind: "end", text: "结束回合" };
    }
    if (type === "resign" || desc.includes("リタイア")) return { kind: "end", text: "认输" };
    const parts = desc.match(/^(.*?)(?:（(.+)）)?$/);
    const title = parts?.[1] || desc;
    const rawDetail = parts?.[2] || "";
    const conceal = hidden && /手札|を捨てる|をデッキに戻す|を融合する/.test(rawDetail);
    const detail = explanation(conceal ? rawDetail.split("、").filter((s) => !/手札|を捨てる|をデッキに戻す|を融合する/.test(s)).join("、") : rawDetail, translate);
    if (title.endsWith("を攻撃")) {
      const line = title.slice(0, -3);
      const attackers = step.prev?.[seat === 1 ? "second" : "first"]?.board || [];
      const sourceName = attackers.map((c) => c.name).filter(Boolean).sort((a, b) => b.length - a.length).find((n) => line.startsWith(n + "で") || line.startsWith(n + "("));
      const pos = line.indexOf("で", sourceName?.length || 0);
      if (pos > 0) {
        const origin = namedCard(line.slice(0, pos));
        const source = origin.name;
        const victim = namedCard(line.slice(pos + 1));
        const target = victim.name;
        const leader = /^(?:相手の?)?リーダー$/.test(target);
        const refs = [{ ...victim, zone: leader ? "leader" : "board", enemy: true }];
        const dest = leader ? "主战者" : translate(target);
        return { kind: "attack", source, target, leader, origin, refs, detail, text: `${translate(source)} → ${dest}` };
      }
    }
    if (title.endsWith("を融合")) {
      const pair = title.slice(0, -3);
      const hand = step.prev?.[seat === 1 ? "secondHand" : "firstHand"] || [];
      const recipient = hand.map((c) => c.name).filter((n) => n && pair.startsWith(n + "に")).sort((a, b) => b.length - a.length)[0];
      const pos = recipient?.length ?? pair.lastIndexOf("に");
      if (pos > 0) {
        const origin = namedCard(pair.slice(0, pos));
        const material = namedCard(pair.slice(pos + 1));
        const refs = [{ zone: "hand", enemy: false, exit: "fuse", ...material }];
        return {
          kind: "fuse",
          source: origin.name,
          origin,
          refs,
          detail,
          text: hidden ? "融合手牌" : `融合 ${translate(material.name)} → ${translate(origin.name)}`
        };
      }
    }
    for (const [suffix, label, kind] of verbs) {
      if (!title.endsWith(suffix)) continue;
      const origin = namedCard(title.slice(0, -suffix.length));
      if (kind === "play") origin.zone = "hand";
      const source = origin.name;
      const raw = rawDetail;
      const refs = effectTargets(raw);
      const target = refs.find((ref) => ref.zone === "board")?.name;
      const leader = refs.some((ref) => ref.zone === "leader");
      const cost = origin.cost == null ? "" : `（${origin.cost}费）`;
      const discardCount = Number(raw.match(/(\d+)枚の手札を捨てる/)?.[1] || 0);
      return {
        kind,
        source,
        target,
        leader,
        origin,
        refs,
        raw,
        detail,
        discardCount,
        amulet: label === "结晶",
        accelerate: label === "激奏",
        text: `${label} ${translate(source)}${cost}`
      };
    }
    return { kind: "other", text: translate(title) || "场面更新", detail };
  }

  // src/replay.js
  var SIDES = ["first", "second"];
  var SEATS = ["先手", "后手"];
  var TYPE = { follower: "随从", spell: "法术", amulet: "护符" };
  var clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  var signed = (n) => n > 0 ? "+" + n : String(n);
  var list = (value) => Array.isArray(value) ? value : [];
  function route(url) {
    const { pathname, searchParams } = new URL(url);
    const path = /^\/games\/([a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})\/?$/i.exec(pathname);
    if (!path) return null;
    const seq = searchParams.get("seq");
    return {
      id: path[1],
      seq: /^\d+$/.test(seq ?? "") ? Number(seq) : null
    };
  }
  function stepUrl(url, logSeq) {
    const result = new URL(url);
    if (logSeq == null) result.searchParams.delete("seq");
    else result.searchParams.set("seq", logSeq);
    return result.href;
  }
  var opening = (frame) => frame.phase?.startsWith("mulligan");
  function activeSeat(frame) {
    if (frame.phase === "finished") return null;
    if (opening(frame)) return frame.phase === "mulligan_second" ? 1 : 0;
    return frame.turnCount % 2;
  }
  function turnLabel(frame) {
    if (opening(frame)) return "起手换牌";
    const seat = frame.turnCount % 2;
    return `第 ${frame[SIDES[seat]].turnCount || Math.floor(frame.turnCount / 2) + 1} 回合 · ${SEATS[seat]}`;
  }
  var KEYWORDS = {
    "疾走": "疾驰",
    "突進": "突进",
    "守護": "守护",
    "守護無視": "无视守护",
    "必殺": "毁灭",
    "ドレイン": "虹吸",
    "オーラ": "灵气",
    "バリア": "屏障",
    "威圧": "威慑",
    "潜伏": "潜行",
    "強制対象": "强制目标",
    "指定攻撃": "指定攻击",
    "場を離れるとき消滅": "离场时消失",
    "2回攻撃": "可攻击两次",
    "攻撃不能": "无法攻击",
    "破壊耐性": "破坏抗性",
    "ダメージ耐性": "伤害抗性"
  };
  function keywords(card) {
    return String(card.keywords || "").trim().split(/\s+/).filter(Boolean).map((k) => KEYWORDS[k] || k);
  }
  var traits = [
    "isEvolved",
    "isSuperEvolved",
    "cost",
    "attack",
    "defense",
    "keywords",
    "attacksThisTurn",
    "actedThisTurn",
    "boosts",
    "countdown",
    "atkMod",
    "defMod",
    "fused",
    "maxDefense",
    "cantAttack",
    "playedThisTurn"
  ];
  function diffZone(before, after, removedIds = [], forced = /* @__PURE__ */ new Set(), later) {
    const remaining = /* @__PURE__ */ new Map();
    for (const { cardId } of before) remaining.set(cardId, (remaining.get(cardId) || 0) + 1);
    for (const id of removedIds) remaining.set(id, (remaining.get(id) || 0) - 1);
    const eligible = after.map(({ cardId }) => {
      const count = remaining.get(cardId) || 0;
      if (count <= 0) return false;
      remaining.set(cardId, count - 1);
      return true;
    });
    const n = before.length, m = after.length;
    const scores = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    const match = (i2, j2) => {
      const a = before[i2], b = after[j2];
      if (!eligible[j2] || forced.has(a) || a.cardId !== b.cardId || a.type !== b.type) return -1;
      const proof = later?.get(b);
      const mismatch = traits.reduce((cost, k) => {
        const value = b[k] == null && proof?.named?.[k] != null ? proof.named[k] : b[k];
        return cost + Number(a[k] !== value);
      }, 0);
      const turn = b.playedThisTurn ?? proof?.playedThisTurn;
      const conflict = a.boosts > (b.boosts ?? proof?.boosts) || a.isEvolved && (b.isEvolved ?? proof?.isEvolved) === false || later && (a.attacksThisTurn > (b.attacksThisTurn ?? proof?.attacksThisTurn) || turn != null && a.playedThisTurn != null && a.playedThisTurn !== turn);
      const penalty = mismatch + (conflict ? traits.length : 0);
      return scores[i2 + 1][j2 + 1] + 1 + 2 * traits.length * Math.min(n, m) - penalty;
    };
    for (let i2 = n - 1; i2 >= 0; i2--) {
      for (let j2 = m - 1; j2 >= 0; j2--) {
        scores[i2][j2] = Math.max(match(i2, j2), scores[i2 + 1][j2], scores[i2][j2 + 1]);
      }
    }
    const previous = /* @__PURE__ */ new Map(), left = [], ambiguous = /* @__PURE__ */ new Set();
    let i = 0, j = 0;
    while (i < n && j < m) {
      const best = scores[i][j];
      if (scores[i + 1][j] === best) {
        if (match(i, j) === best) ambiguous.add(before[i]);
        left.push(before[i++]);
      } else if (match(i, j) === best) {
        previous.set(j++, before[i++]);
      } else j++;
    }
    return {
      previous,
      left: left.concat(before.slice(i)),
      ambiguous,
      arrived: after.filter((_, k) => !previous.has(k))
    };
  }
  function traceActions(step, action, later, catalog) {
    const earlier = /* @__PURE__ */ new Map();
    const { prev, frame, seat, changes } = step;
    if (!prev || prev.turnCount !== frame.turnCount || opening(prev)) return earlier;
    const references = [...action.refs || []];
    if (action.origin) references.push({ ...action.origin, zone: ["play", "fuse"].includes(action.kind) ? "hand" : "board", actor: true });
    for (const [owner, side] of SIDES.entries()) {
      for (const zone of ["hand", "board"]) {
        const diff = changes[owner][zone];
        const oldRow = zone === "hand" ? prev[side + "Hand"] : prev[side].board;
        const row = zone === "hand" ? frame[side + "Hand"] : frame[side].board;
        const unclear = new Set([...diff.ambiguous].map((c) => c.cardId));
        const survivors = new Map([...diff.previous].map(([j, old]) => [old, row[j]]));
        const exact = /* @__PURE__ */ new Map();
        for (const ref of references) {
          if (ref.zone !== zone || owner !== (ref.enemy ? 1 - seat : seat)) continue;
          let candidates = oldRow.filter((c) => matches(c, ref, catalog));
          if (ref.actor && candidates.length > 1) {
            const marked = candidates.filter((c) => {
              const after = survivors.get(c);
              if (!after) return false;
              if (action.kind === "attack") return after.attacksThisTurn > c.attacksThisTurn;
              if (["evolve", "super"].includes(action.kind)) return after.isEvolved && !c.isEvolved;
              return false;
            });
            if (marked.length === 1) candidates = marked;
          }
          if (candidates.length === 1) exact.set(candidates[0], ref);
        }
        for (const old of oldRow) {
          const card = survivors.get(old), ref = exact.get(old);
          if (!card || unclear.has(old.cardId)) {
            if (ref) earlier.set(old, { named: ref });
            continue;
          }
          const next = later.get(card);
          if (!ref && !next) continue;
          const result = {
            // A named stat line applies only to the immediately preceding
            // snapshot. Do not forward the next log's mutable qualifiers.
            named: ref,
            playedThisTurn: old.playedThisTurn ?? card.playedThisTurn ?? next?.playedThisTurn,
            isEvolved: old.isEvolved ?? card.isEvolved ?? next?.isEvolved,
            attacksThisTurn: old.attacksThisTurn ?? card.attacksThisTurn ?? next?.attacksThisTurn,
            boosts: old.boosts ?? card.boosts ?? next?.boosts
          };
          if (ref?.actor && action.kind === "attack" && old.attacksThisTurn == null && result.attacksThisTurn > 0) {
            result.attacksThisTurn--;
          }
          if (ref?.actor && ["evolve", "super"].includes(action.kind) && card.isEvolved) result.isEvolved = false;
          earlier.set(old, result);
        }
      }
    }
    return earlier;
  }
  function diffHand(before, after, action, catalog, old, deck, later) {
    const exits = (action?.refs || []).filter((r) => r.exit && !r.enemy);
    if (action?.kind === "play") exits.unshift(action.origin);
    const ids = [], forced = /* @__PURE__ */ new Set();
    for (const ref of exits) {
      const options = before.filter((c) => matches(c, ref, catalog));
      if (!options.length) continue;
      ids.push(options[0].cardId);
      if (options.length === 1) forced.add(options[0]);
    }
    const diff = diffZone(before, after, ids, forced, later);
    if (action?.kind === "swap" && action.count != null) {
      diff.unconfirmed = /* @__PURE__ */ new Set();
      for (const card of diff.arrived) {
        const same = diff.left.find((c) => c.cardId === card.cardId && !diff.unconfirmed.has(c));
        if (same) diff.unconfirmed.add(same).add(card);
      }
      diff.anonymous = Math.max(0, action.count - diff.arrived.length + diff.unconfirmed.size / 2);
    }
    if (action?.kind !== "play" || action.amulet || action.accelerate) return diff;
    const skill = catalog?.get(ids[0])?.skill || "";
    const redraw = skill.match(/【入场曲】使自己的所有手牌返回牌组。抽取(\d+)张卡牌/);
    if (redraw && after.length === Number(redraw[1]) && deck === before.length - 1 - after.length) {
      return { ...diffZone(before, []), arrived: after, redraw: true };
    }
    const insert = skill.match(/将(\d+)张『[^』]+』加入牌组。(若为【觉醒】，则)?抽取(\d+)张卡牌/);
    if (insert && (!insert[2] || old.maxPp >= 7) && diff.arrived.length === Number(insert[3]) && deck === Number(insert[1]) - Number(insert[3])) diff.inserted = Number(insert[1]);
    return diff;
  }
  function expiredAmulets(old, player, destroyed, action, hand, catalog) {
    const expired = /* @__PURE__ */ new Set();
    for (const id of new Set(destroyed)) {
      const copies = old.board.filter((c) => c.cardId === id && c.countdown > 0);
      if (copies.length < 2) continue;
      if (player.turnCount === old.turnCount) {
        const spell = action?.kind === "play" && !action.amulet && (action.accelerate || hand.left.some((c) => c.name === action.source && c.type === "spell"));
        if (!spell || !catalog?.get(id)?.skill?.includes("自己使用法术时，本护符的倒计数-1。")) continue;
      }
      const remaining = copies.filter((c) => c.countdown > 1);
      const actual = player.board.filter((c) => c.cardId === id);
      if (actual.length !== remaining.length || destroyed.filter((x) => x === id).length !== copies.length - remaining.length || remaining.some((c, i) => c.countdown - 1 !== actual[i].countdown)) continue;
      for (const c of copies) if (c.countdown === 1) expired.add(c);
    }
    return expired;
  }
  function getChanges(frame, prev, side, action, catalog, later) {
    const p = frame[side], old = prev?.[side] || p;
    const cards = frame[side + "Hand"];
    const deck = p.deckCount - old.deckCount;
    const hand = diffHand(prev ? prev[side + "Hand"] : cards, cards, action, catalog, old, deck, later);
    const overflow = p.handCount === 9 && old.handCount === 9 && cards.length === 9 && !hand.arrived.length && !hand.left.length && deck === -1 && p.graveyardCount - old.graveyardCount === 1;
    const destroyed = list(p.destroyedFollowerCardIds).slice(list(old.destroyedFollowerCardIds).length);
    const expired = expiredAmulets(old, p, destroyed, action, hand, catalog);
    return {
      destroyed,
      life: p.life - old.life,
      lifeLimit: Number.isFinite(p.maxLife) && Number.isFinite(old.maxLife) ? p.maxLife - old.maxLife : 0,
      board: diffZone(old.board, p.board, destroyed, expired, later),
      hand,
      overflow,
      deck,
      pp: p.pp - old.pp
    };
  }
  function normalizeFrame(frame, revealed) {
    if (!frame?.first || !frame?.second) throw Error("这场对局的场面数据不完整。");
    const clean = { ...frame };
    for (const side of SIDES) {
      const p = frame[side];
      if (!Array.isArray(p.board)) throw Error("无法识别这场对局的战场格式。");
      clean[side] = { ...p, crests: list(p.crests) };
      clean[side + "Hand"] = revealed ? list(frame[side + "Hand"]) : [];
    }
    return clean;
  }
  function makeReplay(game, catalog) {
    const history2 = list(game?.replayFrames);
    const source = history2.length ? history2 : game?.current ? [game.current] : [];
    if (!source.length) throw Error("网站暂未提供可用的场面快照。");
    const logs = new Map(list(game.logs).map((log) => [log.seq, log]));
    const frames = source.map((f) => normalizeFrame(f, game.handsRevealed === true));
    const names = /* @__PURE__ */ new Map();
    const turns = [];
    const faceAttacks = SIDES.map(() => /* @__PURE__ */ new Set());
    const endCounts = /* @__PURE__ */ new WeakMap();
    const actions = [];
    const steps = frames.map((frame, i) => {
      const prev = frames[i - 1];
      const logSeq = (frame.seq ?? i) - 1;
      const log = logs.get(logSeq);
      const seat = log?.seat ?? (prev ? activeSeat(prev) : null);
      const desc = frame.description || log?.description || "";
      const step = { index: i, frame, prev, seat, logSeq: logSeq >= 0 ? logSeq : null, desc, type: log?.actionType };
      actions.push(describe(step));
      const label = turnLabel(frame);
      if (!i || label !== turns.at(-1).label) turns.push({ index: i, label });
      for (const side of SIDES) {
        for (const c of [...frame[side].board, ...frame[side + "Hand"]]) {
          if (c.name && c.cardId) names.set(c.name, c.cardId);
        }
      }
      return { ...step, turn: turns.length - 1 };
    });
    let later = /* @__PURE__ */ new Map();
    for (let i = steps.length - 1; i >= 0; i--) {
      const step = steps[i], { frame, prev, seat } = step;
      const sameTurn = prev && frame.turnCount === prev.turnCount && !opening(prev);
      step.changes = SIDES.map((side, j) => getChanges(
        frame,
        prev,
        side,
        prev && seat === j ? actions[i] : null,
        catalog,
        sameTurn ? later : null
      ));
      if (game.status !== "playing") later = traceActions(step, actions[i], later, catalog);
    }
    for (const step of steps) {
      const { frame, prev, seat, desc, changes } = step;
      const action = actions[step.index];
      if (prev && SIDES[seat]) {
        const actor = prev[SIDES[seat]];
        step.hitLeaderLastTurn = faceAttacks[seat].has(actor.turnCount - 1);
        if (action.kind === "attack" && action.leader) faceAttacks[seat].add(actor.turnCount);
        if (step.type === "end_turn" || desc.endsWith("がターン終了")) {
          step.endStages = /* @__PURE__ */ new Map();
          for (const card of actor.board) {
            if (endCounts.has(card)) step.endStages.set(card, endCounts.get(card) + 1);
          }
        }
        for (const [i, side] of SIDES.entries()) {
          frame[side].board.forEach((card, j) => {
            const old = changes[i].board.previous.get(j);
            if (!old) endCounts.set(card, 0);
            else if (endCounts.has(old)) endCounts.set(card, step.endStages?.get(old) ?? endCounts.get(old));
          });
        }
      }
    }
    return {
      game,
      steps,
      turns,
      names,
      hasHistory: history2.length > 0,
      live: game.status === "playing",
      last: steps.length - 1,
      atSeq(seq) {
        if (seq == null) return 0;
        const i = steps.findIndex((s) => s.logSeq != null && s.logSeq >= seq);
        return i < 0 ? steps.length - 1 : i;
      }
    };
  }
  function turnJump(replay, index, dir) {
    const { steps, turns, last } = replay;
    const turn = steps[index].turn;
    if (dir > 0) return turns[turn + 1]?.index ?? last;
    return index > turns[turn].index ? turns[turn].index : turns[turn - 1]?.index ?? 0;
  }
  function outcome(game) {
    if (game.isAborted) return "对局中止";
    if (game.winnerSeat === 0 || game.winnerSeat === 1) return SEATS[game.winnerSeat] + "获胜";
    return game.turnCount >= 80 ? "双方落败" : "平局";
  }
  function changeSummary(step, translate, showHand) {
    if (!step.prev) return [];
    const summary = [];
    const names = (cards) => {
      const counts = /* @__PURE__ */ new Map();
      for (const c of cards) counts.set(c.name, (counts.get(c.name) || 0) + 1);
      return [...counts].map(([name, n]) => translate(name) + (n > 1 ? " ×" + n : "")).join("、");
    };
    for (const [i, { board, hand, overflow }] of step.changes.entries()) {
      if (overflow) summary.push(`${SEATS[i]}手牌已满 · 爆牌 1 张（推断）`);
      if (showHand && hand.anonymous) summary.push(`${SEATS[i]}另换 ${hand.anonymous} 张 · 牌名不明`);
      if (board.arrived.length) summary.push(`${SEATS[i]}入场 · ${names(board.arrived)}`);
      if (board.left.length) summary.push(`${SEATS[i]}离场 · ${names(board.left)}`);
      const known = hand.arrived.filter((c) => !hand.unconfirmed?.has(c));
      if (showHand && known.length) summary.push(`${SEATS[i]}入手 · ${names(known)}`);
    }
    return summary;
  }

  // src/shell.js
  var brand = html`<div class="brand">${icon("logo", 28)}<b>SV AiRENA</b></div>`;
  function controls(replay) {
    const { turns, last, hasHistory, live } = replay;
    return html`<header>
    ${brand}
    <h1>${live ? "实时观战" : "对局回放"}</h1>
    <button class="status" type="button" data-do="retry-cards" hidden></button>
    <nav aria-label="查看选项">
      ${live && tool("reload", "refresh", "刷新当前场面", "刷新", "important")}
      ${last ? tool("compare", "compare", "对比操作前的场面 (B)", "操作前") : ""}
      ${tool("hands", "eye", "切换手牌显示 (H)", "手牌")}
      ${tool("flip", "flip", "翻转视角 (F)", "翻转")}
      ${tool("share", "link", "复制当前步骤的回放链接", "复制链接")}
      ${tool("log", "log", "显示或收起行动记录 (L)", "记录")}
      ${tool("original", "text", "切回原版文字页面 (Esc)", "原版页面", "original")}
    </nav>
  </header>
  <main>
    <section class="table" aria-label="对局场面"></section>
    <button class="scrim" type="button" data-do="log" aria-label="收起记录"></button>
    <aside>
      <div class="log-head"><h2>行动记录</h2><span>${hasHistory ? last : replay.game.actionCount || 0}</span>
        ${tool("log", "close", "收起记录")}
      </div>
      <div class="log" aria-label="按操作跳转"></div>
    </aside>
  </main>
  <footer>
    <div class="track" ${!last ? "hidden" : ""}>
      <div class="rail"><div class="progress"></div>
        ${turns.slice(1).map((t) => html`<i style="left:${t.index * 100 / last}%"></i>`)}
      </div>
      <input type="range" min="0" max="${last}" value="0" step="1" aria-label="回放进度">
      <div class="seek-tip" hidden></div>
    </div>
    <div class="transport">
      <div class="position">
        <label class="jump">
          <select aria-label="选择回合" ${!last ? "disabled" : ""}>${turns.map((t) => html`<option value="${t.index}">${t.label}</option>`)}</select>
          ${last ? icon("down", 15) : ""}
        </label>
        <span class="step"></span>
      </div>
      ${last ? html`<div class="deck-controls">
        ${tool("start", "first", "回到开局 (Home)")}
        ${tool("back", "back", "回合起点 / 上一回合 (↑)")}
        ${tool("prev", "prev", "上一步 (←)")}
        ${tool("play", "play", "播放 (空格)", "", "primary")}
        ${tool("next", "next", "下一步 (→)")}
        ${tool("forward", "forward", "下一回合 (↓)")}
        ${tool("end", "last", "跳到最后 (End)")}
      </div>` : html`<div class="snapshot-label">${live ? "观战快照 · 刷新查看最新状态" : "仅有当前场面"}</div>`}
      <div class="preferences">
        ${last ? html`<label class="speed">
          <select aria-label="播放速度">${[0.5, 0.75, 1, 1.5, 2, 3, 4].map((v) => html`<option value="${v}">${v}×</option>`)}</select>
          ${icon("down", 14)}
        </label>` : ""}
        ${tool("help", "keyboard", "查看快捷键与说明 (?)")}
      </div>
    </div>
  </footer>
  <div class="peek" hidden></div>
  <dialog aria-labelledby="modal-heading">
    <div class="modal-head"><b id="modal-heading"></b>${tool("close", "close", "关闭 (Esc)")}</div>
    <div class="modal-body"></div>
  </dialog>
  <div class="toast" role="status" hidden></div>`;
  }
  function entry(step, action, detail, jump, hidden) {
    const { index, logSeq, seat, desc, changes } = step;
    const meta = [action.detail, ...detail].filter(Boolean);
    return html`<button type="button" class="entry seat-${seat ?? "none"}"
    ${jump ? html`data-step="${index}"` : html`disabled`} title="${hidden ? action.text : desc}">
    <span class="seq">${logSeq == null ? "起始" : "#" + logSeq}</span>
    <span class="event-mark">${icon(action.kind === "play" ? "card" : action.kind, 15)}</span>
    <span class="event-body">
      <span class="event-title">${seat != null && html`<b>${SEATS[seat]}</b>`}${action.text}</span>
      ${meta.length ? html`<span class="event-extra">${meta.map((s) => html`<span>${s}</span>`)}</span>` : ""}
    </span>
    ${changes?.some((c) => c.life) ? html`<span class="hp-delta">${changes.map((c, i) => c.life ? html`<span title="${SEATS[i]}生命变化" class="${c.life < 0 ? "hit" : "heal"}">${signed(c.life)}</span>` : "")}</span>` : ""}
  </button>`;
  }
  function history(view) {
    const { replay, translate, hidden } = view;
    if (!replay.hasHistory) {
      return html`${list(replay.game.logs).map((l) => {
        const s = { logSeq: l.seq, seat: l.seat, type: l.actionType, desc: l.description || "" };
        return entry(s, describe(s, translate, hidden), [], false, hidden);
      })}`;
    }
    return html`${replay.steps.map((step) => {
      const group = replay.turns[replay.steps[Math.max(0, step.index - 1)].turn];
      return html`${(step.index === 0 || group.index > 0 && group.index + 1 === step.index) && html`<div class="turn-group">${group.label}</div>`}
      ${entry(step, describe(step, translate, hidden), changeSummary(step, translate, !hidden), true, hidden)}`;
    })}`;
  }
  var help = html`<article class="help">
  <ul>
    ${[
    ["空格", "播放 / 暂停"],
    ["←  →", "上一步 / 下一步"],
    ["↑  ↓", "回合起点 / 下一回合"],
    ["Home  End", "开局 / 结局"],
    ["B", "对比操作前 / 返回结果"],
    ["F", "翻转上下视角"],
    ["H", "显示 / 隐藏手牌"],
    ["L", "展开 / 收起行动记录"],
    ["Esc", "关闭详情或切回原版"]
  ].map(([key, label]) => html`<li><kbd>${key}</kbd>${label}</li>`)}
  </ul>
  <p>点击卡牌查看完整卡图和能力，点击玩家状态查看纹章和被破坏的卡牌。时间轴刻度表示回合起点，记录中的 # 编号对应原站操作序号。</p>
  <p>前进或按 B 返回结果时分段播放本步，复杂操作停留更久。按两次 B 可以重播。中间会显示能力与状态变化，位置从左数。生命飘字表示净变化，屏障消耗会亮蓝。点击中间的卡图查看本次激奏等能力。</p>
  <p>金色箭头表示攻击，青色表示指定目标，紫色表示随机目标。虚线表示推断。同名牌会结合同回合的后续记录核对，仍无法区分时取最靠左的可行位置。随机效果同时标出受影响的牌，不代表命中顺序或次数。来源不明时仅高亮目标。</p>
  <p>换牌数量已知、牌名不明的部分用牌背补足。手牌已满且牌组和墓场计数吻合时，用匿名牌背表示推断的爆牌。</p>
  <p>虚框标记已离场或离手的卡，不计入当前数量。同名虚框的“原 2”表示操作前从左数第 2 张，按 B 可核对原位置。使用系统的“减少动态效果”设置可关闭过渡。</p>
  <p>场面数值来自 SV AiRENA。简中卡图和能力来自
    <a href="https://shadowverse-wb.com/chs/cards/" target="_blank" rel="noopener noreferrer">官方卡牌库</a>，与旧版本回放可能存在差异。</p>
  <button type="button" class="refresh-cards" data-do="retry-cards">重新加载卡牌资料</button>
</article>`;

  // src/catalog.js
  var OFFICIAL = "https://shadowverse-wb.com";
  var CACHE_AGE = 7 * 864e5;
  var hash = (s) => /^[0-9a-f]{32}$/i.test(s) ? s : null;
  function imageUrl(card, evolved2) {
    const key = evolved2 && hash(card?.evo) || hash(card?.image);
    return key ? `${OFFICIAL}/uploads/card_image/chs/card/${key}.png` : "";
  }
  function cardMeta(catalog, card) {
    let meta = catalog.get(card?.cardId);
    if (!meta) return;
    if (card.type === "amulet" && meta.type === "follower") {
      const crystal = catalog.get(meta.id + 2);
      if (crystal?.name !== "结晶：" + meta.name || crystal.type !== "amulet") return;
      meta = crystal;
    }
    if (meta.type === "amulet" && !meta.image && meta.name?.startsWith("结晶：")) {
      const base = catalog.get(meta.id - 2);
      if (base?.image && meta.name === "结晶：" + base.name) {
        return { ...meta, image: base.image, artId: base.id };
      }
    }
    return meta;
  }
  function ability(text) {
    return String(text || "").replace(/<hr>/gi, "\n").replace(/<[^>]+>/g, "").replaceAll("_", " ").replace(/\n+/g, "\n").trim();
  }
  function compactSet(payload) {
    const result = [];
    const add = (c, e) => {
      if (!c?.name || !Number.isSafeInteger(c.card_id)) return;
      const skill = ability(c.skill_text);
      const evoSkill = ability(e?.skill_text);
      const data = payload.data;
      const ids = data.cards?.[c.card_id]?.specific_effect_card_ids;
      const forms = Array.isArray(ids) ? ids.map((id) => data.specific_effect_card_info?.[id]) : [];
      const spell = forms.find((f) => f?.specific_effect_type === 3 && data.specific_effect_type_names?.[3] === "激奏");
      const accelerate = spell && { cost: spell.cost, skill: ability(spell.skill_text), type: "spell" };
      result.push({
        id: c.card_id,
        name: c.name,
        cost: c.cost,
        atk: c.atk,
        life: c.life,
        class: c.class,
        type: { 1: "follower", 2: "amulet", 3: "amulet", 4: "spell" }[c.type],
        token: Boolean(c.is_token),
        accelerate,
        skill,
        evoSkill: evoSkill !== skill ? evoSkill : "",
        image: hash(c.card_image_hash),
        evo: hash(e?.card_image_hash)
      });
    };
    for (const item of Object.values(payload?.data?.card_details || {})) {
      add(item.common, item.evo);
      add(item.common?.starter_card, item.evo?.starter_card);
    }
    if (!result.length) throw Error("官方卡包数据格式不可识别");
    return result;
  }
  function packId(cardId) {
    const prefix = Math.floor(cardId / 1e5);
    return prefix >= 100 && prefix < 200 ? 9900 + prefix : null;
  }
  function requestPack(setId, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(signal.reason);
      const fail = () => reject(Error(`无法读取简中卡包 ${setId}`));
      const request = GM_xmlhttpRequest({
        method: "GET",
        anonymous: true,
        url: `${OFFICIAL}/web/CardSet/cardList?card_set_id=${setId}`,
        headers: { Lang: "chs", Accept: "application/json" },
        timeout: 15e3,
        onload(response) {
          if (response.status !== 200) return fail();
          try {
            resolve(compactSet(JSON.parse(response.responseText)));
          } catch (e) {
            reject(e);
          }
        },
        onerror: fail,
        ontimeout: fail,
        onabort: fail
      });
      signal.addEventListener("abort", () => request?.abort(), { once: true });
    });
  }
  function cacheRead(key) {
    try {
      const saved = GM_getValue(key, null);
      if (Array.isArray(saved?.cards) && saved.cards.length) return saved;
    } catch {
    }
    return null;
  }
  async function loadCatalog(replay, catalog, onChange, signal, force = false) {
    const key = (id) => "svwb:chs:v2:" + id;
    const ids = new Set(replay.names.values());
    const packs = new Set([...ids].map(packId).filter(Boolean));
    const add = (items) => {
      for (const c of items) {
        if (!c?.id || !c.name) continue;
        if (!c.type && c.name.startsWith("结晶：")) c.type = "amulet";
        catalog.set(c.id, c);
      }
    };
    const queue = [];
    for (const id of packs) {
      const cached = cacheRead(key(id));
      const fallback = cached || cacheRead("svwb:chs:v1:" + id);
      if (fallback) add(fallback.cards);
      if (force || !cached || Date.now() - cached.time >= CACHE_AGE) queue.push(id);
    }
    const worker = async () => {
      while (!signal.aborted && queue.length) {
        const id = queue.shift();
        try {
          const cards = await requestPack(id, signal);
          if (signal.aborted) return;
          add(cards);
          try {
            GM_setValue(key(id), { time: Date.now(), cards });
          } catch {
          }
          onChange(false);
        } catch (error) {
          if (!signal.aborted) console.warn("[SV Replay]", error.message);
        }
      }
    };
    if (queue.length) {
      onChange(false);
      await Promise.all([worker(), worker(), worker()]);
    }
    if (!signal.aborted) onChange(true);
  }
  async function fetchGame(id, signal) {
    const response = await fetch(`https://api.sv-ai-arena.dev/api/games/${id}/spectate`, {
      credentials: "omit",
      signal
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (data?.error === "replay_incompatible_rules_version") throw Error("网站当前不支持这个规则版本的回放。");
      if (response.status === 401 || response.status === 403) throw Error("这场对局未开放公开观战，请查看原版页面。");
      throw Error(`读取公开回放失败 (HTTP ${response.status})`);
    }
    const game = await response.json();
    if (game.gameId?.toLowerCase() !== id.toLowerCase()) throw Error("回放与当前对局不匹配。");
    return game;
  }

  // src/board.js
  var range = (n) => Array.from({ length: clamp(n, 0, 30) }, (_, i) => i);
  var evolved = (c) => c.isSuperEvolved ? "超进化" : c.isEvolved ? "进化" : "";
  var displayName = (card, meta) => meta?.name || card.name || "#" + card.cardId;
  function art(card, meta, priority = "auto") {
    const src = imageUrl(meta, evolved(card));
    return html`<span class="art">
    <span class="placeholder">${icon("logo", 30)}</span>
    ${src && html`<img alt="" referrerpolicy="no-referrer" draggable="false" decoding="async"
      fetchpriority="${priority}" src="${src}" data-id="${meta.artId ?? meta.id}">`}
  </span>`;
  }
  function cardFlags(c) {
    const flags = keywords(c);
    if (c.countdown != null) flags.unshift(`吟唱 ${c.countdown}`);
    if (c.stackCount != null) flags.unshift(`堆叠 ${c.stackCount}`);
    if (c.cantAttack) flags.push("无法攻击");
    if (c.actedThisTurn) flags.push("已启动");
    if (c.boosts) flags.push("增幅 " + c.boosts);
    if (c.x) flags.push("X=" + c.x);
    if (c.fused) flags.push(c.fusedThisTurn ? "本回合融合" : "已融合");
    if (c.atkMod || c.defMod) flags.push(`${signed(c.atkMod || 0)}/${signed(c.defMod || 0)}`);
    return flags;
  }
  function piece(view, card, seat, zone, index) {
    const { step, catalog } = view;
    const meta = cardMeta(catalog, card);
    const hand = zone === "hand";
    const name = displayName(card, meta);
    const flags = cardFlags(card);
    const diff = step.changes[seat][zone];
    const before = view.comparing;
    const wasSource = before && !view.targets.links.length && !view.targets.highlights.length && view.targets.source === card;
    const wasTarget = before && view.targets.links.some((link) => link.to.before === card);
    const willLeave = before && diff.left.includes(card) && !diff.unconfirmed?.has(card);
    const prev = before ? card : diff.previous.get(index);
    const stats = !hand && card.attack != null && card.defense != null;
    const fresh = !prev && step.prev && !diff.unconfirmed?.has(card);
    const state = evolved(card);
    const maxLoss = stats && prev && prev.maxDefense > card.maxDefense ? prev.maxDefense - card.maxDefense : 0;
    const damage = !maxLoss && stats && prev && prev.defense > card.defense ? prev.defense - card.defense : 0;
    const source = !before && !hand && view.targets?.origin?.after === card;
    const label = [name, hand ? `费用 ${card.cost}` : "", state, stats && `${card.attack}/${card.defense}`, ...flags].filter(Boolean).join(" · ");
    const classes = [
      wasSource && "focus-source",
      wasTarget && "focus-target",
      willLeave && "leaving",
      "piece",
      hand ? "in-hand" : "on-field",
      fresh && "fresh",
      source && "source",
      state && (card.isSuperEvolved ? "super" : "evolved"),
      damage && "hurt",
      card.attacksThisTurn > 0 && "attacked",
      card.type === "amulet" && "amulet"
    ].filter(Boolean).join(" ");
    return html`<button type="button" class="${classes}" data-show="${seat}:${zone}:${index}"
      data-id="${card.cardId}" aria-label="${label}">
    ${art(card, meta, hand ? "auto" : "high")}
    ${hand && card.cost != null && html`<span class="cost ${meta && card.cost < meta.cost ? "reduced" : ""}">${card.cost}</span>`}
    ${!hand && state && html`<span class="evo-tag">${icon(card.isSuperEvolved ? "super" : "evolve", 13)}${state}</span>`}
    ${!hand && card.type === "amulet" && html`<span class="amulet-tag">护符</span>`}
    ${!hand && card.attacksThisTurn > 0 && html`<span class="used">${icon("attack", 14)}${card.attacksThisTurn > 1 ? card.attacksThisTurn : ""}</span>`}
    ${fresh && html`<span class="new-tag">${hand ? "入手" : "入场"}</span>`}
    ${willLeave && html`<span class="gone">${hand ? "离手" : "离场"}</span>`}
    ${maxLoss ? html`<span class="limit-loss" title="生命上限 ${prev.maxDefense} → ${card.maxDefense}">上限 −${maxLoss}</span>` : ""}
    ${damage ? html`<span class="loss">−${damage}</span>` : ""}
    <span class="piece-info">
      ${hand && (card.boosts || card.x || card.fused) ? html`<span class="boost">${card.boosts ? html`增<span>幅</span> ${card.boosts}` : card.x ? "X=" + card.x : "融合"}</span>` : ""}
      ${!hand && flags.length ? html`<span class="keywords">${flags.join(" · ")}</span>` : ""}
      <span class="card-name">${name}</span>
    </span>
    ${stats && html`<span class="atk ${prev && prev.attack < card.attack ? "rise" : ""}">${card.attack}</span>
      <span class="def ${card.defense < card.maxDefense ? "wounded" : ""}">${card.defense}</span>`}
  </button>`;
  }
  function handZone(view, seat) {
    const frame = view.displayFrame;
    const side = SIDES[seat];
    const count = frame[side].handCount ?? frame[side + "Hand"].length;
    const visible = !view.hidden && frame[side + "Hand"].length > 0;
    return html`<div class="zone hand" style="--count:${clamp(count, 1, 12)}" aria-label="${SEATS[seat]}手牌">
    ${count ? range(count).map((i) => {
      const c = visible && frame[side + "Hand"][i];
      return c ? piece(view, c, seat, "hand", i) : html`<span class="back" aria-label="未显示的手牌">${icon("logo", 25)}</span>`;
    }) : html`<span class="empty-hand">暂无手牌</span>`}
  </div>`;
  }
  function fieldZone(view, seat) {
    const board = view.displayFrame[SIDES[seat]].board;
    const start = Math.floor((5 - board.length) / 2);
    return html`<div class="zone field" aria-label="${SEATS[seat]}场上 ${board.length} 张">
    ${range(Math.max(5, board.length)).map((i) => {
      const index = i - Math.max(0, start);
      const c = board[index];
      return c ? piece(view, c, seat, "board", index) : html`<span class="slot" aria-hidden="true">${icon("start", 18)}</span>`;
    })}
  </div>`;
  }
  function crestLabel(c, translate) {
    const name = translate(c.name).replace(/^信仰：/, "");
    return [
      name,
      c.countdown != null ? `吟唱 ${c.countdown}` : "",
      c.faith || c.name?.startsWith("信仰") ? `信仰 ${c.faith || 0}` : "",
      c.stage ? "阶段 " + c.stage : ""
    ].filter(Boolean).join(" · ");
  }
  function playerPlate(view, seat) {
    const { step, replay, translate } = view;
    const side = SIDES[seat], p = view.displayFrame[side];
    const delta2 = view.comparing ? 0 : step.changes[seat].life;
    const limit = step.changes[seat].lifeLimit;
    const name = p.agentName || replay.game[side + "AgentName"];
    const active = activeSeat(view.displayFrame) === seat;
    const label = opening(view.displayFrame) ? "换牌中" : "行动中";
    const hp = clamp(100 * p.life / (p.maxLife || 20), 0, 100);
    return html`<button type="button" class="player ${view.comparing && view.targets.leader === seat ? "focus-target" : ""}" data-player="${seat}" aria-label="查看${SEATS[seat]}状态 · ${name}">
    <span class="identity">
      <span class="seat-mark">${SEATS[seat]}</span>
      ${active && html`<span class="active"><i></i>${label}</span>`}
      <span class="agent" title="${name}">${name}</span>
    </span>
    <span class="vitals">
      <span class="life ${delta2 < 0 && !limit ? "damaged" : ""}">
        ${icon("hp", 20)}<b>${p.life}</b><span>/ ${p.maxLife}</span>
        ${delta2 ? html`<strong class="${limit ? "limit-change" : delta2 > 0 ? "heal" : "hit"}">${signed(delta2)}</strong>` : ""}
      </span>
      <span class="bar"><i style="width:${hp}%"></i></span>
    </span>
    <span class="pp">
      <span class="stat-label">PP</span> <b>${p.pp}</b><span>/ ${p.maxPp}</span>
      ${p.canUseExtraPp && html`<strong class="extra" title="可使用额外 PP">+1</strong>`}
      <span class="pips">${range(Math.max(10, p.maxPp)).map((k) => html`<i class="${k < p.pp ? "filled" : k < p.maxPp ? "spent" : ""}"></i>`)}</span>
    </span>
    <span class="evolution">
      ${["ep", "sep"].map((k) => html`<span class="${k}"><span class="stat-label">${k.toUpperCase()}</span>
        <b>${p[k]}</b>${range(Math.max(2, p[k])).map((i) => html`<i class="${i < p[k] ? "filled" : ""}"></i>`)}</span>`)}
    </span>
    <span class="counts">
      ${[["hand", "手牌", p.handCount], ["deck", "牌组", p.deckCount], ["grave", "墓场", p.graveyardCount]].map(
      ([symbol, title, value]) => html`<span data-pile="${symbol}" title="${title}">${icon(symbol, 15)}<small>${title}</small><span class="pile-count">${value}</span></span>`
    )}
    </span>
    <span class="effects">
      ${p.showRally && html`<span>协作 ${p.rally}</span>`}
      ${p.crests.length ? html`<span title="${p.crests.map((c) => crestLabel(c, translate)).join("\n")}">纹章 ${p.crests.length}</span>` : ""}
      ${p.combo > 0 && html`<span>连击 ${p.combo}</span>`}
      ${icon("info", 14)}
    </span>
  </button>`;
  }
  function playerSide(view, seat, top) {
    const mulligan = opening(view.displayFrame);
    const active = activeSeat(view.displayFrame) === seat;
    return html`<section class="side seat-${seat} ${top ? "top" : "bottom"} ${active ? "turn" : ""}" data-seat="${seat}">
    ${playerPlate(view, seat)}
    <div class="zones">
      ${handZone(view, seat)}
      ${!mulligan && fieldZone(view, seat)}
    </div>
  </section>`;
  }
  function battle(view) {
    const { step, replay, action, flipped } = view;
    const end = !view.comparing && !replay.live && step.index === replay.last && (replay.game.status === "finished" || replay.game.isAborted);
    const origin = view.targets?.origin;
    const card = origin?.before || origin?.after || { cardId: replay.names.get(action.source) };
    const source = !(view.hidden && action.kind === "fuse") && (cardMeta(view.catalog, action.amulet ? { ...card, type: "amulet" } : card) || action.accelerate && card.cardId && { id: card.cardId, name: view.translate(action.source) });
    const desc = [view.hidden ? action.text : step.desc, action.detail].filter(Boolean).join("\n");
    const overflow = step.changes.findIndex((c) => c.overflow);
    const inferred = origin?.inferred && !(view.hidden && origin.zone === "hand") || action.kind !== "swap" && step.changes.some((c) => c.board.ambiguous.size || !view.hidden && c.hand.ambiguous.size);
    const note = overflow >= 0 ? SEATS[overflow] + "爆牌·推断" : inferred && !view.targets.links.some((l) => l.inferred) && !view.targets.highlights.length ? "位置推断" : "";
    return html`${playerSide(view, flipped ? 0 : 1, true)}
    <div class="ribbon seat-${step.seat ?? "none"}" title="${desc}">
      <span class="line"></span>
      ${view.comparing && html`<strong class="before-tag">操作前</strong>`}
      ${end && html`<strong class="result">${icon("crown", 18)}${outcome(replay.game)}</strong>`}
      ${!end && step.seat != null && html`<span class="actor">${SEATS[step.seat]}</span>`}
      ${source ? html`<button type="button" class="source-art" data-show="${action.accelerate ? "accelerate" : "meta"}:${source.id}" aria-label="查看${action.accelerate ? "激奏 · " : ""}${source.name}">${art({}, source)}</button>` : html`<span class="cast-icon">${icon(action.kind === "play" ? "card" : action.kind)}</span>`}
      ${note && html`<span class="inference-note">${note}</span>`}
      <span class="ribbon-text">${action.text}</span>
      ${!view.comparing && step.changes.map((c, i) => c.life ? html`<span class="life-change ${c.lifeLimit ? "limit-change" : c.life < 0 ? "hit" : "heal"}">${SEATS[i]} ${icon("hp", 12)} ${signed(c.life)}</span>` : "")}
      <span class="line"></span>
    </div>
    ${playerSide(view, flipped ? 1 : 0, false)}`;
  }
  function cardDetail(view, key) {
    const [seat, zone, index] = key.split(":");
    const side = SIDES[seat];
    const frame = view.displayFrame;
    if (zone === "hand" && view.hidden) return "";
    const accelerate = seat === "accelerate";
    const card = seat === "meta" || accelerate ? { cardId: Number(zone), name: accelerate ? view.action?.source : "" } : zone === "hand" ? frame[side + "Hand"][index] : frame[side]?.board[index];
    if (!card) return "";
    const meta = cardMeta(view.catalog, card);
    const name = displayName(card, meta);
    const state = evolved(card);
    const skill = accelerate ? meta?.accelerate?.skill : state && meta?.evoSkill || meta?.skill;
    const flags = cardFlags(card);
    if (card.playedThisTurn) flags.push("本回合使用");
    if (card.attacksThisTurn) flags.push("已攻击 " + card.attacksThisTurn + " 次");
    return html`<article class="card-detail">
    <div class="full-art">${art(card, meta)}</div>
    <div class="detail-text">
      <div class="eyebrow">${accelerate ? "激奏 · 法术" : TYPE[card.type || meta?.type] || "卡牌"}${meta && meta.id !== card.cardId ? ` · 回放 #${card.cardId} · 结晶 #${meta.id}` : `${meta?.token ? " · 衍生牌" : ""} · #${card.cardId}`}</div>
      <h2>${name}</h2>
      ${card.name && name !== card.name && html`<div class="jp">${card.name}</div>`}
      <div class="traits">
        ${state && html`<b>${state}</b>`}
        ${card.cost != null && html`<span>当前费用 ${card.cost}</span>`}
        ${card.attack != null && html`<span>攻击 ${card.attack}</span><span>生命 ${card.defense} / ${card.maxDefense}</span>`}
        ${flags.map((flag) => html`<span>${flag}</span>`)}
      </div>
      ${!accelerate && meta && html`<p class="base">原始费用 ${meta.cost}${meta.type === "follower" ? ` · 基础攻防 ${meta.atk}/${meta.life}` : ""}</p>`}
      ${meta?.artId && html`<p class="base">结晶形态沿用原卡图</p>`}
      ${accelerate && html`<p class="base">${meta?.accelerate?.cost != null ? `激奏费用 ${meta.accelerate.cost} PP` : `本步 PP 净变化 ${signed(view.step.changes[view.step.seat].pp)}`}</p>`}
      ${skill && html`<p class="ability">${skill}</p>`}
      ${accelerate && !skill && html`<p class="base">未取得可核实的激奏能力。</p>`}
      ${!accelerate && zone === "hand" && meta?.accelerate?.skill && html`<p class="ability">【激奏 ${meta.accelerate.cost}】${meta.accelerate.skill}</p>`}
      ${meta && !meta.token && html`<a class="official" href="https://shadowverse-wb.com/chs/deck/cardslist/card/?card_id=${meta.id}"
        target="_blank" rel="noopener noreferrer">在官方卡库中查看 ${icon("link", 14)}</a>`}
      ${!meta && html`<p class="base">暂无官方简中资料，以上为回放记录。</p>`}
    </div>
  </article>`;
  }
  function playerDetail(view, seat) {
    const side = SIDES[seat], player = view.displayFrame[side];
    const rating = view.replay.game[side + "AgentRating"];
    const details = [
      ["生命", `${player.life}/${player.maxLife}`],
      ["PP", `${player.pp}/${player.maxPp}`],
      ["可用 PP", player.availablePp],
      ["进化点", player.ep],
      ["超进化点", player.sep],
      ["手牌", player.handCount],
      ["牌组", player.deckCount],
      ["墓场", player.graveyardCount],
      ["消失", player.banishedCount],
      ["协作", player.rally],
      ["连击", player.combo],
      ["己方回合", player.turnCount]
    ];
    const countIds = (ids) => {
      const counts = /* @__PURE__ */ new Map();
      for (const id of list(ids)) counts.set(id, (counts.get(id) || 0) + 1);
      return [...counts].map(([id, n]) => html`<span>${view.catalog.get(id)?.name || "#" + id} ×${n}</span>`);
    };
    return html`<article class="profile seat-${seat}">
    <div class="eyebrow">${SEATS[seat]} · 玩家状态</div>
    <h2>${player.agentName}</h2>
    ${rating != null && html`<p class="base">对战评分 ${rating}${view.replay.game[side + "AgentProvisional"] ? "（暂定）" : ""}</p>`}
    <dl>${details.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v ?? "—"}</dd></div>`)}</dl>
    <h3>纹章</h3>
    <div class="traits">${player.crests.length ? player.crests.map((c) => html`<span>${crestLabel(c, view.translate)}</span>`) : "暂无纹章"}</div>
    ${player.destroyedFollowerCardIds?.length ? html`<h3>被破坏的卡牌</h3><div class="traits">${countIds(player.destroyedFollowerCardIds)}</div>` : ""}
    ${player.artifactKindCardIds?.length ? html`<h3>创造物种类</h3><div class="traits">${countIds(player.artifactKindCardIds)}</div>` : ""}
  </article>`;
  }

  // src/effects.js
  function boardRule(line, from) {
    const jp = line.match(/(相手|自分)の場の(フォロワー|アミュレット|カード)(?:から|の中から|の)?ランダム\s*(\d+)\s*枚/);
    const cn = line.match(/(选择)?(对手|自己)的战场上的(随机)?(\d+)[个张]([^，。；]{0,22}?)(随从|护符|卡牌)/);
    if (!jp && !(cn && (cn[1] || cn[3]))) return;
    const enemy = jp ? jp[1] === "相手" : cn[2] === "对手";
    const object = jp ? jp[2] : cn[6];
    const kind = jp || cn[3] ? "random" : "effect";
    const type = /随从|フォロワー/.test(object) ? "follower" : /护符|アミュレット/.test(object) ? "amulet" : void 0;
    const damage = line.match(/(\d+|X)点伤害|(\d+|X)ダメージ/);
    return {
      from,
      seat: enemy ? 1 - from.seat : from.seat,
      zone: "board",
      kind,
      type,
      count: Number(jp ? jp[3] : cn[4]),
      ward: cn?.[5].includes("【守护】"),
      damage: Boolean(damage),
      remove: /破坏|破壊|消失|消滅|返回手牌/.test(line)
    };
  }
  function handRule(line, from) {
    const m = line.match(/选择自己的(?:手牌中的(\d+)张|(\d+)张手牌)|自己的手牌中[^。]*?随机(\d+)张/);
    if (!m) return;
    return {
      from,
      seat: from.seat,
      zone: "hand",
      kind: m[3] ? "random" : "effect",
      count: Number(m[1] || m[2] || m[3]),
      remove: /舍弃|消失|返回牌组/.test(line),
      discard: line.includes("舍弃")
    };
  }
  function activeLines(meta, action, origin, step) {
    const lines = (meta?.skill || "").split("\n");
    const modes = new Set([...action.raw?.matchAll(/モード\s*(\d+)/g) || []].map((m) => m[1]));
    const all = meta?.skill?.match(/若自己的战场上的卡牌的张数为(\d+)张或以上，则改为发动所有能力/);
    const allModes = action.kind === "play" && all && step.prev[SIDES[step.seat]].board.length >= Number(all[1]);
    const evolved2 = action.kind === "evolve" || action.kind === "super" || action.kind === "play" && (origin.after?.isEvolved || origin.after?.isSuperEvolved);
    const active = lines.filter((line) => {
      const option = line.match(/^（(\d+)）/);
      if (option) return allModes || modes.has(option[1]);
      if (line.startsWith("【进化时】") || line.startsWith("本随从进化时")) return evolved2;
      if (line.startsWith("【超进化时】")) return action.kind === "super";
      if (/^(费用\d+)?【启动】/.test(line)) return action.kind === "act";
      if (action.kind !== "play") return false;
      if (line.startsWith("【爆能强化")) return step.desc.includes("エンハンス");
      if (/^(【入场曲】|本(?:随从|护符)进入战场时)/.test(line)) return true;
      return meta?.type === "spell" && !/^【(?:谢幕曲|魔力增幅时)】/.test(line);
    });
    if (active.some((line) => line.includes("发动与【入场曲】相同的能力"))) {
      active.push(...lines.filter((line) => line.startsWith("【入场曲】")));
    }
    return active;
  }
  function effectRules(step, action, catalog, origin, cards) {
    const rules = [];
    const add = (line, from) => {
      const extra = step.hitLeaderLastTurn && line.match(/若自己的随从在自己的上一回合中攻击过主战者，则改为发动(\d+)次/);
      for (const sentence of line.split(/[。；]/)) {
        const board = boardRule(sentence, from);
        const hand = handRule(sentence, from);
        if (board) {
          const times = sentence.match(/发动(\d+)次「/);
          if (times && board.kind === "random") board.count *= Number(extra && extra[1] || times[1]);
          rules.push(board);
        }
        if (hand) rules.push(hand);
      }
    };
    const { seat } = step;
    const arrivals = step.changes[seat].board.arrived;
    const artifacts = step.frame[SIDES[seat]].artifactKindCardIds;
    const newArtifact = arrivals.some((c) => artifacts?.includes(c.cardId));
    if (origin) {
      const meta = cardMeta(catalog, action.amulet ? origin.after : origin.before || origin.after);
      const source = action.accelerate ? meta?.accelerate : meta;
      if (action.raw) add(action.raw, origin);
      for (const line of activeLines(source, action, origin, step)) add(line, origin);
    }
    const entrants = arrivals.map((after) => after === origin?.after ? origin : { seat, zone: "board", after });
    for (const p of [...cards[seat].board, ...entrants]) {
      const meta = cardMeta(catalog, p.before || p.after);
      if (!meta?.skill) continue;
      const stage = step.endStages?.get(p.before);
      const sequence = stage && meta.skill.includes("自己的回合结束时，按顺序发动以下1个能力");
      for (const line of meta.skill.split("\n")) {
        if (sequence && line.startsWith(`（${stage}）`)) add(line, p);
        if (line.startsWith("自己的主战者回复时，若为自己的回合") && step.prev.turnCount % 2 === seat && step.changes[seat].life > 0 && !step.endStages) add(line, p);
        if (step.endStages) continue;
        if (action.kind === "act" && origin.before?.type === "amulet" && line.startsWith("自己【启动】护符时") || newArtifact && line.startsWith("自己的创造物·随从进入战场时") || !p.before && p !== origin && /^本(?:随从|护符)进入战场时/.test(line)) add(line, p);
      }
    }
    return rules;
  }

  // src/compare.js
  var zoneCards = (frame, seat, zone) => zone === "hand" ? frame[SIDES[seat] + "Hand"] : frame[SIDES[seat]].board;
  function positions(step, seat, zone) {
    const { previous, ambiguous } = step.changes[seat][zone];
    const survivors = /* @__PURE__ */ new Map();
    for (const [i, old] of previous) survivors.set(old, zoneCards(step.frame, seat, zone)[i]);
    return zoneCards(step.prev, seat, zone).map((before) => ({ seat, zone, before, after: survivors.get(before), inferred: ambiguous.has(before) }));
  }
  function findSource(step, action, cards, catalog) {
    const fromHand = action.kind === "play";
    const fusion = action.kind === "fuse";
    const zone = fromHand || fusion ? "hand" : "board";
    const candidates = cards[step.seat][zone].filter((p) => matches(p.before, action.origin || { name: action.source }, catalog));
    const changed2 = candidates.filter(({ before: a, after: b }) => {
      if (fromHand) return !b;
      if (fusion) return b?.fusedThisTurn && !a.fusedThisTurn;
      if (!b) return false;
      if (action.kind === "attack") return b.attacksThisTurn > a.attacksThisTurn;
      if (action.kind === "act") return b.actedThisTurn && !a.actedThisTurn;
      return b.isEvolved !== a.isEvolved || b.isSuperEvolved !== a.isSuperEvolved;
    });
    const gone = candidates.filter((p) => !p.after);
    const fallback = fusion ? candidates.filter((p) => p.after) : gone;
    let viable = changed2.length ? changed2 : fallback.length ? fallback : candidates;
    if (fromHand && viable.length > 1) {
      const materials = action.refs.filter((r) => r.exit && !r.enemy && (r.cost != null || r.attack != null));
      const spent = cards[step.seat].hand.filter((p) => !p.after);
      const allowed = viable.filter((p) => materials.every((ref) => spent.some((other) => other !== p && matches(other.before, ref, catalog))));
      if (allowed.length) viable = allowed;
    }
    const source = viable[0];
    if (viable.length > 1) source.inferred = true;
    if (!fromHand) return source;
    const board = step.changes[step.seat].board;
    const fresh = action.accelerate ? [] : board.arrived.filter((c) => c.name === action.source);
    const stacks = !action.accelerate && !fresh.length ? cards[step.seat].board.filter((p) => p.before.type === "amulet" && p.before.name === action.source && p.before.stackCount != null && p.after?.stackCount > p.before.stackCount) : [];
    const marked = fresh.filter((c) => c.playedThisTurn);
    const arrivals = marked.length ? marked : fresh;
    return {
      seat: step.seat,
      zone,
      before: source?.before,
      after: arrivals[0] || stacks[0]?.after,
      action: true,
      stacked: !!stacks.length,
      inferred: source?.inferred || arrivals.length > 1 || stacks.length > 1
    };
  }
  function changed({ before, after }) {
    return !after || [
      "attack",
      "defense",
      "maxDefense",
      "keywords",
      "countdown",
      "stackCount",
      "cost",
      "atkMod",
      "defMod",
      "boosts",
      "type",
      "isEvolved",
      "isSuperEvolved"
    ].some((k) => after[k] !== before[k]);
  }
  function namedTargets(refs, seat, cards, origin, catalog) {
    const groups = /* @__PURE__ */ new Map();
    for (const ref of refs) {
      const key = JSON.stringify(ref);
      if (!groups.has(key)) groups.set(key, { ref, count: 0 });
      groups.get(key).count++;
    }
    const result = [];
    const specificity = (group) => Number(group.ref.attack != null || group.ref.countdown != null || group.ref.cost != null);
    for (const { ref, count } of [...groups.values()].sort((a, b) => specificity(b) - specificity(a))) {
      const owner = ref.enemy ? 1 - seat : seat;
      if (ref.zone === "leader") {
        result.push({ seat: owner, zone: "leader" });
        continue;
      }
      const all = cards[owner][ref.zone].filter((p) => p.before !== origin?.before && matches(p.before, ref, catalog) && !result.includes(p) && (!ref.exit || !p.after));
      const affected2 = all.filter(changed);
      const candidates = affected2.length >= count ? affected2 : all;
      for (const p of candidates.slice(0, count)) {
        if (candidates.length > count) p.inferred = true;
        if (ref.exit) p.exit = ref.exit;
        result.push(p);
      }
    }
    return result;
  }
  function affected(p, rule) {
    const { before, after } = p;
    if (rule.type && before.type !== rule.type) return false;
    if (rule.ward && !before.keywords?.includes("守護")) return false;
    if (rule.damage) {
      if (!after) return true;
      return after.defense < before.defense || before.keywords?.includes("バリア") && !after.keywords?.includes("バリア");
    }
    if (rule.remove) return !after || after.type !== before.type;
    return changed(p);
  }
  function addEffects(step, action, catalog, origin, cards, links, highlights) {
    const groups = [];
    for (const rule of effectRules(step, action, catalog, origin, cards)) {
      const { from, seat, zone, kind, count } = rule;
      if (kind === "effect" && action.refs?.some((ref) => ref.zone === zone && (ref.enemy ? 1 - step.seat : step.seat) === seat)) continue;
      const options = cards[seat][zone].filter((p) => p.before !== from.before && !(origin?.action && p.before === origin.before) && affected(p, rule));
      if (!options.length) continue;
      let group = groups.find((g) => g.kind === kind && g.options.length === options.length && options.every((p, i) => g.options[i] === p));
      if (!group) {
        group = { kind, options, sources: /* @__PURE__ */ new Map(), discard: rule.discard };
        groups.push(group);
      } else if (!rule.discard) group.discard = false;
      group.sources.set(from, Math.max(count, group.sources.get(from) || 0));
    }
    const pending = /* @__PURE__ */ new Map(), triggers = /* @__PURE__ */ new Set();
    for (const { kind, options, sources, discard } of groups) {
      const capacity = [...sources.values()].reduce((n, count) => n + count, 0);
      if (options.length > capacity) continue;
      const [from] = sources.keys();
      if (kind === "random" && [...sources.keys()].every((p) => !p.before && p.after && !p.action)) {
        for (const p of sources.keys()) triggers.add(p.after);
      }
      const side = SIDES[options[0].seat];
      const spent = discard && sources.size === 1 && options.length === capacity && step.frame[side].graveyardCount - step.prev[side].graveyardCount >= capacity && step.frame[side].banishedCount - step.prev[side].banishedCount === 0;
      for (const to of options) {
        if (links.some((link) => link.to === to)) continue;
        if (spent && !to.after) Object.assign(to, { exit: "discard", inferred: true });
        const other = pending.get(to);
        if (sources.size > 1 || other === null || other && other.from !== from) pending.set(to, null);
        else pending.set(to, { from, to, kind, inferred: true });
      }
    }
    for (const [to, link] of pending) {
      if (link) links.push(link);
      else highlights.push(to);
    }
    return triggers;
  }
  function compareTargets(step, action, catalog = /* @__PURE__ */ new Map()) {
    const { prev, seat } = step;
    const links = [], highlights = [];
    if (!prev || ![0, 1].includes(seat) || !action.source && !step.endStages) return { links, highlights };
    const cards = SIDES.map((_, i) => ({ board: positions(step, i, "board"), hand: positions(step, i, "hand") }));
    const origin = action.source ? findSource(step, action, cards, catalog) : void 0;
    const targets = namedTargets(action.refs || [], seat, cards, origin, catalog);
    if (origin) {
      if (action.discardCount && !action.refs.some((r) => r.exit === "discard")) {
        const spent = cards[seat].hand.filter((p) => !p.after && p.before !== origin.before && !targets.includes(p));
        if (spent.length === action.discardCount) {
          for (const p of spent) targets.push(Object.assign(p, { exit: "discard", inferred: true }));
        }
      }
      const kind = action.kind === "attack" ? "attack" : "effect";
      for (const to of targets) {
        const link = action.kind === "fuse" ? { from: to, to: origin, kind } : { from: origin, to, kind };
        if (origin.inferred || to.inferred) link.inferred = true;
        links.push(link);
      }
    }
    const triggers = (origin || step.endStages) && action.kind !== "attack" ? addEffects(step, action, catalog, origin, cards, links, highlights) : /* @__PURE__ */ new Set();
    return {
      origin,
      links,
      highlights,
      triggers,
      source: origin?.before,
      target: targets.find((t) => t.zone === "board")?.before,
      leader: targets.find((t) => t.zone === "leader")?.seat
    };
  }

  // src/arrows.js
  function departed(view, p) {
    const { seat, zone, before } = p;
    const side = view.table.querySelector(`[data-seat="${seat}"]`);
    const marker = document.createElement("span");
    marker.className = "departed";
    const owner = SIDES[seat];
    const board = zone === "board";
    const prev = board ? view.step.prev[owner].board : view.step.prev[owner + "Hand"];
    const current = board ? view.step.frame[owner].board : view.step.frame[owner + "Hand"];
    const index = prev.indexOf(before);
    const similar = prev.some((c) => c !== before && c.cardId === before.cardId) || current.some((c) => c.cardId === before.cardId);
    const name = cardMeta(view.catalog, before)?.name || view.translate(before.name);
    const label = board ? "离场" : "离手";
    const stats = before.attack != null && before.defense != null ? `${before.attack} / ${before.defense}` : before.countdown != null ? `吟唱 ${before.countdown}` : "";
    const where = `${board ? "战场" : "手牌"}原第 ${index + 1} 张${p.inferred ? "（推断）" : ""}`;
    marker.title = [label, name, stats, where].filter(Boolean).join(" · ");
    marker.dataset.from = `${seat}:${zone}:${index}`;
    marker.innerHTML = html`<b>${label}${similar && html`<em>·原${index + 1}</em>`}</b>
    <span>${name}</span>${stats && html`<small>${stats}</small>`}`;
    if (board) {
      const slot = index + Math.floor((5 - prev.length) / 2);
      const slots = [...side.querySelector(".field").children];
      const distance = (el) => Math.abs(slots.indexOf(el) - slot);
      const free = slots.filter((el) => el.classList.contains("slot") && !el.querySelector(".departed"));
      const vacant = free.sort((a, b) => distance(a) - distance(b))[0];
      if (vacant) {
        vacant.removeAttribute("aria-hidden");
        vacant.replaceChildren(marker);
        return marker;
      }
    }
    const hand = side.querySelector(".hand");
    hand.querySelector(".empty-hand")?.remove();
    hand.append(marker);
    hand.style.setProperty("--count", hand.childElementCount);
    return marker;
  }
  function endpoint(view, p) {
    const side = SIDES[p.seat];
    const player = view.table.querySelector(`[data-player="${p.seat}"]`);
    if (p.zone === "leader") return player.querySelector(".life");
    const card = view.comparing ? p.before : p.after;
    if (p.action && (!card || view.comparing && view.hidden)) {
      return view.table.querySelector(".source-art, .cast-icon");
    }
    if (!card) return !view.comparing && p.before ? departed(view, p) : null;
    const zone = p.action && !view.comparing ? "board" : p.zone;
    const cards = zone === "board" ? view.displayFrame[side].board : view.displayFrame[side + "Hand"];
    return view.table.querySelector(`[data-show="${p.seat}:${zone}:${cards.indexOf(card)}"]`);
  }
  var labels = { attack: "攻击", effect: "指定", random: "随机" };
  function attachArrows(view) {
    const { table, targets, hidden } = view;
    const nodes = /* @__PURE__ */ new Map(), routes = [];
    const resolve = (p) => {
      if (!nodes.has(p)) nodes.set(p, endpoint(view, p));
      return nodes.get(p);
    };
    let unresolved = false;
    for (const p of targets.highlights) {
      if (hidden && p.zone === "hand") continue;
      const target = resolve(p);
      if (!target) continue;
      target.classList.add("focus-target", "random-target");
      unresolved = true;
    }
    for (const link of targets.links) {
      if (hidden && (link.to.zone === "hand" || link.from.zone === "hand" && !link.from.action)) continue;
      const from = resolve(link.from);
      if (!from) {
        if (view.comparing && link.kind === "random") resolve(link.to)?.classList.add("focus-target", "random-target");
        continue;
      }
      const to = resolve(link.to);
      if (!to || from === to) continue;
      from.classList.add("focus-source");
      const target = to.closest(".player") || to;
      target.classList.add("focus-target", link.kind + "-target");
      routes.push({ from, to, kind: link.kind, inferred: link.inferred, link });
    }
    table.classList.toggle("aim", routes.length > 0);
    if (routes.length || unresolved) {
      const caption = table.querySelector(".ribbon");
      const badges = [...new Set(routes.map((r) => r.kind))].map((kind) => {
        const inferred = routes.some((r) => r.kind === kind && r.inferred);
        const discard = kind === "effect" && routes.filter((r) => r.kind === kind).every((r) => r.link.to.exit === "discard");
        const label = discard ? "弃置" : labels[kind];
        const title = !inferred ? labels[kind] + "目标来自回放记录" : kind === "random" ? "由能力和场面变化推断，不表示命中顺序或次数" : "根据场面变化推断，多个副本可行时取最靠左的一张";
        return html`<span class="link-label ${kind}-label" title="${title}">${label}${inferred ? "·推断" : ""}</span>`;
      });
      if (unresolved) badges.push(html`<span class="link-label random-label" title="多个来源可能同时生效，仅高亮受影响的牌"><span>目标推断·</span>来源不明</span>`);
      caption.querySelector(".ribbon-text").insertAdjacentHTML("beforebegin", html`<span class="link-labels">${badges}</span>`);
    }
    return routes;
  }
  function rect(el, bounds) {
    const r = el.getBoundingClientRect();
    const x = r.left - bounds.left, y = r.top - bounds.top;
    return {
      x: x + r.width / 2,
      y: y + r.height / 2,
      w: r.width,
      h: r.height,
      left: x,
      right: x + r.width,
      top: y,
      bottom: y + r.height
    };
  }
  function anchor(el, bounds, r = rect(el, bounds), hand = Boolean(el.closest(".hand"))) {
    const side = el.closest(".side");
    if (!side) return { ...r, cast: true };
    const dir = side.classList.contains("top") ? 1 : -1;
    const plate = rect(side.querySelector(".player"), bounds);
    const field = rect(side.querySelector(".field"), bounds);
    const mobile = plate.right > field.x;
    const leader = el.classList.contains("life");
    let gutter = mobile ? Math.min(bounds.width - 5, plate.right + 5) : (plate.right + field.left) / 2;
    if (hand) {
      const free = [...side.querySelectorAll(".field .slot")].filter((el2) => !el2.querySelector(".departed"));
      const lanes = [mobile ? 5 : gutter, bounds.width - 5, ...free.map((el2) => rect(el2, bounds).x)];
      gutter = lanes.sort((a, b) => Math.abs(a - r.x) - Math.abs(b - r.x))[0];
    }
    return { ...r, hand, leader, dir, gutter, plate, field };
  }
  function lane(a) {
    return a.hand || a.leader ? a.gutter : a.x;
  }
  function placeCaption(table, pairs, bounds) {
    const ribbon = table.querySelector(".ribbon");
    const occupied = [];
    const cast = pairs.some((p) => p.a.cast);
    for (const { a, b } of pairs) {
      if (!a.cast && !b.leader && a.dir === b.dir && (a.hand || b.hand)) continue;
      if (!a.cast) occupied.push(lane(a));
      occupied.push(lane(b));
    }
    const left = Math.min(bounds.width, ...occupied);
    const right = bounds.width - Math.max(0, ...occupied);
    const start = left >= right;
    let room = Math.max(left, right) - 13;
    let inset = 0, middle = bounds.height / 2;
    if (!cast && room < 165 && occupied.length > 1) {
      occupied.sort((a, b) => a - b);
      for (let i = 1; i < occupied.length; i++) {
        const space = occupied[i] - occupied[i - 1] - 22;
        if (space > room) {
          room = space;
          inset = occupied[i - 1] + 11;
        }
      }
      if (inset) middle += 11;
    }
    ribbon.style.marginLeft = inset + "px";
    ribbon.classList.toggle("stacked", Boolean(inset));
    ribbon.classList.toggle("on-right", !inset && !start);
    ribbon.classList.toggle("cast-left", cast && start);
    ribbon.classList.toggle("cast-right", cast && !start);
    ribbon.classList.toggle("brief", room < 330);
    ribbon.classList.toggle("tiny", room < 185);
    if (cast && room > 310) room -= Math.min(100, room - 310);
    ribbon.style.maxWidth = Math.max(room, 80) + "px";
    return middle;
  }
  function rounded(points) {
    let d = `M${points[0]}`;
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i];
      const turn = ([u, v]) => {
        const t = Math.min(0.49, 18 / (Math.hypot(u - x, v - y) || 1));
        return [x + (u - x) * t, y + (v - y) * t];
      };
      d += ` L${turn(points[i - 1])} Q${x},${y} ${turn(points[i + 1])}`;
    }
    return d + ` L${points.at(-1)}`;
  }
  function edge(a, dir = a.dir) {
    return [a.x, a.y + dir * (a.h / 2 - Math.min(5, a.h * 0.1))];
  }
  function toCenter(a, middle, direction) {
    if (a.cast) return [[a.x + direction * a.w * 0.48, middle]];
    if (a.leader) return [[Math.min(a.plate.right, a.right + 3), a.y], [a.gutter, a.y], [a.gutter, middle]];
    if (!a.hand) return [edge(a), [a.x, middle]];
    const gap = a.dir > 0 ? a.field.top : a.field.bottom;
    return [edge(a), [a.x, gap], [a.gutter, gap], [a.gutter, middle]];
  }
  function route2(a, b, middle) {
    if (!a.cast && !b.leader && a.dir === b.dir && (a.hand || b.hand)) {
      const gap = a.dir > 0 ? a.field.top : a.field.bottom;
      const start2 = edge(a, a.hand ? a.dir : -a.dir);
      const end2 = edge(b, b.hand ? b.dir : -b.dir);
      return [start2, [a.x, gap], [b.x, gap], end2];
    }
    const start = toCenter(a, middle, Math.sign(lane(b) - a.x));
    const end = toCenter(b, middle);
    return [...start, ...end.reverse()];
  }
  function shape(a, b, bounds, middle) {
    const points = route2(a, b, middle);
    const [x, y] = points[0], [u, v] = points.at(-1);
    const [s, t] = points.at(-2);
    const angle = Math.atan2(v - t, u - s);
    const size = clamp(Math.min(bounds.height / 570, bounds.width / 790), 0.7, 1.2);
    points[points.length - 1] = [u - 5 * size * Math.cos(angle), v - 5 * size * Math.sin(angle)];
    return { d: rounded(points), x, y, u, v, angle: angle * 180 / Math.PI, size };
  }
  function arrow({ a, b, kind, inferred }, bounds, middle) {
    const { d, x, y, u, v, angle, size } = shape(a, b, bounds, middle);
    const head = `translate(${u} ${v}) rotate(${angle}) scale(${size})`;
    return html`<g class="${kind}-path ${inferred ? "inferred" : ""}">
    <path class="outline" d="${d}"/><path class="beam" d="${d}"/>
    <circle cx="${x}" cy="${y}" r="${5 * size}"/>
    <path class="tip" d="M2 0 L-16 -9 L-12 0 L-16 9 Z" transform="${head}"/>
  </g>`;
  }
  function drawArrows(table, routes) {
    table.querySelector(".arrows")?.remove();
    if (!routes?.length) return;
    const bounds = table.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const pairs = routes.map(({ from, to, kind, inferred }) => ({ a: anchor(from, bounds), b: anchor(to, bounds), from, kind, inferred }));
    const middle = placeCaption(table, pairs, bounds);
    for (const pair of pairs) if (pair.a.cast) pair.a = anchor(pair.from, bounds);
    table.insertAdjacentHTML("beforeend", html`<svg class="arrows" aria-hidden="true">
    ${pairs.map((p) => arrow(p, bounds, middle))}
  </svg>`);
  }
  function stageArrows(view, before, run) {
    const { table, routes, plan } = view;
    if (!routes.length) return;
    const bounds = table.getBoundingClientRect();
    const middle = bounds.height / 2 + (table.querySelector(".ribbon.stacked") ? 11 : 0);
    const groups = table.querySelectorAll(".arrows g");
    const position = (el, p) => {
      const box = !p.action && p.before && before.cards.get(p.before);
      if (!box || plan.early.has(p.before)) return anchor(el, bounds);
      const x = box.x - bounds.left, y = box.y - bounds.top;
      return anchor(
        el,
        bounds,
        {
          x,
          y,
          w: box.w,
          h: box.h,
          left: x - box.w / 2,
          right: x + box.w / 2,
          top: y - box.h / 2,
          bottom: y + box.h / 2
        },
        p.zone === "hand"
      );
    };
    const shapes = routes.map(({ from, to, link }) => shape(position(from, link.from), position(to, link.to), bounds, middle));
    groups.forEach((group, i) => {
      const { d, x, y, u, v, angle, size } = shapes[i];
      const beam = group.querySelector(".beam");
      const tip = group.querySelector(".tip");
      const paths2 = group.querySelectorAll(".beam,.outline");
      const moving = beam.getAttribute("d") !== d;
      if (moving) {
        const hold = (el, style) => run(el, "aim-position", [style, style], plan.sort);
        for (const path of paths2) hold(path, { d: `path("${d}")` });
        hold(group.querySelector("circle"), { cx: x + "px", cy: y + "px" });
        hold(tip, { transform: `translate(${u}px, ${v}px) rotate(${angle}deg) scale(${size})` });
      }
      const delay = routes[i].kind === "random" ? plan.randomAim : plan.aim;
      if (!group.classList.contains("inferred")) {
        const length = beam.getTotalLength();
        for (const path of paths2) {
          run(path, "arrow", [
            { strokeDasharray: length, strokeDashoffset: length },
            { strokeDasharray: length, strokeDashoffset: 0 }
          ], 235, delay);
        }
      } else {
        run(beam, "arrow", [{ strokeDashoffset: 26 }, { strokeDashoffset: 0 }], 255, delay);
      }
      run(group, "reveal", [{ opacity: 0 }, { opacity: 1 }], 125, delay);
      run(tip, "tip", [{ opacity: 0 }, { opacity: 1 }], 95, delay + 120);
      if (moving) {
        run(group, "retarget", [
          { opacity: 1 },
          { opacity: 0, offset: 0.24 },
          { opacity: 0, offset: 0.72 },
          { opacity: 1 }
        ], 380, plan.sort - 95, "none");
      }
    });
  }

  // src/timeline.js
  function abilityText({ action, step, targets: { origin }, catalog, replay }) {
    if (!origin || !["play", "act", "super", "evolve"].includes(action.kind)) return "";
    const card = (action.amulet ? origin.after : origin.before || origin.after) || { cardId: replay.names.get(action.source) };
    const meta = cardMeta(catalog, card);
    if (action.accelerate) {
      const spell = meta?.accelerate;
      return spell?.skill ? `【激奏${spell.cost == null ? "" : " " + spell.cost}】${spell.skill}` : action.text;
    }
    if (action.detail?.includes("模式 ")) return action.detail;
    const lines = activeLines(meta, action, origin, step).filter(Boolean);
    return lines.join(" ") || action.detail || "";
  }
  var delta = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? b - a : 0;
  function cardChange(old, card, seat, zone, index) {
    const hand = zone === "hand";
    const power = hand ? delta(old.atkMod, card.atkMod) : delta(old.attack, card.attack);
    const limit = hand ? delta(old.defMod, card.defMod) : delta(old.maxDefense, card.maxDefense);
    const health = hand || limit ? 0 : delta(old.defense, card.defense);
    const evolve = card.isEvolved && !old.isEvolved || card.isSuperEvolved && !old.isSuperEvolved;
    const notes = [];
    if (power && limit) notes.push(`攻防 ${signed(power)}/${signed(limit)}`);
    else if (power) notes.push("攻击 " + signed(power));
    else if (limit) notes.push((hand ? "生命 " : "上限 ") + signed(limit));
    for (const [key, label] of [["cost", "费用"], ["boosts", "增幅"], ["countdown", "倒计数"], ["stackCount", "堆叠"]]) {
      const diff = delta(old[key], card[key]);
      if (diff) notes.push(label + " " + (key === "boosts" ? signed(diff) : `${old[key]}→${card[key]}`));
    }
    const from = keywords(old), to = keywords(card);
    const barrier = from.includes("屏障") && !to.includes("屏障");
    for (const k of from) if (!to.includes(k) && k !== "屏障") notes.push("失去" + k);
    for (const k of to) if (!from.includes(k)) notes.push("获得" + k);
    if (barrier) notes.push("失去屏障");
    if (!health && !evolve && !notes.length) return;
    return { old, card, seat, zone, index, notes, health, evolve, barrier };
  }
  function exitKinds(step, seat, used, handExits) {
    const { board, destroyed, hand } = step.changes[seat];
    const kinds = /* @__PURE__ */ new Map();
    const side = SIDES[seat];
    const banished = delta(step.prev[side].banishedCount, step.frame[side].banishedCount);
    const pending = [];
    for (const card of board.left) {
      if (used.has(card)) continue;
      const copies = board.left.filter((c) => c.cardId === card.cardId);
      const count = destroyed.filter((id) => id === card.cardId).length;
      if (count >= copies.length) kinds.set(card, "destroy");
      else pending.push(card);
    }
    pending.push(...hand.left.filter((c) => !used.has(c) && !handExits.has(c)));
    if (banished && banished === pending.length) {
      for (const c of pending) kinds.set(c, "banish");
    }
    return kinds;
  }
  function timeline(view) {
    const { step, action, targets, hidden } = view;
    const states = [];
    let events = 0;
    for (const [seat, side] of SIDES.entries()) {
      const changes = step.changes[seat];
      if (changes.life) events++;
      if (changes.lifeLimit) states.push({
        seat,
        zone: "leader",
        notes: [`生命上限 ${step.prev[side].maxLife}→${step.frame[side].maxLife}`]
      });
      for (const zone of hidden ? ["board"] : ["board", "hand"]) {
        const diff = changes[zone];
        const row = zone === "board" ? step.frame[side].board : step.frame[side + "Hand"];
        events += diff.arrived.length + diff.left.length;
        for (const [i, old] of diff.previous) {
          const state = cardChange(old, row[i], seat, zone, i);
          if (state) states.push(state);
        }
      }
    }
    const skill = abilityText(view);
    const attack = action.kind === "attack";
    const directed = view.routes.some((r) => r.kind !== "random");
    const randomMaterial = view.routes.some((r) => r.kind === "random" && r.link.to.exit);
    const random = view.routes.some((r) => r.kind === "random") || targets.highlights.some((p) => !hidden || p.zone !== "hand");
    const material = targets.links.some((l) => l.to.exit || l.from.exit) && !hidden;
    const cast = action.kind === "play";
    const ability2 = cast ? 390 : ["evolve", "super"].includes(action.kind) ? 400 : 40;
    const reading = skill ? Math.min(850, 410 + skill.length * 10) : 0;
    const aim = ability2 + reading;
    const triggers = random ? targets.triggers || /* @__PURE__ */ new Set() : /* @__PURE__ */ new Set();
    const early = /* @__PURE__ */ new Set();
    if (cast && targets.origin?.after && !targets.origin.stacked && !step.changes[step.seat].board.left.length) {
      for (const old of step.changes[step.seat].board.previous.values()) early.add(old);
    }
    const select = aim + (directed || randomMaterial ? 265 : 0);
    const resolved = select + (material ? 290 : 0);
    const discardFirst = material && !randomMaterial && /舍弃[^。]*。[^。]*随机/.test(skill);
    const randomAim = triggers.size ? resolved + 390 : discardFirst ? resolved : aim;
    const impact = attack ? 370 : Math.max(resolved, random ? randomAim + 265 : 0);
    const sort = impact + 150;
    const status = sort + 255;
    const notes = states.filter((s) => s.notes.length);
    const linger = notes.length ? Math.min(1180, 700 + notes.length * 90) : 0;
    const detail = Math.min(400, 50 * (events + states.length + view.routes.length));
    const duration = Math.max(1050, impact + 860 + detail, status + linger + 280);
    return { skill, ability: ability2, reading, aim, randomAim, select, impact, sort, status, linger, states, duration, triggers, early };
  }

  // src/feedback.js
  function overlay(parent, name, text = "") {
    const el = document.createElement("span");
    el.className = "motion-fx " + name;
    el.setAttribute("aria-hidden", "true");
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function temporary(anim) {
    const el = anim.effect.target;
    anim.effect.updateTiming({ fill: "both" });
    anim.oncancel = anim.onfinish = () => el.remove();
  }
  function prior(el, was, until, run) {
    if (!el) return;
    const visible = el.textContent.trim();
    if (was === visible) return;
    if (was == null || !was) {
      run(el, "reveal-value", [{ opacity: 0 }, { opacity: 1 }], 125, until);
      return;
    }
    el.dataset.prior = was;
    const style = { "--prior": "visible", color: "transparent", textShadow: "none" };
    run(el, "prior", [style, style], until);
  }
  function flash(el, kind, when, run) {
    const effect = overlay(el, "flash " + kind);
    temporary(run(effect, kind, [
      { opacity: 0 },
      { opacity: 1, offset: 0.2 },
      { opacity: 0.4, offset: 0.5 },
      { opacity: 0 }
    ], 385, when));
    if (kind === "hit") {
      const picture = el.querySelector(".art") || el;
      run(picture, "shake", [0, -4, 4, -3, 2, 0].map((x) => ({ translate: `${x}px` })), 280, when, "none");
    }
  }
  function vitality(el, amount, when, run) {
    const up = amount > 0;
    flash(el, up ? "heal" : "hit", when, run);
    const id = up ? "healing" : "damage";
    const slot = el.querySelector("strong");
    if (slot?.offsetWidth) {
      run(slot, id, [
        { opacity: 0, translate: "0 45%" },
        { opacity: 1, translate: "0 -22%", scale: 1.3, offset: 0.3 },
        { opacity: 1, translate: "0 -18%", scale: 1.18, offset: 0.68 },
        { opacity: 1, translate: "0 0", scale: 1 }
      ], 650, when);
      return;
    }
    const tag = overlay(el, up ? "floating heal" : "floating hit", signed(amount).replace("-", "−"));
    temporary(run(tag, id, [
      { opacity: 0, translate: "-50% -50%", scale: 0.5 },
      { opacity: 1, translate: "-50% -50%", scale: 1.14, offset: 0.16 },
      { opacity: 1, translate: "-50% -90%", scale: 1, offset: 0.68 },
      { opacity: 0, translate: "-50% -125%", scale: 0.88 }
    ], 635, when));
    prior(el.querySelector(".loss"), null, when + 510, run);
  }
  function evolution(el, old, when, run) {
    const art2 = el.querySelector(".art");
    const former = old?.querySelector(".art");
    if (former && art2) {
      former.classList.add("motion-fx");
      art2.after(former);
      temporary(run(former, "evolve-art", [{ opacity: 1 }, { opacity: 0 }], 195, when + 95));
    }
    run(el, "evolve", [
      { scale: 1, zIndex: 4 },
      { scale: 1.17, zIndex: 4, offset: 0.44 },
      { scale: 1.08, zIndex: 4, offset: 0.65 },
      { scale: 1, zIndex: 4 }
    ], 530, when, "none");
    flash(el, el.classList.contains("super") ? "super-light" : "gold-light", when + 100, run);
    prior(el.querySelector(".evo-tag"), null, when + 190, run);
  }
  function strike({ targets, plan }, before, after, exits, run) {
    const link = targets.links.find((l) => l.kind === "attack");
    if (!link) return;
    const { from, to } = link;
    const actor = before.cards.get(from.before);
    const victim = to.zone === "leader" ? after.players[to.seat].life : before.cards.get(to.before);
    const el = after.cards.get(from.after)?.el || exits.get(from.before);
    if (!el || !actor || !victim) return;
    const x = victim.x - actor.x, y = victim.y - actor.y;
    const d = Math.hypot(x, y) || 1;
    const distance = Math.min(actor.w * 0.45, d * 0.24, 55);
    const pose = (k, offset2) => ({
      translate: `${k * distance * x / d}px ${k * distance * y / d}px`,
      offset: offset2,
      zIndex: 4,
      easing: "ease-in-out"
    });
    run(el, "lunge", [pose(0, 0), pose(-0.17, 0.24), pose(1, 0.61), pose(0, 1)], 400, plan.impact - 244, "none");
    if (!to.after && exits.has(to.before)) flash(exits.get(to.before), "hit", plan.impact, run);
    if (!from.after && exits.has(from.before) && to.before?.attack > 0) flash(el, "hit", plan.impact, run);
  }
  function strip(view, run) {
    const { plan, table } = view;
    const ribbon = table.querySelector(".ribbon");
    const show = (el, id, duration, delay) => {
      const fade = [0, 0, 1, 1, 0, 0].map((opacity, i) => ({
        opacity,
        offset: [0, 0.08, 0.18, 0.82, 0.92, 1][i]
      }));
      temporary(run(el, id, fade, duration, delay));
      const dim = [1, 0, 0, 1].map((opacity, i) => ({ opacity, offset: [0, 0.08, 0.92, 1][i] }));
      run(ribbon, "caption", dim, duration, delay, "none");
      const arrows = table.querySelector(".arrows");
      if (arrows && id === "status") run(arrows, "line-dim", dim, duration, delay, "none");
    };
    if (plan.skill) {
      const skill = overlay(table, "motion-strip skill");
      overlay(skill, "stage-label", view.action.accelerate || view.action.detail?.includes("模式 ") ? "发动" : "能力");
      overlay(skill, "stage-text", plan.skill);
      show(skill, "ability", plan.reading, plan.ability);
    }
    if (!plan.linger) return;
    const groups = /* @__PURE__ */ new Map();
    for (const state of plan.states) {
      if (!state.notes.length) continue;
      const key = [state.seat, state.zone, ...state.notes].join("|");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(state);
    }
    const bar = overlay(table, "motion-strip status-changes");
    const details = [];
    for (const group of groups.values()) {
      const { seat, zone, card, notes } = group[0];
      const who = zone === "leader" ? SEATS[seat] + "·主战者" : SEATS[seat] + (zone === "board" ? "·场" : "·手") + group.map((c) => c.index + 1).join("、");
      const message = notes.join(" · ");
      const name = card && group.length === 1 ? view.translate(card.name) : "";
      details.push([who, name, message].filter(Boolean).join(" · "));
      const item = overlay(bar, "change seat-" + seat);
      overlay(item, "where", who);
      if (name) overlay(item, "whose", name);
      overlay(item, "what", message);
    }
    ribbon.title += "\n" + details.join("\n");
    if (bar.scrollWidth > bar.clientWidth) bar.classList.add("compact");
    if (bar.scrollWidth > bar.clientWidth) bar.classList.add("dense");
    if (bar.scrollWidth > bar.clientWidth || bar.scrollHeight > bar.clientHeight) {
      const messages = [...new Set(plan.states.flatMap((s) => s.notes))];
      bar.replaceChildren();
      overlay(bar, "stage-text", messages.join(" · "));
    }
    show(bar, "status", plan.linger, plan.status);
  }
  function feedback(view, before, after, exits, run) {
    const { plan, step, table, targets } = view;
    strike(view, before, after, exits, run);
    for (const label of table.querySelectorAll(".link-label")) {
      prior(label, null, label.classList.contains("random-label") ? plan.randomAim : plan.aim, run);
    }
    const marked = new Map(view.routes.map((r) => [r.link.to, r.kind]));
    for (const p of targets.highlights) if (!view.hidden || p.zone !== "hand") marked.set(p, "random");
    for (const [p, kind] of marked) {
      const el = p.zone === "leader" ? after.players[p.seat].life.el : after.cards.get(p.after)?.el || exits.get(p.before);
      if (!el) continue;
      const ring = overlay(el, "mark mark-" + kind);
      const aim = kind === "random" ? plan.randomAim : plan.aim;
      temporary(run(ring, "target", [
        { opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { opacity: 1, offset: 0.8 },
        { opacity: 0 }
      ], plan.impact - aim + 50, aim));
    }
    for (const node of table.querySelectorAll(".departed")) prior(node, null, plan.sort + 90, run);
    for (const node of table.querySelectorAll(".life-change,.result")) prior(node, null, plan.impact, run);
    for (const [seat, change] of step.changes.entries()) {
      const life = after.players[seat].life.el, was = before.players[seat].life.el;
      const player = life.closest(".player"), oldPlayer = was.closest(".player");
      for (const pile of ["hand", "deck", "grave"]) {
        const selector = `[data-pile="${pile}"] .pile-count`;
        prior(player.querySelector(selector), oldPlayer.querySelector(selector).textContent, plan.impact, run);
      }
      if (!change.life && !change.lifeLimit) continue;
      prior(life.querySelector("b"), was.querySelector("b").textContent, plan.impact, run);
      const bar = player.querySelector(".bar i");
      run(bar, "life-bar", [
        { width: oldPlayer.querySelector(".bar i").style.width },
        { width: bar.style.width }
      ], 285, plan.impact);
      if (change.lifeLimit) {
        prior(life.querySelector("span"), was.querySelector("span").textContent, plan.impact, run);
        prior(life.querySelector("strong"), null, plan.impact, run);
        flash(life, "limit-light", plan.impact, run);
      } else vitality(life, change.life, plan.impact, run);
    }
    for (const { old, card, health, notes, evolve, barrier } of plan.states) {
      const el = after.cards.get(card)?.el, was = before.cards.get(old)?.el;
      if (!el || !was) continue;
      const direct = evolve && targets.origin?.before === old;
      const when = direct ? 225 : plan.impact;
      if (evolve) evolution(el, was, direct ? 0 : when, run);
      if (health) vitality(el, health, when, run);
      for (const selector of [".cost", ".atk", ".def", ".keywords", ".boost", ".limit-loss"]) {
        prior(el.querySelector(selector), was.querySelector(selector)?.textContent, when, run);
      }
      if (barrier) {
        flash(el, "barrier", when, run);
        const blocked = !health && (targets.links.some((l) => l.to.before === old) || view.action.kind === "attack" && targets.source === old);
        if (blocked) notes[notes.indexOf("失去屏障")] = "屏障抵挡";
      }
      if (notes.length) {
        const stacking = targets.origin?.stacked && targets.origin.after === card;
        if (stacking) flash(el, "stack", 340, run);
        run(el, "changed", [0, 1, 1, 0].map((k) => ({
          boxShadow: `0 0 ${17 * k}px ${2 * k}px rgba(111,226,255,${0.56 * k})`
        })), plan.linger, plan.status, "none");
      }
    }
    for (const change of step.changes) {
      for (const card of change.board.arrived) {
        const el = after.cards.get(card)?.el;
        if (el && (card.isEvolved || card.isSuperEvolved)) {
          const from = targets.origin?.after === card ? before.cards.get(targets.source)?.el : null;
          evolution(el, from, plan.impact + 230, run);
        }
      }
    }
    strip(view, run);
  }

  // src/motion.js
  function measure(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { el, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }
  function layout(table, frame, hidden) {
    const cards = /* @__PURE__ */ new Map();
    const players = SIDES.map((side, seat) => {
      const row = table.querySelector(`[data-seat="${seat}"]`);
      const hand = row.querySelector(".hand");
      for (const el of row.querySelectorAll(".piece")) {
        const [, zone, i] = el.dataset.show.split(":");
        const card = zone === "board" ? frame[side].board[i] : frame[side + "Hand"][i];
        cards.set(card, measure(el));
      }
      return {
        life: measure(row.querySelector(".life")),
        hand: measure(hand),
        backs: hidden ? [...hand.querySelectorAll(".back")].map(measure) : [],
        deck: measure(row.querySelector('[data-pile="deck"]')),
        grave: measure(row.querySelector('[data-pile="grave"]'))
      };
    });
    return { cards, players, cast: measure(table.querySelector(".source-art, .cast-icon")) };
  }
  function stopMotion(table) {
    for (const a of table.getAnimations({ subtree: true })) a.cancel();
    for (const el of table.querySelectorAll(".motion-exit,.motion-fx")) el.remove();
    for (const el of table.querySelectorAll("[data-prior]")) delete el.dataset.prior;
  }
  function offset(from, to, scale) {
    const sx = scale ?? from.w / to.w;
    const sy = scale ?? from.h / to.h;
    return `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${sx}, ${sy})`;
  }
  function exitCard(table, old, backTo) {
    const el = document.createElement("span");
    el.className = "motion-exit";
    el.setAttribute("aria-hidden", "true");
    const bounds = table.getBoundingClientRect();
    Object.assign(el.style, {
      top: old.y - old.h / 2 - bounds.top + "px",
      left: old.x - old.w / 2 - bounds.left + "px",
      width: old.w + "px",
      height: old.h + "px"
    });
    if (old.el) {
      el.classList.toggle("was-hand", old.el.classList.contains("in-hand"));
      el.append(...old.el.querySelectorAll(":scope > :is(.art,.piece-info,.cost,.evo-tag,.amulet-tag,.atk,.def,.used)"));
    }
    table.append(el);
    return { el, end: backTo ? offset(backTo, old, 0.25) : "scale(.66)" };
  }
  function drawnCards(arrivals, count, catalog) {
    if (count <= 0) return /* @__PURE__ */ new Set();
    if (count >= arrivals.length) return new Set(arrivals);
    if (arrivals.some((c) => !catalog.has(c.cardId))) return null;
    const candidates = arrivals.filter((c) => !catalog.get(c.cardId).token);
    return candidates.length === count ? new Set(candidates) : null;
  }
  function leave(el, kind, end, delay, run) {
    const start = { transform: "none", opacity: 1 };
    const finish = { transform: end, opacity: 0 };
    let frames = [start, finish];
    if (kind === "destroy") {
      frames = [
        start,
        { transform: "scale(1.05) rotate(-3deg)", filter: "brightness(1.9) sepia(.7)", offset: 0.25 },
        { transform: "translateY(13%) scale(.82) rotate(5deg)", filter: "brightness(.65) sepia(1)", opacity: 0.7, offset: 0.66 },
        { transform: "translateY(31%) scale(.36) rotate(9deg)", opacity: 0 }
      ];
      const cracks = document.createElement("span");
      cracks.className = "fracture";
      el.append(cracks);
      run(cracks, "fracture", [{ opacity: 0 }, { opacity: 1, offset: 0.27 }, { opacity: 0 }], 340, delay);
    } else if (kind === "banish") {
      frames = [
        start,
        {
          transform: "translateY(-9%) scale(.91, 1.1)",
          opacity: 0.85,
          filter: "brightness(1.65) sepia(.65) hue-rotate(213deg)",
          offset: 0.51
        },
        { transform: "translateY(-33%) scale(.05, 1.25)", filter: "brightness(3)", opacity: 0 }
      ];
    } else if (kind === "play") {
      frames = [start, { ...finish, opacity: 0.8, offset: 0.9 }, finish];
    } else if (kind === "discard" || kind === "shuffle") {
      frames = [start, { ...finish, opacity: 0.76, offset: 0.89 }, finish];
    }
    const duration = kind === "play" ? 390 : kind === "destroy" || kind === "banish" ? 380 : 270;
    const anim = run(el, kind, frames, duration, delay, "both");
    anim.onfinish = anim.oncancel = () => el.remove();
  }
  function moveCards(view, before) {
    const { step, table, action, hidden, plan, targets: { origin } } = view;
    const after = layout(table, step.frame, hidden);
    const speed = view.speed;
    const run = (el, id, frames, duration, delay = 0, fill = "backwards") => el.animate(frames, {
      id,
      duration: duration / speed,
      delay: delay / speed,
      easing: frames.length > 2 ? "linear" : "cubic-bezier(.22,.73,.29,1)",
      fill
    });
    const exits = /* @__PURE__ */ new Map();
    stageArrows(view, before, run);
    const flyBack = (from, to, id, delay) => {
      if (!from?.w || !to?.w) return;
      const w = clamp(table.clientWidth * 0.045, 23, 54);
      const start = { x: from.x, y: from.y, w, h: w * 1.35 };
      const { el } = exitCard(table, start);
      el.classList.add("anonymous-back");
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - w * 0.7 };
      const anim = run(el, id, [
        { transform: "scale(.35)", opacity: 0 },
        { transform: offset(mid, start, 1), opacity: 1, offset: 0.45 },
        { transform: offset(to, start, 0.35), opacity: 0 }
      ], id === "overflow" ? 580 : 340, delay, "both");
      anim.onfinish = anim.oncancel = () => el.remove();
    };
    const used = /* @__PURE__ */ new Set();
    const move = (to, from, kind, delay = 0) => {
      if (!to?.w || !from?.w) return;
      const shift = kind === "shift";
      if (shift && Math.abs(to.x - from.x) + Math.abs(to.y - from.y) + Math.abs(to.w - from.w) < 1) return;
      const travel = shift || kind === "play" || kind === "return" || kind === "cast";
      const scale = kind === "cast" ? Math.min(3, from.w / to.w) : travel ? null : 0.34;
      const duration = shift ? 255 : 390;
      const zIndex = shift ? 1 : 4;
      const frames = [{ transform: offset(from, to, scale), opacity: travel ? 1 : 0, zIndex }];
      if (kind === "draw" && Math.abs(from.x - to.x) > 1.7 * to.w) {
        const lift = Math.min(58, to.h * 0.55) * (to.el.closest(".top") ? 1 : -1);
        for (const t of [0.25, 0.5, 0.75]) {
          const point = {
            x: from.x + (to.x - from.x) * t,
            y: from.y + (to.y - from.y) * t + 4 * lift * t * (1 - t)
          };
          frames.push({ transform: offset(point, to, 0.34 + 0.66 * t), opacity: Math.min(1, 2 * t), zIndex });
        }
      }
      frames.push({ transform: "none", opacity: 1, zIndex });
      run(to.el, kind, frames, duration, delay);
    };
    const placed = after.cards.get(origin?.after);
    const caster = placed || (origin?.action ? after.cast : before.cards.get(origin?.before));
    if (origin?.stacked && placed) {
      const from = before.cards.get(origin.before);
      if (from) {
        const { el } = exitCard(table, from);
        leave(el, "play", offset(placed, from, 0.68), 0, run);
      } else flyBack(before.players[step.seat].hand, placed, "play", 0);
      used.add(origin.before);
    } else if (origin?.action && !placed) {
      const from = hidden ? before.players[step.seat].hand : before.cards.get(origin.before);
      move(after.cast, from, "cast");
      used.add(origin.before);
    }
    for (const [seat, side] of SIDES.entries()) {
      const { board, hand, deck, destroyed, overflow } = step.changes[seat];
      const oldPlayer = before.players[seat], player = after.players[seat];
      const play = seat === step.seat && origin?.action;
      const generating = seat === step.seat && caster;
      const swap = action.kind === "swap" && seat === step.seat;
      const choices = view.targets.links.map((l) => l.to).filter((p) => p.seat === seat && p.exit);
      const discarded = new Set(choices.filter((p) => p.exit === "discard").map((p) => p.before));
      const backToDeck = new Set(hand.redraw ? hand.left.filter((c) => c !== origin?.before) : choices.filter((p) => p.exit === "deck").map((p) => p.before));
      const fusion = action.kind === "fuse" && seat === step.seat ? view.targets.links.find((l) => l.from.exit === "fuse") : null;
      if (overflow) flyBack(oldPlayer.deck, player.grave, "overflow", plan.impact);
      if (hidden && play && action.discardCount && oldPlayer.backs.length) {
        for (let i = 0; i < action.discardCount; i++) flyBack(oldPlayer.hand, player.grave, "discard", plan.select);
      }
      if (swap) {
        const count = hidden ? action.count : hand.anonymous;
        for (let i = 0; i < count; i++) {
          flyBack(oldPlayer.hand, player.deck, "swap-out", 80 * i);
          flyBack(oldPlayer.deck, player.hand, "swap-in", 280 + 80 * i);
        }
      }
      step.frame[side].board.forEach((card, i) => {
        const to = after.cards.get(card), old = board.previous.get(i);
        const played = play && origin.after === card;
        const discardedSummon = [...discarded].some((c) => c.cardId === card.cardId);
        const fromHand = played ? origin.before : !hidden && action.kind === "other" && hand.left.find((c) => c.cardId === card.cardId && !used.has(c));
        if (old && old.type === card.type) {
          move(to, before.cards.get(old), "shift", plan.early.has(old) ? 0 : plan.sort);
        } else if (played || fromHand) {
          if (fromHand) used.add(fromHand);
          const source = hidden ? { ...oldPlayer.hand, w: to.w * 0.5, h: to.h * 0.5 } : before.cards.get(fromHand);
          move(to, source || after.cast, "play");
        } else {
          const prior2 = board.left.find((c) => c.cardId === card.cardId && c.type !== card.type);
          const from = discardedSummon ? player.grave : before.cards.get(prior2) || generating || to;
          const triggered = plan.triggers.has(card);
          move(to, from, "summon", triggered ? plan.randomAim - 390 : plan.impact);
        }
      });
      if (hidden) {
        player.backs.forEach((to, i) => {
          const from = oldPlayer.backs[i];
          if (from) move(to, from, "shift", plan.sort);
          else move(to, deck < 0 ? oldPlayer.deck : generating || to, deck < 0 ? "draw" : "generate", plan.impact);
        });
      } else {
        const draws = drawnCards(hand.arrived, backToDeck.size + (hand.inserted || 0) - deck, view.catalog);
        step.frame[side + "Hand"].forEach((card, i) => {
          const to = after.cards.get(card), old = hand.previous.get(i);
          if (hand.unconfirmed?.has(card)) return;
          const returned = !old && !destroyed.includes(card.cardId) && board.left.find((c) => c.cardId === card.cardId && !used.has(c));
          if (old) move(to, before.cards.get(old), "shift", plan.sort);
          else if (returned) {
            used.add(returned);
            move(to, before.cards.get(returned), "return", plan.impact);
          } else {
            const draw = swap || draws?.has(card);
            const replaces = !draw && destroyed.includes(card.cardId) && board.left.some((c) => c.cardId === card.cardId);
            const start = draw ? oldPlayer.deck : replaces ? player.grave : draws && generating || to;
            const wait = swap ? 280 : hand.redraw || replaces ? plan.impact + 255 : plan.impact;
            move(to, start, draw ? "draw" : "generate", wait);
          }
        });
      }
      const kinds = exitKinds(step, seat, used, /* @__PURE__ */ new Set([...discarded, ...backToDeck, fusion?.from.before]));
      for (const card of [...board.left, ...hand.left]) {
        const old = before.cards.get(card);
        if (!old || used.has(card) || hand.unconfirmed?.has(card)) continue;
        const fuse = card === fusion?.from.before;
        const shuffle = swap || backToDeck.has(card);
        const discard = discarded.has(card);
        const dest = fuse ? placed : shuffle ? player.deck : discard ? player.grave : null;
        const { el, end } = exitCard(table, old, dest);
        const kind = fuse ? "fuse" : shuffle ? "shuffle" : discard ? "discard" : kinds.get(card) || "leave";
        const delay = swap ? 0 : fuse || discard || shuffle ? plan.select : plan.sort;
        exits.set(card, el);
        leave(el, kind, end, delay, run);
      }
    }
    feedback(view, before, after, exits, run);
  }

  // src/viewer.js
  var compact = "(max-width: 1050px), (max-height: 575px)";
  var keys = {
    " ": "play",
    ArrowLeft: "prev",
    ArrowRight: "next",
    ArrowUp: "back",
    ArrowDown: "forward",
    Home: "start",
    End: "end",
    f: "flip",
    h: "hands",
    b: "compare",
    l: "log",
    "?": "help",
    Escape: "original"
  };
  var Viewer = class {
    constructor(root, replay, seq, signal, onClose, onRefresh) {
      this.root = root;
      this.replay = replay;
      this.onClose = onClose;
      this.onRefresh = onRefresh;
      this.signal = signal;
      this.index = replay.atSeq(seq);
      this.speed = 1;
      this.catalog = /* @__PURE__ */ new Map();
      this.failedImages = /* @__PURE__ */ new Set();
      this.translate = String;
      this.hidden = !replay.game.handsRevealed;
      this.flipped = false;
      this.comparing = false;
      this.preload = /* @__PURE__ */ new Map();
      this.playing = false;
      this.$ = (selector) => root.querySelector(selector);
      this.btn = (id) => this.$(`[data-do="${id}"]`);
      this.narrow = matchMedia(compact);
      this.reduced = matchMedia("(prefers-reduced-motion: reduce)");
      root.innerHTML = controls(replay);
      root.className = "viewer";
      root.classList.toggle("with-log", !this.narrow.matches);
      this.log = this.$(".log");
      this.table = this.$(".table");
      this.dialog = this.$("dialog");
      this.peek = this.$(".peek");
      this.track = this.$(".track");
      this.slider = this.$(".track input");
      if (this.$(".speed select")) this.$(".speed select").value = "1";
      this.bind();
      this.updateHandButton();
      this.updateLogButton();
      this.renderHistory();
      this.render();
      this.loadCards();
    }
    bind() {
      const bind = (el, type, fn, capture = false) => el?.addEventListener(type, fn, { capture, signal: this.signal });
      bind(this.root, "click", (e) => this.click(e));
      bind(this.root, "load", (e) => {
        if (e.target.tagName === "IMG") e.target.parentElement?.classList.add("loaded");
      }, true);
      bind(this.root, "error", (e) => {
        const img = e.target;
        if (img.tagName !== "IMG") return;
        const meta = this.catalog.get(+img.dataset.id);
        if (meta?.evo && imageUrl(meta, true) === img.src && imageUrl(meta, false) !== img.src) {
          meta.evo = null;
          if (meta.image) img.src = imageUrl(meta, false);
          else img.hidden = true;
        } else {
          if (meta) meta.image = null;
          img.hidden = true;
        }
        this.failedImages.add(img.dataset.id);
        this.updateStatus();
      }, true);
      bind(this.slider, "input", () => this.seek(+this.slider.value));
      bind(this.slider, "pointermove", (e) => {
        if (e.pointerType === "touch") return;
        const box = this.slider.getBoundingClientRect();
        const ratio = clamp((e.clientX - box.left) / box.width, 0, 1);
        const index = Math.round(ratio * this.replay.last);
        const step = this.replay.steps[index];
        const tip = this.$(".seek-tip");
        tip.textContent = `${this.replay.turns[step.turn].label}   ·   第 ${index} 步`;
        tip.style.left = `clamp(88px, ${ratio * 100}%, 100% - 88px)`;
        tip.hidden = false;
      });
      bind(this.slider, "pointerleave", () => {
        this.$(".seek-tip").hidden = true;
      });
      bind(this.$(".jump select"), "change", (e) => {
        this.seek(+e.target.value);
        e.target.blur();
      });
      bind(this.$(".speed select"), "change", (e) => {
        const speed = +e.target.value;
        const remaining = Math.max(0, this.deadline - performance.now()) * this.speed;
        for (const a of this.table.getAnimations({ subtree: true })) {
          a.playbackRate *= speed / this.speed;
        }
        this.speed = speed;
        if (this.playing) this.schedule(remaining);
        e.target.blur();
      });
      bind(this.narrow, "change", () => this.toggleLog(!this.narrow.matches));
      bind(this.dialog, "cancel", (e) => {
        e.preventDefault();
        this.dismiss();
      });
      bind(document, "keydown", (e) => this.key(e), true);
      bind(this.reduced, "change", () => stopMotion(this.table));
      bind(document, "visibilitychange", () => {
        if (document.hidden) {
          this.pause();
          stopMotion(this.table);
        }
      });
      bind(this.table, "pointerover", (e) => {
        if (e.pointerType !== "mouse" || this.dialog.open || this.playing) return;
        const button = e.target.closest("[data-show]");
        if (!button || button.contains(e.relatedTarget)) return;
        this.hidePeek();
        this.hoverTimer = setTimeout(() => {
          if (!button.isConnected || this.root.hidden || this.dialog.open || this.playing) return;
          this.peek.innerHTML = cardDetail(this, button.dataset.show);
          this.peek.classList.toggle("left", button.getBoundingClientRect().left > window.innerWidth * 0.57);
          this.peek.hidden = false;
        }, 260);
      });
      bind(this.table, "pointerout", (e) => {
        const button = e.target.closest("[data-show]");
        if (button && !button.contains(e.relatedTarget)) this.hidePeek();
      });
      const observer = new ResizeObserver(() => {
        stopMotion(this.table);
        drawArrows(this.table, this.routes);
      });
      observer.observe(this.table);
      this.signal.addEventListener("abort", () => {
        observer.disconnect();
        stopMotion(this.table);
        this.preload.clear();
        clearTimeout(this.timer);
        clearTimeout(this.toastTimer);
        clearTimeout(this.cardsTimer);
        this.hidePeek();
        this.cardRequest?.abort();
        this.dialog.close();
      }, { once: true });
    }
    loadCards(force = false) {
      this.cardRequest?.abort();
      this.cardRequest = new AbortController();
      this.loading = true;
      this.failedImages.clear();
      this.updateStatus();
      loadCatalog(this.replay, this.catalog, (done) => {
        this.loading = !done;
        clearTimeout(this.cardsTimer);
        const refresh = () => {
          this.replay = makeReplay(this.replay.game, this.catalog);
          this.translate = translator(this.replay.names, this.catalog);
          this.updateStatus();
          this.renderHistory();
          this.render();
          if (this.dialog.open) {
            if (this.showingCard) this.$(".modal-body").innerHTML = cardDetail(this, this.showingCard);
            if (this.showingPlayer != null) this.$(".modal-body").innerHTML = playerDetail(this, this.showingPlayer);
          }
        };
        if (done) refresh();
        else this.cardsTimer = setTimeout(refresh, 180);
      }, this.cardRequest.signal, force);
    }
    updateStatus() {
      const button = this.$(".status");
      const missing = new Set(this.failedImages);
      for (const id of this.replay.names.values()) if (!this.catalog.get(id)?.image) missing.add(String(id));
      button.hidden = !this.loading && !missing.size;
      button.disabled = this.loading;
      button.title = this.loading ? "正在加载官方简中卡牌索引" : "部分卡图未能加载，点击重试";
      button.textContent = this.loading ? "加载卡图…" : missing.size ? `${missing.size} 张缺图 · 重试` : "";
    }
    // Keep only the first two new images about to appear in the replay warm.
    // Avoid queuing every card on the site or sending requests for hidden hands.
    warmNext() {
      if (navigator.connection?.saveData || this.root.hidden) return;
      const shown = new Set([...this.table.querySelectorAll("img")].map((img) => img.src));
      const upcoming = /* @__PURE__ */ new Map();
      for (const step of this.replay.steps.slice(this.index + 1, this.index + 6)) {
        for (const side of SIDES) {
          const cards = step.frame[side].board.concat(this.hidden ? [] : step.frame[side + "Hand"]);
          for (const card of cards) {
            const src = imageUrl(cardMeta(this.catalog, card), card.isEvolved || card.isSuperEvolved);
            if (!src || shown.has(src) || upcoming.has(src) || upcoming.size >= 2) continue;
            const img = this.preload.get(src) || new Image();
            if (!img.src) {
              img.referrerPolicy = "no-referrer";
              img.fetchPriority = "low";
              img.src = src;
            }
            upcoming.set(src, img);
          }
        }
      }
      this.preload = upcoming;
    }
    renderHistory() {
      this.log.innerHTML = history(this);
      this.currentEntry = null;
      if (!this.replay.hasHistory) this.log.scrollTop = this.log.scrollHeight;
    }
    render(transition = false) {
      const { steps, last, turns, hasHistory } = this.replay;
      const step = this.step = steps[this.index];
      stopMotion(this.table);
      const before = transition && !this.comparing && !this.reduced.matches && !this.root.hidden && step.prev && this.displayFrame === step.prev ? layout(this.table, step.prev, this.hidden) : null;
      this.action = describe(step, this.translate, this.hidden);
      this.hidePeek();
      this.displayFrame = this.comparing ? step.prev : step.frame;
      this.targets = compareTargets(step, this.action, this.catalog);
      this.table.classList.toggle("opening", Boolean(opening(this.displayFrame)));
      this.table.classList.toggle("before", this.comparing);
      this.table.innerHTML = battle(this);
      this.table.dataset.frame = this.displayFrame.seq ?? this.index;
      this.routes = attachArrows(this);
      drawArrows(this.table, this.routes);
      this.plan = step.prev && !this.comparing ? timeline(this) : null;
      if (before) moveCards(this, before);
      this.warmNext();
      this.slider.value = this.index;
      this.slider.setAttribute("aria-valuetext", `${turns[step.turn].label}，${this.action.text}`);
      this.$(".progress").style.width = `${last ? this.index * 100 / last : 0}%`;
      this.$(".step").innerHTML = hasHistory ? html`<b>${this.index}</b> / ${last}` : html`第 ${step.frame.seq ?? 0} 步`;
      this.$(".jump select").value = turns[this.comparing ? steps[this.index - 1].turn : step.turn].index;
      if (last) {
        const compare = this.btn("compare");
        compare.disabled = !step.prev;
        compare.setAttribute("aria-pressed", String(this.comparing));
        compare.title = this.comparing ? "返回操作结果 (B)" : "查看操作前的场面 (B)";
        compare.setAttribute("aria-label", compare.title);
        compare.querySelector("span").textContent = this.comparing ? "看结果" : "操作前";
        for (const id of ["start", "prev", "back"]) this.btn(id).disabled = this.index === 0;
        for (const id of ["next", "end", "forward"]) this.btn(id).disabled = this.index === last;
        if (this.index === last) this.playing = false;
        this.playButton();
      }
      this.currentEntry?.removeAttribute("aria-current");
      this.currentEntry = this.$(`[data-step="${this.index}"]`);
      this.currentEntry?.setAttribute("aria-current", "step");
      this.scrollLog();
    }
    scrollLog() {
      if (!this.currentEntry || !this.root.classList.contains("with-log")) return;
      const box = this.currentEntry.getBoundingClientRect(), viewport = this.log.getBoundingClientRect();
      if (box.top < viewport.top + 24 || box.bottom > viewport.bottom - 25) {
        this.log.scrollTop += box.top - viewport.top - this.log.clientHeight * 0.38;
      }
    }
    seek(index, automatic = false) {
      if (!automatic) this.pause();
      this.comparing = false;
      this.index = clamp(index, 0, this.replay.last);
      this.render(true);
    }
    playButton() {
      const btn = this.btn("play");
      if (!btn) return;
      const end = this.index === this.replay.last;
      const label = this.playing ? "暂停" : end ? "从头播放" : "播放";
      btn.innerHTML = icon(this.playing ? "pause" : end ? "again" : "play", 21);
      btn.title = label + " (空格)";
      btn.setAttribute("aria-label", btn.title);
    }
    schedule(duration = this.plan?.duration ?? 1200) {
      clearTimeout(this.timer);
      if (!this.playing) return;
      const delay = duration / this.speed;
      this.deadline = performance.now() + delay;
      this.timer = setTimeout(() => {
        this.seek(this.index + 1, true);
        this.schedule();
      }, delay);
    }
    pause() {
      clearTimeout(this.timer);
      this.playing = false;
      this.playButton();
    }
    togglePlay() {
      if (!this.replay.last) return;
      if (this.playing) return this.pause();
      if (this.comparing) this.seek(this.index);
      else if (this.index === this.replay.last) this.seek(0);
      this.hidePeek();
      this.playing = true;
      this.playButton();
      this.schedule();
    }
    updateHandButton() {
      const button = this.btn("hands");
      button.disabled = !this.replay.game.handsRevealed;
      button.title = button.disabled ? "对局未公开手牌" : (this.hidden ? "显示手牌" : "隐藏手牌") + " (H)";
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(!this.hidden));
      button.innerHTML = html`${icon(this.hidden ? "blind" : "eye")}<span>手牌</span>`;
    }
    updateLogButton() {
      this.btn("log").setAttribute("aria-pressed", String(this.root.classList.contains("with-log")));
    }
    toggleLog(show = !this.root.classList.contains("with-log")) {
      this.root.classList.toggle("with-log", show);
      this.updateLogButton();
      if (show) this.scrollLog();
    }
    hidePeek() {
      clearTimeout(this.hoverTimer);
      this.peek.hidden = true;
    }
    modal(title, content) {
      this.pause();
      this.hidePeek();
      this.$("#modal-heading").textContent = title;
      this.$(".modal-body").innerHTML = content;
      this.dialog.showModal();
      this.$(".modal-body").scrollTop = 0;
    }
    dismiss() {
      this.showingCard = null;
      this.showingPlayer = null;
      this.dialog.close();
    }
    notice(message) {
      const toast = this.$(".toast");
      clearTimeout(this.toastTimer);
      toast.textContent = message;
      toast.hidden = false;
      this.toastTimer = setTimeout(() => {
        toast.hidden = true;
      }, 2200);
    }
    async share() {
      const url = stepUrl(location.href, this.step.logSeq);
      try {
        await navigator.clipboard.writeText(url);
        this.notice("已复制当前步骤链接");
      } catch {
        if (this.signal.aborted || this.root.hidden) return;
        this.modal("复制回放链接", html`<input class="link-box" type="text" readonly value="${url}">`);
        this.$(".link-box").select();
      }
    }
    click(event) {
      if (event.target === this.dialog) {
        const b = this.dialog.getBoundingClientRect();
        if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) this.dismiss();
        return;
      }
      const btn = event.target.closest("button");
      if (!btn || btn.disabled) return;
      const data = btn.dataset;
      if (data.step != null) {
        this.seek(+data.step);
        if (this.narrow.matches) this.toggleLog(false);
      } else if (data.show) {
        this.showingCard = data.show;
        this.modal("卡牌详情", cardDetail(this, data.show));
      } else if (data.player != null) {
        this.showingPlayer = +data.player;
        this.modal("玩家详情", playerDetail(this, +data.player));
      } else {
        this.command(data.do);
      }
    }
    key(event) {
      if (this.root.hidden || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || this.dialog.open || event.isComposing) return;
      const target = event.composedPath()[0];
      if (target?.tagName === "SELECT" || target?.isContentEditable) return;
      const action = keys[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!action) return;
      if (event.key === "Escape" && this.narrow.matches && this.root.classList.contains("with-log")) {
        this.toggleLog(false);
      } else if (!event.repeat || action === "prev" || action === "next") {
        this.command(action);
      }
      event.preventDefault();
      event.stopPropagation();
    }
    command(action) {
      switch (action) {
        case "prev":
          this.seek(this.index - 1);
          break;
        case "next":
          this.seek(this.index + 1);
          break;
        case "start":
          this.seek(0);
          break;
        case "end":
          this.seek(this.replay.last);
          break;
        case "back":
          this.seek(turnJump(this.replay, this.index, -1));
          break;
        case "forward":
          this.seek(turnJump(this.replay, this.index, 1));
          break;
        case "play":
          this.togglePlay();
          break;
        case "original":
          this.pause();
          this.hidePeek();
          stopMotion(this.table);
          this.onClose();
          break;
        case "log":
          this.toggleLog();
          break;
        case "compare":
          if (!this.step.prev) break;
          this.pause();
          this.comparing = !this.comparing;
          this.render(true);
          break;
        case "flip":
          this.flipped = !this.flipped;
          this.render();
          break;
        case "hands":
          if (!this.replay.game.handsRevealed) break;
          this.hidden = !this.hidden;
          this.updateHandButton();
          this.renderHistory();
          this.render();
          break;
        case "share":
          this.share();
          break;
        case "reload":
          this.pause();
          this.onRefresh();
          break;
        case "retry-cards":
          this.dismiss();
          this.loadCards(true);
          break;
        case "help":
          this.modal("回放操作", help);
          break;
        case "close":
          this.dismiss();
          break;
      }
    }
  };

  // src/main.js
  var mountId = "svwb-arena-replay";
  var mounted = null;
  var lastUrl;
  function mount({ id, seq }) {
    const host = document.createElement("div");
    host.id = mountId;
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = style_default;
    const root = document.createElement("section");
    root.tabIndex = -1;
    root.setAttribute("aria-label", "SV AiRENA 可视化回放");
    const open = document.createElement("button");
    open.type = "button";
    open.className = "launch";
    open.innerHTML = html`${icon("logo", 20)} 可视化回放`;
    const site = document.getElementById("root");
    const wasInert = site?.inert;
    const overflow = document.documentElement.style.overflow;
    shadow.append(style, root, open);
    document.body.append(host);
    let viewer, session, timeout;
    function visible(show) {
      root.hidden = !show;
      open.hidden = show;
      document.documentElement.style.overflow = show ? "hidden" : overflow;
      if (site) site.inert = show || wasInert;
      if (show) {
        root.focus({ preventScroll: true });
        viewer?.scrollLog();
      }
    }
    function nativeSlider() {
      if (!site || !viewer?.replay.last) return null;
      const ranges = site.querySelectorAll(`input[type="range"][min="0"][max="${viewer.replay.last}"][step="1"]`);
      return ranges.length === 1 ? ranges[0] : null;
    }
    let nativePosition = null;
    function showOriginal() {
      visible(false);
      nativePosition = null;
      const slider = nativeSlider();
      if (!slider) return;
      const index = viewer.index - Number(viewer.comparing);
      if (slider.valueAsNumber !== index) {
        slider.valueAsNumber = index;
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
      nativePosition = index;
    }
    function boot(message = "") {
      root.className = "boot";
      root.innerHTML = html`<div class="boot-panel">
      ${brand}
      ${message ? html`<p>${message}</p><button type="button" class="retry">重新读取</button>` : html`<p><i class="spinner"></i> 正在读取回放…</p>`}
      <button type="button" class="exit">查看原版页面</button>
    </div>`;
      root.querySelector(".exit").onclick = () => visible(false);
      const retry = root.querySelector(".retry");
      if (retry) retry.onclick = load;
    }
    async function load() {
      session?.abort();
      session = new AbortController();
      const { signal } = session;
      clearTimeout(timeout);
      const connection = new AbortController();
      signal.addEventListener("abort", () => connection.abort(), { once: true });
      timeout = setTimeout(() => connection.abort(), 18e3);
      viewer = null;
      boot();
      try {
        const game = await fetchGame(id, connection.signal);
        if (signal.aborted) return;
        const replay = makeReplay(game);
        viewer = new Viewer(root, replay, seq, signal, showOriginal, load);
      } catch (error) {
        if (signal.aborted) return;
        session.abort();
        boot(connection.signal.aborted && error.name === "AbortError" ? "连接超时，请检查网络后重试。" : error instanceof TypeError ? "无法读取观战数据，请检查网络或查看原版页面。" : error.message);
        console.warn("[SV Replay]", error);
      } finally {
        if (session.signal === signal) clearTimeout(timeout);
      }
    }
    open.onclick = () => {
      const slider = nativeSlider();
      visible(true);
      if (slider && nativePosition != null && slider.valueAsNumber !== nativePosition) {
        viewer.seek(slider.valueAsNumber);
      }
    };
    visible(true);
    load();
    return () => {
      clearTimeout(timeout);
      session.abort();
      if (!root.hidden) visible(false);
      host.remove();
    };
  }
  function syncRoute() {
    if (location.href === lastUrl) return;
    const old = lastUrl ? route(lastUrl) : null;
    lastUrl = location.href;
    const target = route(lastUrl);
    if (old && old.id === target?.id && old.seq === target.seq) return;
    mounted?.();
    mounted = null;
    if (target && !document.getElementById(mountId)) mounted = mount(target);
  }
  if (window.top === window.self) {
    syncRoute();
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("pageshow", syncRoute);
    if (window.navigation) window.navigation.addEventListener("currententrychange", syncRoute);
    else window.setInterval(syncRoute, 750);
  }
})();
